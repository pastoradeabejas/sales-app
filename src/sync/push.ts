// Outbox flusher (spec §6.2): one PUT per entry, in seq order, with merge-and-retry on conflicts.
import { fullName } from '../core/groups.ts';
import { resolvePending } from '../core/merge.ts';
import { parseRecord, serializeRecord } from '../core/serialize.ts';
import type { OutboxEntry, Store } from '../store/store.ts';
import { commitMessage, conflictToast, type Lookup } from './commitMessage.ts';
import { GitHubError, type GitHub, type GitHubErrorKind } from './github.ts';
import { isReadOnly } from './setup.ts';

/** What push and pull need. */
export interface SyncDeps {
  gh: GitHub;
  store: Store;
  deviceName: string;
  now: () => string;
}

export type PushStop = 'auth' | 'retry' | 'readOnly';

export interface PushSummary {
  pushed: number;
  conflicts: number;
  toasts: string[];
  stopped: PushStop | null;
  /** The error that stopped the run, if any (the scheduler picks the badge from it). */
  error?: GitHubError;
}

const MAX_ATTEMPTS = 3;

const ERROR_TEXT: Partial<Record<GitHubErrorKind, string>> = {
  auth: 'Token invalid or expired',
  notFound: 'Repository not found or token has no access',
  network: 'No internet',
  rateLimit: 'GitHub rate limit reached',
};
const errorText = (e: unknown) => (e instanceof GitHubError && ERROR_TEXT[e.kind]) || (e as Error).message;

/** auth/notFound stop the flusher; network, 5xx and rate limits retry later; other errors skip the entry. */
function stopFor(e: unknown): PushStop | null {
  if (!(e instanceof GitHubError)) return null;
  return e.kind === 'auth' || e.kind === 'notFound' ? 'auth' : e.kind === 'conflict' ? null : 'retry';
}

/** Pushes the outbox; entries saved meanwhile are pushed in the same run. */
export async function pushOutbox({ gh, store, deviceName }: SyncDeps): Promise<PushSummary> {
  const sum: PushSummary = { pushed: 0, conflicts: 0, toasts: [], stopped: null };
  if (await isReadOnly(store)) return { ...sum, stopped: 'readOnly' };
  const lookup: Lookup = (s, id) => store.get(s, id);
  const tried = new Set<number>();

  async function fail(seq: number, e: unknown): Promise<PushStop | null> {
    await store.markAttempt(seq, errorText(e));
    const stop = stopFor(e);
    if (stop) sum.error = e as GitHubError;
    return stop;
  }

  // Delete (D-043): a file already gone counts as done; a newer remote version is deleted too.
  async function pushDelete(entry: OutboxEntry): Promise<PushStop | null> {
    const seq = entry.seq!;
    store.markInFlight(seq);
    const rec = entry.content as { name?: string } | undefined;
    const label = entry.recordType === 'product' && rec ? fullName(rec as { name: string }) : (rec?.name ?? entry.recordId);
    const message = `[${deviceName}] delete ${entry.recordType}: ${label}`;
    let sha = (await store.files()).get(entry.path)?.blobSha ?? entry.baseSha;
    for (let attempt = 1; ; attempt++) {
      try {
        if (sha) await gh.deleteFile(entry.path, message, sha);
        await store.completeDelete(seq, entry.path);
        sum.pushed++;
        return null;
      } catch (e) {
        if (e instanceof GitHubError && e.kind === 'notFound') {
          await store.completeDelete(seq, entry.path);
          return null;
        }
        if (!(e instanceof GitHubError && e.kind === 'conflict') || attempt === MAX_ATTEMPTS) return fail(seq, e);
        sum.conflicts++;
      }
      try {
        sha = (await gh.getFile(entry.path))?.sha ?? null;
      } catch (e) {
        return fail(seq, e);
      }
    }
  }

  async function pushEntry(entry: OutboxEntry): Promise<PushStop | null> {
    if (entry.op === 'delete') return pushDelete(entry);
    const { path, recordType: type, recordId: id } = entry;
    const seq = entry.seq!;
    // In flight before the first await: later saves append a new entry instead of collapsing into this one.
    store.markInFlight(seq);
    let content = entry.content;
    let sha = (await store.files()).get(path)?.blobSha;
    for (let attempt = 1; ; attempt++) {
      try {
        const head = await store.getMeta<string>('lastSyncedCommitSha');
        const message = await commitMessage(deviceName, { recordType: type, content }, lookup);
        const res = await gh.putFile(path, serializeRecord(type, content as object), message, sha);
        await store.completePush(seq, path, res.blobSha, type, id);
        if (head && res.parentSha === head) await store.setMeta('lastSyncedCommitSha', res.commitSha);
        sum.pushed++;
        return null;
      } catch (e) {
        if (!(e instanceof GitHubError && e.kind === 'conflict')) return fail(seq, e);
        sum.conflicts++;
        await store.markAttempt(seq, `Conflict with the remote version (${e.status})`, attempt < MAX_ATTEMPTS);
      }
      if (attempt === MAX_ATTEMPTS) return null;
      try {
        const remote = await gh.getFile(path);
        sha = remote?.sha;
        if (!remote) continue;
        const r = resolvePending(content, parseRecord(type, remote.text), type);
        if (r.toast) sum.toasts.push(await conflictToast(type, r.merged, lookup));
        // An edit saved meanwhile is queued after this entry: the local record is newer, keep it (it merges on its own push).
        const newer = (await store.outbox()).some((x) => x.path === path && x.seq !== seq);
        if (r.dropOutbox) {
          if (!newer) await store.applyRemote(type, r.merged, { path, blobSha: remote.sha, recordType: type, recordId: id });
          await store.dropOutboxEntry(seq);
          return null;
        }
        // Keep the old files row until the merged version is pushed, so a give-up re-merges next time.
        const old = (await store.files()).get(path);
        if (r.toast && !newer) await store.applyRemote(type, r.merged, old ?? { path, blobSha: remote.sha, recordType: type, recordId: id });
        content = r.merged;
      } catch (e) {
        return fail(seq, e);
      }
    }
  }

  for (;;) {
    const entry = (await store.outbox()).find((e) => !tried.has(e.seq!));
    if (!entry) return sum;
    tried.add(entry.seq!);
    const stop = await pushEntry(entry);
    if (stop) return { ...sum, stopped: stop };
  }
}
