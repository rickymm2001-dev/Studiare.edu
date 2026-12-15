// La regalía tecleada en Configuración. Los nombres y los porcentajes son inventados, los de verdad solo viven en la base
import { describe, expect, it } from 'vitest';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { EMPTY_ROW, readRoyalty, royaltyChanged, royaltyTotal, toRows } from './royaltyDraft';

const errors = adminBoardText.royalty.errors;
const row = (label: string, pct: string) => ({ label, pct });

describe('readRoyalty', () => {
  it('lee las partes con coma o punto y no cuenta los renglones vacíos', () => {
    expect(readRoyalty([row(' Parte A ', '4'), EMPTY_ROW, row('Parte B', '2,5')])).toEqual({
      ok: true,
      shares: [
        { label: 'Parte A', pct: 4 },
        { label: 'Parte B', pct: 2.5 },
      ],
    });
    expect(readRoyalty([EMPTY_ROW])).toEqual({ ok: true, shares: [] });
  });

  it.each([
    ['sin nombre', [row('', '4')], errors.label],
    ['sin número', [row('Parte A', '')], errors.pct],
    ['en cero', [row('Parte A', '0')], errors.pct],
    ['negativo', [row('Parte A', '-1')], errors.pct],
    ['con tres decimales', [row('Parte A', '1.234')], errors.pct],
    ['con letras', [row('Parte A', '4 %')], errors.pct],
    ['con el nombre repetido', [row('Parte A', '4'), row('parte a', '2')], errors.repeated],
    ['con más de cien', [row('Parte A', '60'), row('Parte B', '41')], errors.total],
  ])('%s dice qué corregir', (_name, rows, error) => {
    expect(readRoyalty(rows)).toEqual({ ok: false, error });
    expect(royaltyTotal(rows)).toBeNull();
  });
});

describe('royaltyChanged', () => {
  const saved = toRows([{ label: 'Parte A', pct: 2.5 }]);

  it('el mismo número escrito de otra forma no es un cambio', () => {
    expect(royaltyChanged(saved, [row('Parte A ', '2,50'), EMPTY_ROW])).toBe(false);
  });

  it('otro número, otro nombre, una parte más o una menos sí lo son', () => {
    expect(royaltyChanged(saved, [row('Parte A', '3')])).toBe(true);
    expect(royaltyChanged(saved, [row('Parte B', '2.5')])).toBe(true);
    expect(royaltyChanged(saved, [...saved, row('Parte C', '1')])).toBe(true);
    expect(royaltyChanged(saved, [])).toBe(true);
  });
});

describe('royaltyTotal', () => {
  it('suma sin arrastrar decimales', () => {
    expect(royaltyTotal([row('Parte A', '0.1'), row('Parte B', '0.2')])).toBe(0.3);
    expect(royaltyTotal([])).toBe(0);
  });
});
