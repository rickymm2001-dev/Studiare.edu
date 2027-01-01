// Lo que el pie y las líneas del esquema de la clase calculan sin pintar nada
import { describe, expect, it } from 'vitest';
import { soundingLine } from './soundingLine';
import { keyboardHeight } from './useKeyboardLift';

describe('keyboardHeight', () => {
  it('es lo que tapa el teclado, y cero sin él', () => {
    expect(keyboardHeight(844, { height: 844, offsetTop: 0, scale: 1 })).toBe(0);
    expect(keyboardHeight(844, { height: 508, offsetTop: 0, scale: 1 })).toBe(336);
    // En iPhone lo que se ve se recorre dentro de la página
    expect(keyboardHeight(844, { height: 508, offsetTop: 100, scale: 1 })).toBe(236);
    expect(keyboardHeight(844, { height: 508, offsetTop: 400, scale: 1 })).toBe(0);
  });

  it('ampliar con dos dedos no es un teclado', () => {
    expect(keyboardHeight(844, { height: 422, offsetTop: 0, scale: 2 })).toBe(0);
  });
});

describe('soundingLine', () => {
  const nodes = [
    { id: 'a', text: 'Uno', children: [{ id: 'b', text: 'Dos', children: [] }] },
    { id: 'c', text: 'Tres', children: [] },
    { id: 'd', text: 'Sin minuto', children: [] },
  ];
  const moments = {
    a: { part: 1, seconds: 10 },
    b: { part: 1, seconds: 40 },
    c: { part: 2, seconds: 5 },
  };

  it('es la última con minuto que el video ya pasó en esa parte, también entre las de adentro', () => {
    expect(soundingLine(nodes, moments, { part: 1, seconds: 5 })).toBeNull();
    expect(soundingLine(nodes, moments, { part: 1, seconds: 39 })).toBe('a');
    expect(soundingLine(nodes, moments, { part: 1, seconds: 400 })).toBe('b');
    expect(soundingLine(nodes, moments, { part: 2, seconds: 6 })).toBe('c');
  });

  it('sin reloj o sin minutos no hay ninguna', () => {
    expect(soundingLine(nodes, moments, null)).toBeNull();
    expect(soundingLine(nodes, undefined, { part: 1, seconds: 50 })).toBeNull();
  });
});
