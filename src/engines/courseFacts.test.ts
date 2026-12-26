// Duraciones y ahorro de la ficha de un curso. Los precios de aquí son valores de prueba, no los de ningún producto
import { describe, expect, it } from 'vitest';
import {
  MAX_LESSON_SECONDS,
  bundleSaving,
  compareBundle,
  courseDurations,
  courseSaving,
  saneLessonSeconds,
  sumLessonSeconds,
  type CourseSavingShape,
} from './courseFacts';

const offer = (priceMxn: number) => ({ priceMxn });
const lesson = (priceMxn: number | null, isFreeSample = false) => ({
  offer: priceMxn === null ? null : offer(priceMxn),
  isFreeSample,
});

describe('saneLessonSeconds', () => {
  it('deja pasar una duración normal, hasta cuatro horas justas', () => {
    expect(saneLessonSeconds(1080)).toBe(1080);
    expect(saneLessonSeconds(1)).toBe(1);
    expect(saneLessonSeconds(MAX_LESSON_SECONDS)).toBe(MAX_LESSON_SECONDS);
  });

  it('descarta la clase de 133860 segundos y cualquier otra arriba de cuatro horas', () => {
    expect(saneLessonSeconds(133860)).toBeNull();
    expect(saneLessonSeconds(MAX_LESSON_SECONDS + 1)).toBeNull();
  });

  it('descarta lo que falta y lo que no es una duración', () => {
    for (const value of [null, undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(saneLessonSeconds(value)).toBeNull();
    }
  });
});

describe('sumLessonSeconds', () => {
  it('suma solo las duraciones creíbles y cuenta las que dejó fuera', () => {
    expect(sumLessonSeconds([600, 900, null, 133860, 0])).toEqual({
      seconds: 1500,
      counted: 2,
      missing: 3,
    });
  });

  it('sin clases da cero', () => {
    expect(sumLessonSeconds([])).toEqual({ seconds: 0, counted: 0, missing: 0 });
  });
});

describe('courseDurations', () => {
  it('da el total por unidad y el del curso, sin la clase mal capturada', () => {
    const totals = courseDurations({
      blocks: [
        { id: 'a', lessons: [{ durationSeconds: 600 }, { durationSeconds: 133860 }] },
        { id: 'b', lessons: [{ durationSeconds: 1200 }, { durationSeconds: null }] },
        { id: 'c', lessons: [] },
      ],
    });
    expect(totals.units.get('a')).toEqual({ seconds: 600, counted: 1, missing: 1 });
    expect(totals.units.get('b')).toEqual({ seconds: 1200, counted: 1, missing: 1 });
    expect(totals.units.get('c')).toEqual({ seconds: 0, counted: 0, missing: 0 });
    expect(totals.course).toEqual({ seconds: 1800, counted: 2, missing: 2 });
  });
});

describe('bundleSaving', () => {
  it('da la diferencia y el porcentaje hacia abajo', () => {
    expect(bundleSaving(250, [100, 100, 100])).toEqual({
      separateMxn: 300,
      savedMxn: 50,
      percent: 16,
      parts: 3,
    });
  });

  it('suma en centavos, sin fracciones raras', () => {
    expect(bundleSaving(0.25, [0.1, 0.2])).toMatchObject({ separateMxn: 0.3, savedMxn: 0.05 });
  });

  it('no hay ahorro si el paquete cuesta lo mismo o más', () => {
    expect(bundleSaving(300, [100, 100, 100])).toBeNull();
    expect(bundleSaving(301, [100, 100, 100])).toBeNull();
  });

  it('no compara si una parte no se vende suelta, si no hay partes o si el paquete no se vende', () => {
    expect(bundleSaving(250, [100, null, 100])).toBeNull();
    expect(bundleSaving(250, [100, 0])).toBeNull();
    expect(bundleSaving(250, [])).toBeNull();
    expect(bundleSaving(null, [100, 100])).toBeNull();
    expect(bundleSaving(0, [100, 100])).toBeNull();
    expect(bundleSaving(Number.NaN, [100, 100])).toBeNull();
  });
});

describe('compareBundle', () => {
  it('distingue una parte que no se vende suelta de un paquete que no sale más barato', () => {
    expect(compareBundle(250, [100, null, 100])).toEqual({ kind: 'unavailable' });
    expect(compareBundle(300, [100, 100, 100])).toEqual({ kind: 'none', partsCheaper: false });
    expect(compareBundle(301, [100, 100, 100])).toEqual({ kind: 'none', partsCheaper: true });
    expect(compareBundle(300.01, [100, 100, 100])).toEqual({ kind: 'none', partsCheaper: true });
    expect(compareBundle(250, [100, 100, 100])).toEqual({
      kind: 'saving',
      saving: { separateMxn: 300, savedMxn: 50, percent: 16, parts: 3 },
    });
  });

  it('sin paquete a la venta o sin partes no hay comparación', () => {
    expect(compareBundle(null, [100])).toEqual({ kind: 'unavailable' });
    expect(compareBundle(0, [100])).toEqual({ kind: 'unavailable' });
    expect(compareBundle(250, [])).toEqual({ kind: 'unavailable' });
  });
});

describe('courseSaving', () => {
  const course = (patch: Partial<CourseSavingShape> = {}): CourseSavingShape => ({
    offer: offer(500),
    blocks: [
      { offer: offer(350), lessons: [lesson(null, true), lesson(200), lesson(200)] },
      { offer: offer(250), lessons: [lesson(200)] },
    ],
    ...patch,
  });

  it('compara contra comprar clase por clase, y la clase de muestra no cuenta como gasto', () => {
    expect(courseSaving(course())).toEqual({
      basis: 'lessons',
      separateMxn: 600,
      savedMxn: 100,
      percent: 16,
      parts: 3,
    });
  });

  it('si una clase no se vende suelta compara contra las unidades que traen clases', () => {
    const subject = course({
      blocks: [
        { offer: offer(350), lessons: [lesson(200), lesson(null)] },
        { offer: offer(250), lessons: [lesson(200)] },
        { offer: null, lessons: [] },
      ],
    });
    expect(courseSaving(subject)).toEqual({
      basis: 'units',
      separateMxn: 600,
      savedMxn: 100,
      percent: 16,
      parts: 2,
    });
  });

  it('sin precio de curso completo no hay nada que comparar', () => {
    expect(courseSaving(course({ offer: null }))).toBeNull();
  });

  it('si ni las clases ni las unidades se venden todas sueltas no promete ahorro', () => {
    const subject = course({
      blocks: [
        { offer: null, lessons: [lesson(200), lesson(null)] },
        { offer: offer(250), lessons: [lesson(200)] },
      ],
    });
    expect(courseSaving(subject)).toBeNull();
  });

  it('si el curso completo no sale más barato no dice nada', () => {
    expect(courseSaving(course({ offer: offer(900) }))).toBeNull();
  });

  it('con todas las clases a la venta y más baratas que el curso no promete ahorro frente a las unidades', () => {
    // Clase por clase cuesta 300 y el curso 500. Las unidades suman 600, pero comprar clase por clase sale más barato
    const subject = course({
      blocks: [
        { offer: offer(350), lessons: [lesson(null, true), lesson(100), lesson(100)] },
        { offer: offer(250), lessons: [lesson(100)] },
      ],
    });
    expect(courseSaving(subject)).toBeNull();
  });

  it('con todas las unidades a la venta y más baratas que el curso no promete ahorro frente a las clases', () => {
    // Las unidades suman 450 y el curso cuesta 500. Comprar por unidades le sale mejor al alumno
    const subject = course({
      blocks: [
        { offer: offer(250), lessons: [lesson(null, true), lesson(200), lesson(200)] },
        { offer: offer(200), lessons: [lesson(200)] },
      ],
    });
    expect(courseSaving(subject)).toBeNull();
  });

  it('si las unidades cuestan lo mismo que el curso, el ahorro frente a las clases sigue en pie', () => {
    // Las unidades suman 500, lo mismo que el curso. Clase por clase cuesta 600, así que el curso sí ahorra 100
    const subject = course({
      blocks: [
        { offer: offer(250), lessons: [lesson(null, true), lesson(200), lesson(200)] },
        { offer: offer(250), lessons: [lesson(200)] },
      ],
    });
    expect(courseSaving(subject)).toEqual({
      basis: 'lessons',
      separateMxn: 600,
      savedMxn: 100,
      percent: 16,
      parts: 3,
    });
  });

  it('un curso de una sola unidad que cuesta lo mismo que el curso dice el ahorro frente a sus clases', () => {
    const subject = course({
      offer: offer(300),
      blocks: [{ offer: offer(300), lessons: [lesson(120), lesson(120), lesson(120)] }],
    });
    expect(courseSaving(subject)).toMatchObject({ basis: 'lessons', savedMxn: 60, parts: 3 });
  });

  it('si las unidades cuestan lo mismo que el curso y las clases no se venden todas, no hay ahorro que decir', () => {
    const subject = course({
      blocks: [
        { offer: offer(250), lessons: [lesson(200), lesson(null)] },
        { offer: offer(250), lessons: [lesson(200)] },
      ],
    });
    expect(courseSaving(subject)).toBeNull();
  });

  it('un curso que solo trae clases de muestra no compara contra clases', () => {
    const subject = course({
      offer: offer(100),
      blocks: [{ offer: offer(150), lessons: [lesson(null, true)] }],
    });
    expect(courseSaving(subject)).toMatchObject({ basis: 'units', savedMxn: 50 });
  });
});
