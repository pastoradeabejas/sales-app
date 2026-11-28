import { describe, expect, it } from 'vitest';
import { recordPath } from '../../src/core/paths.ts';
import { serializeRecord } from '../../src/core/serialize.ts';
import { memoryBackend } from '../../src/store/memory.ts';
import { createStore } from '../../src/store/store.ts';
import { createGitHub } from '../../src/sync/github.ts';
import { deleteData, saveBackup } from '../../src/sync/manage.ts';
import { pull } from '../../src/sync/pull.ts';
import { fakeGitHub } from './fakeGitHub.ts';

const NOW = '2026-11-28T12:00:00.000Z';
const s = { schema: 1, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z', updatedBy: 'Mac' };
const client = (id: string) => ({ id, name: id, phone: '', notes: '', tags: [], archived: false, ...s });
const payment = (id: string) => ({ id, date: '2026-11-20', clientId: 'c1', orderId: null, amount: 100, method: 'cash', note: '', voided: false, ...s });
const PAY = recordPath('payment', { id: 'p1', date: '2026-11-20' });
const BACKUP = { path: 'backups/sales-backup-2026-11-28-1200.json', text: '{"app":"sales-bookkeeping"}\n' };

function device(fake: ReturnType<typeof fakeGitHub>, deviceName: string) {
  const store = createStore(memoryBackend(), { now: () => NOW, deviceName: () => deviceName });
  const gh = createGitHub({ repo: 'owner/data', branch: 'main', token: 't', fetch: fake.fetch });
  return { store, deps: { gh, store, deviceName, now: () => NOW } };
}

describe('deleteData (D-042)', () => {
  it('backs up and deletes the chosen folders in one commit, then wipes them on this device', async () => {
    const fake = fakeGitHub({
      'clients/c1.json': serializeRecord('client', client('c1')),
      [PAY]: serializeRecord('payment', payment('p1')),
      'backups/old.json': '{}\n',
    });
    const a = device(fake, 'Phone A');
    await pull(a.deps);
    await a.store.save('payment', payment('p2'), recordPath('payment', { id: 'p2', date: '2026-11-21' }));
    await a.store.save('client', { ...client('c1'), name: 'Marta' });
    const before = fake.head();

    expect(await deleteData(a.deps, ['payments'], BACKUP)).toBe(1);

    expect([...fake.files.keys()].sort()).toEqual(['backups/old.json', BACKUP.path, 'clients/c1.json']);
    expect(fake.requests.filter((r) => r.method === 'PATCH')).toHaveLength(1);
    expect(fake.head()).not.toBe(before);
    expect(fake.requests.find((r) => r.url.endsWith('/git/commits'))?.body.message).toBe('[Phone A] delete data: payments');
    expect(await a.store.all('payments')).toEqual([]);
    expect((await a.store.outbox()).map((e) => e.path)).toEqual(['clients/c1.json']);
    expect([...(await a.store.files()).keys()]).toEqual(['clients/c1.json']);
  });

  it('other devices drop the deleted records at their next pull', async () => {
    const fake = fakeGitHub({ 'clients/c1.json': serializeRecord('client', client('c1')), [PAY]: serializeRecord('payment', payment('p1')) });
    const a = device(fake, 'Phone A');
    const b = device(fake, 'Mac');
    await pull(a.deps);
    await pull(b.deps);
    await deleteData(a.deps, ['payments'], BACKUP);
    await pull(b.deps);
    expect(await b.store.all('payments')).toEqual([]);
    expect((await b.store.all('clients')).length).toBe(1);
  });
});

describe('saveBackup', () => {
  it('writes the backup file to the repo', async () => {
    const fake = fakeGitHub({});
    const a = device(fake, 'Phone A');
    await saveBackup(a.deps, BACKUP);
    expect(fake.files.get(BACKUP.path)).toBe(BACKUP.text);
    expect(fake.requests.at(-1)?.body.message).toBe('[Phone A] backup: sales-backup-2026-11-28-1200.json');
  });
});
