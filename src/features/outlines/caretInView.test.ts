// Cuánto se desplaza la página para que el renglón donde escribes no quede detrás de una barra ni del teclado
import { describe, expect, it } from 'vitest';
import { NAV_ID } from '@/app/layout/BottomNav';
import { BOTTOM_NAV, scrollToFit, scrollToMenu } from './caretInView';

/** La franja que se lee, entre la barra del editor y el menú de abajo o el teclado */
const band = { top: 100, bottom: 300 };
const line = (top: number, height = 24) => ({ top, bottom: top + height });
/** Dónde queda el renglón después de desplazar */
const after = (top: number, height = 24, where = band) => {
  const moved = line(top, height);
  const delta = scrollToFit(moved, where);
  return { top: moved.top - delta, bottom: moved.bottom - delta };
};

it('el menú de abajo que se mide es el de la app', () => {
  expect(BOTTOM_NAV).toBe(NAV_ID);
});

describe('scrollToMenu', () => {
  it('no mueve nada si el menú cabe arriba del pie', () => {
    expect(scrollToMenu({ top: 150, bottom: 280 }, band)).toBe(0);
  });

  it('baja lo justo para que el pie no lo tape', () => {
    expect(scrollToMenu({ top: 200, bottom: 320 }, band)).toBe(24);
  });

  it('no saca por arriba la línea de la que se trata', () => {
    expect(scrollToMenu({ top: 150, bottom: 500 }, band)).toBe(18);
    expect(scrollToMenu({ top: 132, bottom: 500 }, band)).toBe(0);
  });

  it('sube a buscar la línea si se abrió con ella fuera de la vista', () => {
    expect(scrollToMenu({ top: -200, bottom: -20 }, band)).toBe(-332);
    expect(scrollToMenu({ top: 120, bottom: 250 }, band)).toBe(-12);
  });
});

describe('scrollToFit', () => {
  it('no mueve nada si el renglón ya se ve', () => {
    expect(scrollToFit(line(150), band)).toBe(0);
    expect(scrollToFit(line(104), band)).toBe(0);
    expect(scrollToFit(line(272), band)).toBe(0);
  });

  it('un renglón detrás del menú o del teclado sube, y deja otro de aire debajo', () => {
    expect(scrollToFit(line(290), band)).toBe(38);
    expect(after(290)).toEqual({ top: 252, bottom: 276 });
    expect(after(700).bottom).toBe(band.bottom - 24);
  });

  it('un renglón detrás de la barra del editor baja, y deja otro de aire arriba', () => {
    expect(scrollToFit(line(90), band)).toBe(-34);
    expect(after(90)).toEqual({ top: 124, bottom: 148 });
    expect(after(-400).top).toBe(band.top + 24);
  });

  it('en una franja muy baja el renglón nunca queda detrás de la barra de arriba', () => {
    const low = { top: 100, bottom: 140 };
    expect(after(200, 30, low).top).toBeGreaterThanOrEqual(low.top);
  });
});
