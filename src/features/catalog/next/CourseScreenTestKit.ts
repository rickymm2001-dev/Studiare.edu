// Datos de prueba de la ficha nueva de un curso. Dos cursos (materias) con unidades y clases. Los precios son valores
// claramente de prueba, no son de ningún producto real
import type { StoreCatalog, StoreLesson } from '@/data/catalog/storeCatalog';

export const BIO = {
  subject: 'a1111111-1111-4111-8111-111111111111',
  unitA: 'a2222222-2222-4222-8222-22222222222a',
  unitB: 'a2222222-2222-4222-8222-22222222222b',
  unitC: 'a2222222-2222-4222-8222-22222222222c',
  lesson1: 'a3333333-3333-4333-8333-333333333331',
  lesson2: 'a3333333-3333-4333-8333-333333333332',
  lesson3: 'a3333333-3333-4333-8333-333333333333',
  lesson4: 'a3333333-3333-4333-8333-333333333334',
  lesson5: 'a3333333-3333-4333-8333-333333333335',
  courseProduct: 'a4444444-4444-4444-8444-444444444440',
  unitAProduct: 'a4444444-4444-4444-8444-44444444444a',
  unitBProduct: 'a4444444-4444-4444-8444-44444444444b',
  lesson2Product: 'a4444444-4444-4444-8444-444444444442',
  lesson3Product: 'a4444444-4444-4444-8444-444444444443',
  lesson5Product: 'a4444444-4444-4444-8444-444444444445',
} as const;

export const CHEM = {
  subject: 'b1111111-1111-4111-8111-111111111111',
  unit: 'b2222222-2222-4222-8222-222222222221',
  lesson: 'b3333333-3333-4333-8333-333333333331',
  courseProduct: 'b4444444-4444-4444-8444-444444444440',
  lessonProduct: 'b4444444-4444-4444-8444-444444444441',
} as const;

/** Un id con forma válida que el catálogo no trae */
export const UNKNOWN_PRODUCT = 'c4444444-4444-4444-8444-444444444449';

export const KIT_PRICES = {
  course: 2507,
  unitA: 707,
  unitB: 709,
  lesson: 103,
  chemCourse: 3511,
  chemLesson: 107,
} as const;

const lesson = (
  id: string,
  blockId: string,
  title: string,
  position: number,
  patch: Partial<StoreLesson> = {},
): StoreLesson => ({
  id,
  blockId,
  title,
  description: '',
  durationSeconds: 600,
  position,
  isFreeSample: false,
  offer: null,
  ...patch,
});

const offer = (productId: string, priceMxn: number) => ({ productId, priceMxn, accessMonths: 12 });

/**
 * Biología de prueba se vende completa, por unidad y por clase. La unidad A trae una clase de muestra, dos que se
 * venden sueltas y una que no. La unidad B trae una clase suelta. La unidad C no se vende y no tiene clases.
 * Química de prueba es otro curso, para ver productos de otro curso en el carrito
 */
export const COURSES: StoreCatalog = {
  subjects: [
    {
      id: BIO.subject,
      slug: 'biologia-de-prueba',
      title: 'Biología de prueba',
      description: 'Descripción del curso de prueba.',
      position: 0,
      offer: offer(BIO.courseProduct, KIT_PRICES.course),
      blocks: [
        {
          id: BIO.unitA,
          subjectId: BIO.subject,
          slug: 'unidad-a',
          title: 'La célula',
          description: '',
          position: 0,
          offer: offer(BIO.unitAProduct, KIT_PRICES.unitA),
          lessons: [
            lesson(BIO.lesson1, BIO.unitA, 'Clase uno', 0, { isFreeSample: true }),
            lesson(BIO.lesson2, BIO.unitA, 'Clase dos', 1, {
              offer: offer(BIO.lesson2Product, KIT_PRICES.lesson),
            }),
            lesson(BIO.lesson3, BIO.unitA, 'Clase tres', 2, {
              offer: offer(BIO.lesson3Product, KIT_PRICES.lesson),
            }),
            lesson(BIO.lesson4, BIO.unitA, 'Clase cuatro', 3),
          ],
        },
        {
          id: BIO.unitB,
          subjectId: BIO.subject,
          slug: 'unidad-b',
          title: 'El núcleo',
          description: '',
          position: 1,
          offer: offer(BIO.unitBProduct, KIT_PRICES.unitB),
          lessons: [
            lesson(BIO.lesson5, BIO.unitB, 'Clase cinco', 0, {
              offer: offer(BIO.lesson5Product, KIT_PRICES.lesson),
            }),
          ],
        },
        {
          id: BIO.unitC,
          subjectId: BIO.subject,
          slug: 'unidad-c',
          title: 'El tejido',
          description: '',
          position: 2,
          offer: null,
          lessons: [],
        },
      ],
    },
    {
      id: CHEM.subject,
      slug: 'quimica-de-prueba',
      title: 'Química de prueba',
      description: '',
      position: 1,
      offer: offer(CHEM.courseProduct, KIT_PRICES.chemCourse),
      blocks: [
        {
          id: CHEM.unit,
          subjectId: CHEM.subject,
          slug: 'unidad-uno',
          title: 'Enlaces',
          description: '',
          position: 0,
          offer: null,
          lessons: [
            lesson(CHEM.lesson, CHEM.unit, 'Clase de enlaces', 0, {
              offer: offer(CHEM.lessonProduct, KIT_PRICES.chemLesson),
            }),
          ],
        },
      ],
    },
  ],
};
