/**
 * Money handling. All financial values are stored internally as integer
 * paise (1 INR = 100 paise) to avoid floating-point errors. The API layer
 * serialises to rupee decimals and accepts rupee decimals on input.
 *
 * Conventions used across the codebase:
 *   - Mongoose documents store money fields as integer `Number` (paise).
 *   - API request bodies use rupee decimals (e.g. 123.45).
 *   - API responses use rupee decimals.
 *   - The money helper functions below convert at the boundaries.
 */

/** Convert a rupee amount to integer paise. Returns 0 for null/undefined. */
export function toPaise(rupees: number | null | undefined): number {
  if (rupees === null || rupees === undefined || Number.isNaN(Number(rupees))) return 0;
  return Math.round(Number(rupees) * 100);
}

/** Convert integer paise to a rupee decimal. */
export function toRupees(paise: number | null | undefined): number {
  if (paise === null || paise === undefined || Number.isNaN(Number(paise))) return 0;
  return Math.round(Number(paise)) / 100;
}

/** Add two paise amounts. */
export function addPaise(a: number, b: number): number {
  return (a || 0) + (b || 0);
}

/** Multiply a paise amount by a (possibly fractional) factor, rounding to paise. */
export function mulPaise(paise: number, factor: number): number {
  return Math.round((paise || 0) * factor);
}

/** Subtract b from a in paise. */
export function subPaise(a: number, b: number): number {
  return (a || 0) - (b || 0);
}

/** Sum an array of paise values. */
export function sumPaise(values: number[]): number {
  return values.reduce((acc, v) => acc + (v || 0), 0);
}

/**
 * Compute the line total for an item in paise.
 * lineTotal = round(price * qty) - round(discount on line) + tax.
 * `taxPct` is a percentage (e.g. 18 for 18%). Discount is rupees (converted).
 */
export function computeLineTotalPaise(params: {
  price: number; // rupees
  quantity: number; // units
  discount?: number; // rupees, whole-line discount
  taxPct?: number; // percent
}): { lineSubtotal: number; lineDiscount: number; lineTax: number; lineTotal: number } {
  const pricePaise = toPaise(params.price);
  const qty = Number(params.quantity) || 0;
  const lineSubtotal = mulPaise(pricePaise, qty);
  const lineDiscount = toPaise(params.discount);
  const taxable = lineSubtotal - lineDiscount;
  const taxPct = Number(params.taxPct) || 0;
  const lineTax = mulPaise(taxable, taxPct / 100);
  const lineTotal = taxable + lineTax;
  return { lineSubtotal, lineDiscount, lineTax, lineTotal };
}

/**
 * Compute document-level totals in paise from item line totals.
 * discount: whole-document discount in rupees (reduces subtotal before tax).
 * Returns all components in paise plus a grand total.
 */
export function computeDocumentTotalsPaise(params: {
  items: { lineSubtotal: number; lineTax: number; lineTotal: number }[];
  discount?: number; // rupees, applied to subtotal
  taxStrategy?: 'inclusive' | 'exclusive'; // default exclusive
}): {
  subtotal: number;
  discount: number;
  taxableAmount: number;
  taxTotal: number;
  total: number;
} {
  const items = params.items ?? [];
  const rawSubtotal = sumPaise(items.map((i) => i.lineSubtotal));
  const rawTaxTotal = sumPaise(items.map((i) => i.lineTax));
  const docDiscount = toPaise(params.discount);
  // Document discount is applied proportionally; for simplicity we reduce
  // the subtotal and keep the precomputed item taxes (taxes already exclude
  // the per-line discount inside computeLineTotalPaise).
  const subtotalAfterDiscount = Math.max(0, rawSubtotal - docDiscount);
  // Recompute tax proportionally to the discounted subtotal.
  const taxTotal = rawSubtotal > 0 ? mulPaise(rawTaxTotal, subtotalAfterDiscount / rawSubtotal) : 0;
  const total = subtotalAfterModal(subtotalAfterDiscount, taxTotal);
  return {
    subtotal: rawSubtotal,
    discount: docDiscount,
    taxableAmount: subtotalAfterDiscount,
    taxTotal,
    total,
  };
}

function subtotalAfterModal(subtotal: number, tax: number): number {
  return subtotal + tax;
}
