// Qué panel de un tablero está abierto. Funciones puras
import { describe, expect, it } from 'vitest';
import { initialBoard, openPanel, panelFromHash, type BoardState } from './boardState';

const CLOSED: BoardState = { open: null, visits: {} };
const IDS = ['cursos', 'ventas', 'avisos'];

describe('openPanel', () => {
  it('abre uno a la vez y cuenta cada apertura', () => {
    const first = openPanel(CLOSED, 'cursos');
    expect(first).toEqual({ open: 'cursos', visits: { cursos: 1 } });
    const second = openPanel(first, 'ventas');
    expect(second).toEqual({ open: 'ventas', visits: { cursos: 1, ventas: 1 } });
    expect(openPanel(second, 'cursos')).toEqual({
      open: 'cursos',
      visits: { cursos: 2, ventas: 1 },
    });
  });

  it('al cerrar recuerda lo que ya se abrió, para no volver a bajarlo', () => {
    const open = openPanel(CLOSED, 'cursos');
    expect(openPanel(open, null)).toEqual({ open: null, visits: { cursos: 1 } });
  });

  it('pedir lo que ya está no cambia nada, ni el objeto', () => {
    const open = openPanel(CLOSED, 'cursos');
    expect(openPanel(open, 'cursos')).toBe(open);
    expect(openPanel(CLOSED, null)).toBe(CLOSED);
  });

  it('no modifica el estado que recibe', () => {
    const open = openPanel(CLOSED, 'cursos');
    openPanel(open, 'ventas');
    expect(open).toEqual({ open: 'cursos', visits: { cursos: 1 } });
    expect(CLOSED).toEqual({ open: null, visits: {} });
  });
});

describe('panelFromHash', () => {
  it('lee el panel de la dirección', () => {
    expect(panelFromHash('#ventas', IDS)).toBe('ventas');
  });

  it('sin nada es ninguno', () => {
    expect(panelFromHash('', IDS)).toBeNull();
    expect(panelFromHash('#', IDS)).toBeNull();
  });

  it('un ancla que no es un panel no dice nada del tablero', () => {
    expect(panelFromHash('#contenido', IDS)).toBeUndefined();
    expect(panelFromHash('#ventas-2', IDS)).toBeUndefined();
  });
});

describe('initialBoard', () => {
  it('manda la dirección sobre el panel que abre solo', () => {
    expect(initialBoard('#avisos', IDS, 'cursos')).toEqual({
      open: 'avisos',
      visits: { avisos: 1 },
    });
  });

  it('sin panel en la dirección, o con uno que no existe, abre el de siempre', () => {
    const usual = { open: 'cursos', visits: { cursos: 1 } };
    expect(initialBoard('', IDS, 'cursos')).toEqual(usual);
    expect(initialBoard('#no-existe', IDS, 'cursos')).toEqual(usual);
  });

  it('sin panel que abra solo llega todo cerrado y nada visitado', () => {
    expect(initialBoard('', IDS, null)).toEqual(CLOSED);
  });
});
