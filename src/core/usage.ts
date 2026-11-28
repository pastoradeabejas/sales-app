// Whether a product or variant was ever used (D-043): unused ones are deleted instead of archived.
import type { Id, Order, Purchase, Recipe, StockEvent } from './types.ts';

export interface UsageData {
  orders: Pick<Order, 'lines'>[];
  stock: StockEvent[];
  purchases: Pick<Purchase, 'lines'>[];
  recipes: Pick<Recipe, 'inputs' | 'outputs'>[];
}

const has = (items: { classId: Id }[], id: Id) => items.some((x) => x.classId === id);

/** Sold, stocked (add, remove, transform), bought or used in a recipe, voided records included. */
export function classInUse(id: Id, d: UsageData): boolean {
  return (
    d.orders.some((o) => has(o.lines, id)) ||
    d.stock.some((e) => (e.type === 'transform' ? has(e.inputs, id) || has(e.outputs, id) : e.classId === id)) ||
    d.purchases.some((p) => has(p.lines, id)) ||
    d.recipes.some((r) => has(r.inputs, id) || has(r.outputs, id))
  );
}

/** On any order line, voided orders included. */
export function variantInUse(id: Id, orders: Pick<Order, 'lines'>[]): boolean {
  return orders.some((o) => o.lines.some((l) => l.variantId === id));
}
