import { center, centeredBlock, columns, sanitize, wrap } from './ticket-layout';

describe('ticket layout', () => {
  it('centers a line on the paper width', () => {
    expect(center('ABCD', 32)).toBe(`${' '.repeat(14)}ABCD`);
    expect(center('ABCD', 48)).toBe(`${' '.repeat(22)}ABCD`);
  });

  it('wraps between words and cuts words wider than the ticket', () => {
    expect(wrap('un deux trois', 8)).toEqual(['un deux', 'trois']);
    expect(wrap('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
    expect(wrap('a\n\nb', 8)).toEqual(['a', '', 'b']);
  });

  it('keeps only characters the printer can write', () => {
    expect(sanitize('L’œuf – 5 € 🍗 é')).toBe("L'oeuf - 5 EUR  é");
  });

  it('centers every line of a free text, or nothing when blank', () => {
    expect(centeredBlock('  \n ', 32)).toEqual([]);
    expect(centeredBlock('\nAB\n', 6)).toEqual(['  AB']);
  });

  it('pushes the amount to the right edge', () => {
    expect(columns('TOTAL', '100', 12)).toBe('TOTAL    100');
  });
});
