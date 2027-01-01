// Datos de prueba de las pantallas de la tienda. Los precios son valores claramente de prueba y no son de
// ningún producto real
import type { AccessEntry, MyCourses } from '@/data/catalog/myCourses';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';

export const IDS = {
  subject: '11111111-1111-4111-8111-111111111111',
  block1: '22222222-2222-4222-8222-222222222221',
  block2: '22222222-2222-4222-8222-222222222222',
  lesson1: '33333333-3333-4333-8333-333333333331',
  lesson2: '33333333-3333-4333-8333-333333333332',
  lesson3: '33333333-3333-4333-8333-333333333333',
  subjectProduct: '44444444-4444-4444-8444-444444444441',
  blockProduct: '44444444-4444-4444-8444-444444444442',
  lessonProduct: '44444444-4444-4444-8444-444444444443',
  order: '55555555-5555-4555-8555-555555555555',
} as const;

export const TEST_PRICES = { subject: 7001, block: 3002, lesson: 1003 } as const;

export const CATALOG: StoreCatalog = {
  subjects: [
    {
      id: IDS.subject,
      slug: 'materia-de-prueba',
      title: 'Materia de prueba',
      description: 'Descripción de la materia de prueba',
      position: 0,
      offer: { productId: IDS.subjectProduct, priceMxn: TEST_PRICES.subject, accessMonths: 12 },
      blocks: [
        {
          id: IDS.block1,
          subjectId: IDS.subject,
          slug: 'bloque-uno',
          title: 'Bloque uno',
          description: 'Primer bloque',
          position: 0,
          offer: { productId: IDS.blockProduct, priceMxn: TEST_PRICES.block, accessMonths: 12 },
          lessons: [
            {
              id: IDS.lesson1,
              blockId: IDS.block1,
              title: 'Clase uno',
              description: 'Primera clase',
              durationSeconds: 600,
              position: 0,
              isFreeSample: true,
              offer: null,
            },
            {
              id: IDS.lesson2,
              blockId: IDS.block1,
              title: 'Clase dos',
              description: 'Segunda clase',
              durationSeconds: 1800,
              position: 1,
              isFreeSample: false,
              offer: {
                productId: IDS.lessonProduct,
                priceMxn: TEST_PRICES.lesson,
                accessMonths: 12,
              },
            },
            {
              id: IDS.lesson3,
              blockId: IDS.block1,
              title: 'Clase tres',
              description: '',
              durationSeconds: null,
              position: 2,
              isFreeSample: false,
              offer: null,
            },
          ],
        },
        {
          id: IDS.block2,
          subjectId: IDS.subject,
          slug: 'bloque-dos',
          title: 'Bloque dos',
          description: 'Segundo bloque',
          position: 1,
          offer: null,
          lessons: [],
        },
      ],
    },
  ],
};

export const NOW = new Date('2027-01-15T12:00:00Z');

export const accessEntry = (patch: Partial<AccessEntry> = {}): AccessEntry => ({
  scope: 'subject',
  subjectId: IDS.subject,
  blockId: null,
  lessonId: null,
  title: 'Materia de prueba',
  subjectTitle: 'Materia de prueba',
  startsAt: '2027-01-01T00:00:00Z',
  endsAt: '2027-12-09T12:00:00Z',
  source: 'purchase',
  ...patch,
});

export const myCourses = (endsAt = '2027-12-09T12:00:00Z'): MyCourses => ({
  subjects: [
    {
      id: IDS.subject,
      slug: 'materia-de-prueba',
      title: 'Materia de prueba',
      position: 0,
      blocks: [
        {
          id: IDS.block1,
          slug: 'bloque-uno',
          title: 'Bloque uno',
          position: 0,
          lessons: [
            {
              id: IDS.lesson1,
              title: 'Clase uno',
              description: 'Primera clase',
              position: 0,
              durationSeconds: 600,
              endsAt,
              watchedSeconds: 300,
              watchedPercent: 50,
            },
            {
              id: IDS.lesson2,
              title: 'Clase dos',
              description: 'Segunda clase',
              position: 1,
              durationSeconds: 1800,
              endsAt,
              watchedSeconds: 0,
              watchedPercent: null,
            },
          ],
        },
      ],
    },
  ],
});
