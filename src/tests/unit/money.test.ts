import { describe, it, expect } from 'vitest';
import { toPaise, toRupees, computeLineTotalPaise, computeDocumentTotalsPaise } from '../../common/money/index.js';

describe('money (integer paise)', () => {
  it('converts rupees <-> paise without float drift', () => {
    expect(toPaise(0.1 + 0.2)).toBe(30);
    expect(toPaise(266.5)).toBe(26650);
    expect(toRupees(26650)).toBe(266.5);
    expect(toPaise(null)).toBe(0);
    expect(toPaise(undefined)).toBe(0);
  });

  it('computes line totals with discount then tax', () => {
    // 3 × ₹100 = 300, minus ₹30 discount = 270, +18% tax = 48.60 → 318.60
    const r = computeLineTotalPaise({ price: 100, quantity: 3, discount: 30, taxPct: 18 });
    expect(r).toEqual({ lineSubtotal: 30000, lineDiscount: 3000, lineTax: 4860, lineTotal: 31860 });
  });

  it('applies a document discount proportionally to tax', () => {
    const a = computeLineTotalPaise({ price: 1000, quantity: 1, taxPct: 18 }); // 1000 + 180
    const b = computeLineTotalPaise({ price: 500, quantity: 2, taxPct: 5 }); // 1000 + 50
    const t = computeDocumentTotalsPaise({ items: [a, b], discount: 200 });
    expect(t.subtotal).toBe(200000);
    expect(t.discount).toBe(20000);
    expect(t.taxableAmount).toBe(180000);
    // tax scaled by 1800/2000 → 230 * 0.9 = 207
    expect(t.taxTotal).toBe(20700);
    expect(t.total).toBe(200700);
    expect(Number.isInteger(t.total)).toBe(true);
  });

  it('never produces a negative taxable amount', () => {
    const a = computeLineTotalPaise({ price: 10, quantity: 1, taxPct: 18 });
    const t = computeDocumentTotalsPaise({ items: [a], discount: 50 });
    expect(t.taxableAmount).toBe(0);
    expect(t.total).toBe(0);
  });
});
