// Manage data (D-042): backups in the repo's backups/ folder, and deleting whole data types.
import { DATA_TYPES, pathsToDelete } from '../core/manageData.ts';
import type { StoreName } from '../store/backend.ts';
import { listFolders } from './pull.ts';
import type { SyncDeps } from './push.ts';

type BackupFile = { path: string; text: string };

const fileName = (path: string) => path.split('/').pop();

/** Writes one backup file to the repo. */
export async function saveBackup({ gh, deviceName }: SyncDeps, backup: BackupFile) {
  await gh.putFile(backup.path, backup.text, `[${deviceName}] backup: ${fileName(backup.path)}`);
}

/**
 * Deletes the chosen data types: one commit that adds the backup and removes their folders,
 * then wipes them on this device. Returns the number of files deleted in the repo.
 */
export async function deleteData({ gh, store, deviceName }: SyncDeps, stores: StoreName[], backup: BackupFile): Promise<number> {
  const head = await gh.getHead();
  const tree = await gh.getTree(head.treeSha);
  const paths = (tree.truncated ? await listFolders(gh, '') : tree.entries).map((e) => e.path);
  const remove = pathsToDelete(paths, stores);
  const names = DATA_TYPES.filter((d) => stores.includes(d.store)).map((d) => d.folder).join(', ');
  await gh.commitChanges(head, `[${deviceName}] delete data: ${names}`, [backup], remove);
  await store.wipe(stores);
  return remove.length;
}
