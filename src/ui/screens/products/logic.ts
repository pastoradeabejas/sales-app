import { normalizeName } from '../../../core/clients.ts';
import { normalizeGroup } from '../../../core/groups.ts';
import { parseAmount } from '../../../core/quantity.ts';
import { formatMoney, parseMoney, parseUnitCost } from '../../../core/money.ts';
import { saleUnitCost } from '../../../core/orders.ts';
import type { Cents, Decimals, UnitCost, Variant, VariantKind } from '../../../core/types.ts';

/** Required, max 60, unique within its group among non-archived classes (D-015). */
export function validateClassName(
  name: string,
  classes: { id: string; name: string; archived: boolean; group?: string }[],
  selfId?: string,
  group = '',
): string | null {
  const t = name.trim();
  if (!t) return 'Name is required';
  if (t.length > 60) return 'Name is too long (max 60)';
  const key = normalizeName(t);
  const g = normalizeGroup(group);
  return classes.some((c) => !c.archived && c.id !== selfId && normalizeGroup(c.group) === g && normalizeName(c.name) === key)
    ? 'A product with this name already exists in this group'
    : null;
}

/** Non-archived classes first, then by name. */
export function sortClasses<T extends { name: string; archived: boolean }>(classes: T[]): T[] {
  return [...classes].sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name));
}

export type ClassSide = 'products' | 'stock' | 'expenses';

/** Catalogue lists (D-025, D-028): Products = sold; Stock = inventory not sold (bulk, packaging); Expenses = expense items. */
export const sideClasses = <T extends { sellable: boolean; trackStock: boolean }>(classes: T[], side: ClassSide): T[] =>
  classes.filter((c) => (side === 'products' ? c.sellable : side === 'stock' ? !c.sellable && c.trackStock : !c.sellable && !c.trackStock));

/** Expenses list (D-029): last amount paid for an expense item and its totals this month and this year. */
export function expenseFigures(
  purchases: { date: string; createdAt: string; voided: boolean; lines: { classId: string; lineTotal: number }[] }[],
  classId: string,
  today: string,
): { last: number | null; lastDate: string | null; month: number; year: number } {
  let last: number | null = null;
  let lastKey = '';
  let lastDate: string | null = null;
  let month = 0;
  let year = 0;
  for (const p of purchases) {
    if (p.voided) continue;
    const paid = p.lines.filter((x) => x.classId === classId).reduce((s, x) => s + x.lineTotal, 0);
    if (!p.lines.some((x) => x.classId === classId)) continue;
    if (p.date.startsWith(today.slice(0, 7))) month += paid;
    if (p.date.startsWith(today.slice(0, 4))) year += paid;
    const key = p.date + p.createdAt;
    if (key > lastKey) [lastKey, last, lastDate] = [key, paid, p.date];
  }
  return { last, lastDate, month, year };
}

export const sortedVariants = <T extends { sortOrder: number }>(vs: T[]): T[] =>
  [...vs].sort((a, b) => a.sortOrder - b.sortOrder);

/** Moves a variant one place up (-1) or down (1) and renumbers sortOrder 1..n. */
export function moveVariant<T extends { id: string; sortOrder: number }>(vs: T[], id: string, dir: -1 | 1): T[] {
  const list = sortedVariants(vs);
  const i = list.findIndex((v) => v.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  [list[i], list[j]] = [list[j], list[i]];
  return list.map((v, n) => ({ ...v, sortOrder: n + 1 }));
}

export interface VariantForm {
  label: string;
  kind: VariantKind;
  amountText: string;
  priceText: string;
  costText: string;
}
export interface VariantValue {
  label: string;
  kind: VariantKind;
  baseAmount: number | null;
  price: Cents;
  /** Extra cost per item (per unit when variable) on top of the class average: packaging… */
  extraCost: UnitCost | null;
}
/** Empty variant form; the first variant of a class starts as "Standard", amount 1. */
export function newVariantForm(first: boolean): VariantForm {
  return { label: first ? 'Standard' : '', kind: 'fixed', amountText: first ? '1' : '', priceText: '', costText: '' };
}
type VariantErrors = Partial<Record<'label' | 'amount' | 'price' | 'extraCost', string>>;

export function parseVariantForm(
  f: VariantForm,
  decimals: Decimals,
  siblings: { id: string; label: string; archived: boolean }[],
  selfId?: string,
): { errors: VariantErrors; value: VariantValue | null } {
  const errors: VariantErrors = {};
  const label = f.label.trim();
  if (!label) errors.label = 'Label is required';
  else if (label.length > 60) errors.label = 'Label is too long (max 60)';
  else if (siblings.some((v) => !v.archived && v.id !== selfId && normalizeName(v.label) === normalizeName(label)))
    errors.label = 'A variant with this label already exists';
  const baseAmount = f.kind === 'fixed' ? parseAmount(f.amountText, decimals) : null;
  if (f.kind === 'fixed' && baseAmount === null) errors.amount = 'Enter an amount greater than 0';
  const price = parseMoney(f.priceText);
  if (price === null) errors.price = 'Enter a price (0 to 1,000,000)';
  const costBlank = f.costText.trim() === '';
  const extraCost = costBlank ? null : parseUnitCost(f.costText);
  if (!costBlank && extraCost === null) errors.extraCost = 'Enter a valid cost or leave empty';
  if (Object.keys(errors).length) return { errors, value: null };
  return { errors, value: { label, kind: f.kind, baseAmount, price: price as Cents, extraCost } };
}

/** Key for a new custom field from its label, unique among existing keys. */
export function fieldKey(label: string, existing: string[]): string {
  const base = normalizeName(label).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'field';
  let key = base;
  for (let n = 2; existing.includes(key); n++) key = `${base}_${n}`;
  return key;
}

/** Price as shown in tables: per item for fixed, per base unit for variable. */
export const priceLabel = (v: { kind: VariantKind; price: Cents }, unitName: string): string =>
  formatMoney(v.price) + (v.kind === 'variable' ? `/${unitName}` : '');

/** Cost shown in the table: a variant's sale cost (§3.6b), or the class average per unit when `v` is null. */
export function costLabel(
  v: Pick<Variant, 'kind' | 'cost' | 'baseAmount' | 'extraCost'> | null,
  avg: UnitCost | null,
  decimals: Decimals,
  unitName: string,
): string {
  const cost = v ? saleUnitCost(v, avg, decimals) : avg;
  // Rounded up to whole cents for readability (D-030); the stored cost keeps 4 decimals.
  return cost === null ? '—' : formatMoney(Math.ceil(Number(cost.toPrecision(12)))) + (!v || v.kind === 'variable' ? `/${unitName}` : '');
}
