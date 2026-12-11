import { describe, expect, it } from 'vitest';
import { returnPathFromState } from './accessHelpers';

describe('a dónde volver después de entrar', () => {
  it('acepta una ficha o el catálogo de cursos', () => {
    expect(returnPathFromState({ from: '/cursos/anatomia/bloque-1?tab=syllabus' })).toBe(
      '/cursos/anatomia/bloque-1?tab=syllabus',
    );
    expect(returnPathFromState({ from: '/cursos?materia=anatomia' })).toBe(
      '/cursos?materia=anatomia',
    );
    expect(returnPathFromState({ from: '/cursos' })).toBe('/cursos');
  });

  it('no acepta otras direcciones, ni sitios de fuera', () => {
    for (const from of [
      '/configuracion',
      '//evil.example/cursos',
      'https://evil.example',
      '/cursosx',
      42,
      null,
    ]) {
      expect(returnPathFromState({ from })).toBeNull();
    }
    expect(returnPathFromState(null)).toBeNull();
    expect(returnPathFromState('x')).toBeNull();
  });
});
