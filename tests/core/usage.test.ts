import { describe, expect, it } from 'vitest';
import { classInUse, variantInUse } from '../../src/core/usage.ts';

const data = {
  orders: [{ lines: [{ classId: 'sold', variantId: 'v1' }] }],
  stock: [
    { type: 'add', classId: 'added' },
    { type: 'remove', classId: 'removed' },
    { type: 'transform', inputs: [{ classId: 'in' }], outputs: [{ classId: 'out' }] },
  ],
  purchases: [{ lines: [{ classId: 'bought' }] }],
  recipes: [{ inputs: [{ classId: 'rin' }], outputs: [{ classId: 'rout' }] }],
} as any;

describe('classInUse (D-043)', () => {
  it('is used when sold, stocked, transformed, bought or in a recipe', () => {
    for (const id of ['sold', 'added', 'removed', 'in', 'out', 'bought', 'rin', 'rout']) expect(classInUse(id, data), id).toBe(true);
  });
  it('is unused otherwise', () => expect(classInUse('fresh', data)).toBe(false));
});

describe('variantInUse (D-043)', () => {
  it('is used once on an order line', () => {
    expect(variantInUse('v1', data.orders)).toBe(true);
    expect(variantInUse('v2', data.orders)).toBe(false);
  });
});
