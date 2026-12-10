import { describe, expect, it } from 'vitest';
import { buildTransferCsv, csvAmount, csvCell } from './transferCsv';

describe('csvCell', () => {
  it('deja igual el texto sencillo', () => {
    expect(csvCell('Ana López')).toBe('Ana López');
  });
  it('encierra en comillas lo que lleva coma, comillas o salto de línea', () => {
    expect(csvCell('Pérez, Ana')).toBe('"Pérez, Ana"');
    expect(csvCell('Ana "la jefa"')).toBe('"Ana ""la jefa"""');
    expect(csvCell('uno\ndos')).toBe('"uno\ndos"');
  });
  it('neutraliza lo que una hoja de cálculo leería como fórmula', () => {
    expect(csvCell('=SUMA(A1)')).toBe("'=SUMA(A1)");
    expect(csvCell('+52 999')).toBe("'+52 999");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('@cuenta')).toBe("'@cuenta");
  });
});

describe('buildTransferCsv', () => {
  const header = ['Promotor', 'Monto', 'Concepto'] as const;
  it('arma encabezado y un renglón por promotor con monto a pagar', () => {
    const csv = buildTransferCsv(
      [
        { name: 'Ana', amountMxn: 60 },
        { name: 'Beto', amountMxn: 1234.5 },
        { name: 'Sin saldo', amountMxn: 0 },
        { name: 'Negativo', amountMxn: -50 },
      ],
      header,
      'Comisiones 2027-01',
    );
    expect(csv).toBe(
      'Promotor,Monto,Concepto\r\nAna,60.00,Comisiones 2027-01\r\nBeto,1234.50,Comisiones 2027-01\r\n',
    );
  });
  it('no lleva columnas de cuentas bancarias', () => {
    const csv = buildTransferCsv([{ name: 'Ana', amountMxn: 10 }], header, 'x');
    expect(csv.split('\r\n')[0]?.split(',')).toHaveLength(3);
  });
  it('el monto lleva dos decimales y punto', () => {
    expect(csvAmount(5)).toBe('5.00');
    expect(csvAmount(0.1 + 0.2)).toBe('0.30');
  });
});
