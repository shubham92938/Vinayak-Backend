import { describe, it, expect } from 'vitest';
import { toCsv } from '../../common/utils/csv.js';

describe('toCsv', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(toCsv(['a', 'b'], [['x,y', 'say "hi"'], ['line\nbreak', null]])).toBe('a,b\r\n"x,y","say ""hi"""\r\n"line\nbreak",');
  });

  it('neutralises formula injection in text but keeps negative numbers', () => {
    const csv = toCsv(['name', 'amount'], [['=HYPERLINK("http://evil")', -150.5], ['+cmd', 0], ['@SUM(A1)', 1], ['-2+3', 2]]);
    const lines = csv.split('\r\n');
    expect(lines[1]).toBe(`"'=HYPERLINK(""http://evil"")",-150.5`);
    expect(lines[2]).toBe(`'+cmd,0`);
    expect(lines[3]).toBe(`'@SUM(A1),1`);
    expect(lines[4]).toBe(`'-2+3,2`);
  });
});
