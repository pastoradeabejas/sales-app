import { describe, expect, it } from 'vitest';
import { backupPath, DATA_TYPES, deleteWarnings, pathsToDelete } from '../../src/core/manageData.ts';
import type { StoreName } from '../../src/store/backend.ts';

const counts = (over: Partial<Record<StoreName, number>> = {}) =>
  Object.fromEntries(DATA_TYPES.map((d) => [d.store, over[d.store] ?? 0])) as Record<StoreName, number>;

describe('DATA_TYPES', () => {
  it('lists every record store once, with its repo folder', () => {
    expect(DATA_TYPES.map((d) => d.store)).toEqual(['products', 'clients', 'orders', 'payments', 'stock', 'recipes', 'suppliers', 'purchases', 'levels']);
    expect(DATA_TYPES.find((d) => d.store === 'levels')).toMatchObject({ label: 'Work levels', folder: 'levels' });
  });
});

describe('pathsToDelete', () => {
  const paths = ['meta.json', 'README.md', 'backups/sales-backup-2026-11-28-0905.json', 'clients/c1.json', 'orders/2026/11/o1.json', 'ordersx/a.json', 'stock/2026/10/s1.json'];
  it('keeps meta, README, backups and the folders not chosen', () =>
    expect(pathsToDelete(paths, ['orders', 'stock'])).toEqual(['orders/2026/11/o1.json', 'stock/2026/10/s1.json']));
  it('nothing chosen, nothing deleted', () => expect(pathsToDelete(paths, [])).toEqual([]));
});

describe('deleteWarnings', () => {
  it('none when only unreferenced data is kept', () =>
    expect(deleteWarnings(['products', 'orders', 'payments', 'stock', 'recipes', 'suppliers', 'purchases', 'levels'], counts({ clients: 4 }))).toEqual([]));
  it('names kept data that refers to deleted data, skipping empty kept types', () =>
    expect(deleteWarnings(['products', 'clients'], counts({ orders: 3, payments: 2, purchases: 0, recipes: 1 }))).toEqual([
      'Orders you keep refer to deleted products and clients.',
      'Payments you keep refer to deleted clients.',
      'Recipes you keep refer to deleted products.',
    ]));
});

describe('backupPath', () => {
  it('dates the file in local time', () =>
    expect(backupPath(new Date(2026, 10, 28, 9, 5))).toBe('backups/sales-backup-2026-11-28-0905.json'));
});
