// La cabecera de la tienda y de la ficha de un curso para los buscadores. Funciones puras, sin DOM
import { describe, expect, it } from 'vitest';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { COURSES } from './CourseScreenTestKit';
import { META_DESCRIPTION_MAX, catalogHead, clipDescription, courseHead } from './courseSeo';

const ORIGIN = 'https://tudominio.mx';

describe('clipDescription', () => {
  it('deja en una línea y sin espacios repetidos lo que ya cabe', () => {
    expect(clipDescription('  Primera línea.\n\nSegunda   línea.  ')).toBe(
      'Primera línea. Segunda línea.',
    );
  });

  it('corta en una palabra, con puntos suspensivos y sin pasar del tope', () => {
    const long = 'palabra '.repeat(60);
    const clipped = clipDescription(long);
    expect(clipped.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
    expect(clipped.endsWith('palabra…')).toBe(true);
  });

  it('un texto sin espacios se corta donde toca', () => {
    expect(clipDescription('a'.repeat(300))).toBe(`${'a'.repeat(META_DESCRIPTION_MAX - 1)}…`);
  });
});

describe('catalogHead y courseHead', () => {
  it('la tienda lleva su descripción y /cursos como dirección canónica, aunque el origen traiga diagonal', () => {
    expect(catalogHead(`${ORIGIN}/`)).toEqual({
      description: courseCatalogLaneText.seo.description,
      canonical: `${ORIGIN}/cursos`,
      ogType: 'website',
    });
  });

  it('cada curso lleva su propia dirección canónica y su descripción recortada', () => {
    const [bio] = COURSES.subjects;
    if (!bio) throw new Error('sin curso de prueba');
    expect(courseHead(bio, ORIGIN)).toEqual({
      description: 'Descripción del curso de prueba.',
      canonical: `${ORIGIN}/cursos/biologia-de-prueba`,
      ogType: 'website',
    });
    const wordy = courseHead({ ...bio, description: 'muy largo '.repeat(40) }, ORIGIN);
    expect(wordy.description.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
  });

  it('la descripción de la tienda y la de respaldo de un curso caben sin cortarse y no traen precios', () => {
    const [, chem] = COURSES.subjects;
    if (!chem) throw new Error('sin segundo curso de prueba');
    const fallback = courseHead(chem, ORIGIN).description;
    for (const description of [courseCatalogLaneText.seo.description, fallback]) {
      expect(description.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
      expect(description.endsWith('…')).toBe(false);
      expect(description).not.toMatch(/\$|MXN|pesos/i);
    }
    expect(fallback).toContain('Química de prueba');
  });
});
