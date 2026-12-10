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
  const header = ['Promotor', 'Id', 'Correo', 'Monto', 'Concepto'] as const;
  const ANA = 'aaaaaaaa-1111-4111-8111-111111111111';
  const BETO = 'bbbbbbbb-2222-4222-8222-222222222222';
  it('arma encabezado y un renglón por promotor con monto a pagar', () => {
    const csv = buildTransferCsv(
      [
        { name: 'Ana', promoterId: ANA, email: 'ana@x.mx', amountMxn: 60 },
        { name: 'Beto', promoterId: BETO, email: 'beto@x.mx', amountMxn: 1234.5 },
        { name: 'Sin saldo', promoterId: BETO, email: 'a@x.mx', amountMxn: 0 },
        { name: 'Negativo', promoterId: BETO, email: 'a@x.mx', amountMxn: -50 },
      ],
      header,
      'Comisiones 2027-01',
    );
    expect(csv).toBe(
      'Promotor,Id,Correo,Monto,Concepto\r\nAna,aaaaaaaa,ana@x.mx,60.00,Comisiones 2027-01\r\nBeto,bbbbbbbb,beto@x.mx,1234.50,Comisiones 2027-01\r\n',
    );
  });
  it('identifica al promotor con su id corto y su correo, sin cuentas bancarias', () => {
    const csv = buildTransferCsv(
      [{ name: 'Ana', promoterId: ANA, email: 'ana@x.mx', amountMxn: 10 }],
      header,
      'x',
    );
    expect(csv.split('\r\n')[0]?.split(',')).toHaveLength(5);
    expect(csv).not.toMatch(/clabe|cuenta/i);
  });
  it('neutraliza un alias o un correo que parezca fórmula', () => {
    const csv = buildTransferCsv(
      [{ name: '=SUMA(A1)', promoterId: ANA, email: '+a@x.mx', amountMxn: 10 }],
      header,
      'x',
    );
    expect(csv).toContain("'=SUMA(A1),aaaaaaaa,'+a@x.mx,10.00,x");
  });
  it('el monto lleva dos decimales y punto', () => {
    expect(csvAmount(5)).toBe('5.00');
    expect(csvAmount(0.1 + 0.2)).toBe('0.30');
  });
});
