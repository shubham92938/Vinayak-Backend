/**
 * Minimal, dependency-free CSV serializer.
 * - RFC 4180 quoting for commas, quotes and newlines
 * - CSV/formula-injection protection: text cells starting with = + - @ TAB or CR
 *   are prefixed with an apostrophe so spreadsheets treat them as text.
 *   Numbers (including negative amounts) are left untouched.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const escape = (val: any): string => {
    if (val === null || val === undefined) return '';
    if (val instanceof Date) return val.toISOString();
    let s = typeof val === 'object' ? JSON.stringify(val) : String(val);
    if (typeof val !== 'number' && FORMULA_START.test(s)) s = `'${s}`;
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [headers.map(escape).join(',')];
  for (const row of rows) {
    lines.push(row.map(escape).join(','));
  }
  return lines.join('\r\n');
}

export function csvResponse(res: any, filename: string, csv: string) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.status(200).send('﻿' + csv); // BOM for Excel compatibility
}
