import { csvCell, toCsv } from './csv';

describe('csvCell', () => {
  it.each([
    ['bark', 'bark'],
    ['a, b', '"a, b"'],
    ['dijo "hola"', '"dijo ""hola"""'],
    ['línea\nnueva', '"línea\nnueva"'],
    ['=HYPERLINK("x")', `"'=HYPERLINK(""x"")"`],
    ['+1', "'+1"],
    ['-x', "'-x"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['\tcmd', "'\tcmd"],
  ])('%j → %j', (input, expected) => {
    expect(csvCell(input)).toBe(expected);
  });

  it('números, booleanos y vacíos', () => {
    expect(csvCell(-3)).toBe('-3');
    expect(csvCell(true)).toBe('true');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });
});

describe('toCsv', () => {
  it('BOM, encabezado y CRLF', () => {
    expect(toCsv(['a', 'b'], [['x', 1]])).toBe('﻿a,b\r\nx,1\r\n');
  });
});
