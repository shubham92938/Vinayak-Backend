import { describe, it, expect } from 'vitest';
import { serialize } from '../../common/utils/serialize.js';

describe('serialize', () => {
  it('exposes string ids at every level, converts money and dates, hides secrets', () => {
    const out = serialize(
      {
        _id: 'sva-sale-01',
        __v: 3,
        total: 31860,
        passwordHash: 'x',
        createdAt: new Date('2026-04-01T00:00:00Z'),
        items: [{ _id: 'line-1', price: 10050, quantity: 2 }],
      },
      { money: ['total'], moneyArrays: [{ path: 'items', fields: ['price'] }] },
    );
    expect(out).toEqual({
      id: 'sva-sale-01',
      total: 318.6,
      createdAt: '2026-04-01T00:00:00.000Z',
      items: [{ id: 'line-1', price: 100.5, quantity: 2 }],
    });
  });

  it('handles arrays and null', () => {
    expect(serialize(null)).toBeNull();
    expect(serialize([{ _id: 'a', amount: 100 }], { money: ['amount'] })).toEqual([{ id: 'a', amount: 1 }]);
  });
});
