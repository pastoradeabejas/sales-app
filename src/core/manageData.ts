// Settings › Manage data (D-042): which data can be deleted, what it breaks, and the backup file name.
import type { StoreName } from '../store/backend.ts';

/** Every record type in the data repo, in the order the screen lists them. */
export const DATA_TYPES: { store: StoreName; label: string; folder: string }[] = [
  { store: 'products', label: 'Products', folder: 'products' },
  { store: 'clients', label: 'Clients', folder: 'clients' },
  { store: 'orders', label: 'Orders', folder: 'orders' },
  { store: 'payments', label: 'Payments', folder: 'payments' },
  { store: 'stock', label: 'Stock movements', folder: 'stock' },
  { store: 'recipes', label: 'Recipes', folder: 'recipes' },
  { store: 'suppliers', label: 'Suppliers', folder: 'suppliers' },
  { store: 'purchases', label: 'Purchases', folder: 'purchases' },
  { store: 'levels', label: 'Work levels', folder: 'levels' },
];

/** The folder the app writes backups to and never deletes. */
export const BACKUP_FOLDER = 'backups';

// What each record type refers to by id.
const REFERS: Partial<Record<StoreName, StoreName[]>> = {
  orders: ['products', 'clients'],
  payments: ['clients', 'orders'],
  stock: ['products', 'recipes'],
  recipes: ['products', 'levels'],
  purchases: ['products', 'suppliers'],
};

const labelOf = (s: StoreName) => DATA_TYPES.find((d) => d.store === s)!.label;

/** "Orders you keep refer to deleted products and clients." for each kept, non-empty type. */
export function deleteWarnings(selected: StoreName[], counts: Record<StoreName, number>): string[] {
  const out: string[] = [];
  for (const { store } of DATA_TYPES) {
    if (selected.includes(store) || !counts[store]) continue;
    const gone = (REFERS[store] ?? []).filter((s) => selected.includes(s)).map((s) => labelOf(s).toLowerCase());
    if (gone.length) out.push(`${labelOf(store)} you keep refer to deleted ${gone.join(' and ')}.`);
  }
  return out;
}

/** Repo paths inside the chosen folders; meta.json, README.md and backups/ never match. */
export function pathsToDelete(paths: string[], selected: StoreName[]): string[] {
  const folders = DATA_TYPES.filter((d) => selected.includes(d.store)).map((d) => `${d.folder}/`);
  return paths.filter((p) => folders.some((f) => p.startsWith(f)));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** backups/sales-backup-YYYY-MM-DD-HHMM.json in local time. */
export function backupPath(d: Date): string {
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return `${BACKUP_FOLDER}/sales-backup-${day}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
}
