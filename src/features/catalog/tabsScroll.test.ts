// El recorrido de lado de una barra de pestañas que no cabe. Hacia dónde quedan pestañas fuera de la vista y cuánto
// recorrer la barra para traer a la vista la pestaña elegida. Las medidas son las de la clase a 360 px de ancho
import { describe, expect, it } from 'vitest';
import { overflowOf, revealDelta } from './tabsScroll';

describe('overflowOf', () => {
  it('sin nada fuera de la vista no marca ningún lado', () => {
    expect(overflowOf({ scrollLeft: 0, scrollWidth: 360, clientWidth: 360 })).toBeNull();
    // Un pixel de redondeo no cuenta como pestañas fuera de la vista
    expect(overflowOf({ scrollLeft: 0, scrollWidth: 361, clientWidth: 360 })).toBeNull();
  });

  it('al inicio quedan pestañas hacia el final', () => {
    expect(overflowOf({ scrollLeft: 0, scrollWidth: 578, clientWidth: 360 })).toBe('end');
  });

  it('a la mitad quedan pestañas de los dos lados', () => {
    expect(overflowOf({ scrollLeft: 100, scrollWidth: 578, clientWidth: 360 })).toBe('both');
  });

  it('al final, aunque el navegador no llegue justo, solo quedan hacia el inicio', () => {
    expect(overflowOf({ scrollLeft: 218, scrollWidth: 578, clientWidth: 360 })).toBe('start');
    expect(overflowOf({ scrollLeft: 217.4, scrollWidth: 578, clientWidth: 360 })).toBe('start');
  });
});

describe('revealDelta', () => {
  const view = { left: 0, right: 360 };
  const fade = { start: 40, end: 40 };

  it('una pestaña que ya se ve fuera del margen no mueve la barra', () => {
    expect(revealDelta(view, { left: 102, right: 180 }, fade)).toBe(0);
  });

  it('una pestaña cortada al final se recorre hasta quedar fuera del margen', () => {
    // Cuestionario va de 277 a 381 y el margen del final empieza en 320
    expect(revealDelta(view, { left: 277, right: 381 }, fade)).toBe(61);
  });

  it('una pestaña cortada al inicio se recorre hacia atrás', () => {
    expect(revealDelta(view, { left: -50, right: 28 }, fade)).toBe(-90);
  });

  it('sin margen basta con que la pestaña se vea entera', () => {
    expect(revealDelta(view, { left: 277, right: 381 }, { start: 0, end: 0 })).toBe(21);
    expect(revealDelta(view, { left: 300, right: 360 }, { start: 0, end: 0 })).toBe(0);
  });

  it('si la pestaña no cabe con sus márgenes queda su inicio a la vista', () => {
    expect(revealDelta(view, { left: 100, right: 420 }, fade)).toBe(60);
  });
});
