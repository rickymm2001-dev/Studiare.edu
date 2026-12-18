// Las notas del seguimiento de la caja Tu carrito (láminas 5, 6 y 8 del 16 de diciembre de 2026)
import { describe, expect, it } from 'vitest';
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import { indexProducts } from '@/features/catalog/next/CourseScreenModel';
import { cartSupportNote, cartSubjects, savedLessons } from './cartNote';

const offer = (productId: string, priceMxn: number) => ({ productId, priceMxn, accessMonths: 12 });
const lesson = (id: string, blockId: string, position: number) => ({
  id,
  blockId,
  title: `Clase ${id}`,
  description: '',
  durationSeconds: null,
  position,
  isFreeSample: false,
  offer: offer(`p-${id}`, 100),
});

// Seis clases de 100 y el curso en 450. Comprar las seis sueltas costaría 600, así que se ahorran 150, una clase y media
const subject: StoreSubject = {
  id: 'S1',
  slug: 'materia',
  title: 'Materia de prueba',
  description: '',
  position: 1,
  offer: offer('p-curso', 450),
  blocks: [
    {
      id: 'B1',
      subjectId: 'S1',
      slug: 'b1',
      title: 'Bloque 1',
      description: '',
      position: 1,
      offer: offer('p-b1', 250),
      lessons: [lesson('L1', 'B1', 1), lesson('L2', 'B1', 2), lesson('L3', 'B1', 3)],
    },
    {
      id: 'B2',
      subjectId: 'S1',
      slug: 'b2',
      title: 'Bloque 2',
      description: '',
      position: 2,
      offer: offer('p-b2', 250),
      lessons: [lesson('L4', 'B2', 1), lesson('L5', 'B2', 2), lesson('L6', 'B2', 3)],
    },
  ],
};
const index = indexProducts({ subjects: [subject] });

describe('nota del seguimiento en el carrito', () => {
  it('con menos de la mitad dice cuántas clases faltan para la sesión en vivo', () => {
    expect(cartSupportNote(subject, ['p-l1'], index, [], 50)).toEqual({
      subjectId: 'S1',
      subjectTitle: 'Materia de prueba',
      tier: 'whatsapp',
      message: { kind: 'whatsapp', missingLessons: 2 },
    });
  });

  it('con la mitad o más dice cuántas clases ahorra con el curso completo', () => {
    expect(cartSupportNote(subject, ['p-b1'], index, [], 50)?.message).toEqual({
      kind: 'group',
      savedLessons: 1,
    });
  });

  it('con el curso completo, o con lo que ya tiene más el carrito, da el 100 %', () => {
    expect(cartSupportNote(subject, ['p-curso'], index, [], 50)?.message).toEqual({ kind: 'full' });
    expect(
      cartSupportNote(subject, ['p-b2'], index, [{ scope: 'block', blockId: 'B1' }], 50)?.message,
    ).toEqual({ kind: 'full' });
  });

  it('un curso sin sesión en vivo solo lleva el WhatsApp y ningún mensaje que empuje a más', () => {
    // Con una clase, con la mitad y con el curso completo. Nunca sube de WhatsApp ni anuncia la sesión
    for (const ids of [['p-l1'], ['p-b1'], ['p-curso']]) {
      expect(cartSupportNote(subject, ids, index, [], 50, false)).toEqual({
        subjectId: 'S1',
        subjectTitle: 'Materia de prueba',
        tier: 'whatsapp',
        message: null,
      });
    }
    // Sin nada del curso en el carrito sigue sin decir nada
    expect(cartSupportNote(subject, [], index, [], 50, false)).toBeNull();
  });

  it('sin nada de la materia en el carrito no dice nada', () => {
    expect(cartSupportNote(subject, [], index, [], 50)).toBeNull();
    expect(cartSubjects(['p-l2', 'p-b2', 'otro'], index).map((item) => item.id)).toEqual(['S1']);
  });

  it('sin ahorro o sin precio por clase el ahorro es cero', () => {
    expect(savedLessons({ ...subject, offer: offer('p-curso', 600) })).toBe(0);
    expect(savedLessons({ ...subject, offer: null })).toBe(0);
  });
});
