import { describe, expect, it } from 'vitest';
import { initialsOf } from './initials';

describe('iniciales del avatar', () => {
  it('toma la primera letra de las dos primeras palabras', () => {
    expect(initialsOf('Ana Torres')).toBe('AT');
  });

  it('con una sola palabra toma sus dos primeras letras', () => {
    expect(initialsOf('  ricardo ')).toBe('RI');
  });

  it('se salta las partículas, de, del, la, y', () => {
    expect(initialsOf('Instructora de prueba')).toBe('IP');
    expect(initialsOf('María de la Luz')).toBe('ML');
  });

  it('si todo son partículas usa lo que hay', () => {
    expect(initialsOf('de la')).toBe('DL');
  });
});
