// Datos de prueba del catálogo de cursos. Parte del catálogo de la tienda y le suma una segunda materia. Los precios
// son valores de prueba que no son de ningún producto real
import type { StoreCatalog, StoreSubject } from '@/data/catalog/storeCatalog';
import { CATALOG } from '@/features/store/testFixtures';

export const OTHER = {
  subject: '11111111-1111-4111-8111-1111111111aa',
  block: '22222222-2222-4222-8222-2222222222aa',
  lesson: '33333333-3333-4333-8333-3333333333aa',
  subjectProduct: '44444444-4444-4444-8444-4444444444a1',
  blockProduct: '44444444-4444-4444-8444-4444444444a2',
} as const;
export const OTHER_PRICES = { subject: 5004, block: 1005 } as const;

const otherSubject: StoreSubject = {
  id: OTHER.subject,
  slug: 'otra-materia',
  title: 'Anatomía de prueba',
  description: 'Otra materia de prueba',
  position: 1,
  offer: { productId: OTHER.subjectProduct, priceMxn: OTHER_PRICES.subject, accessMonths: 12 },
  blocks: [
    {
      id: OTHER.block,
      subjectId: OTHER.subject,
      slug: 'alfa',
      title: 'Alfa del corazón',
      description: 'Un curso sobre el corazón',
      position: 0,
      offer: { productId: OTHER.blockProduct, priceMxn: OTHER_PRICES.block, accessMonths: 12 },
      lessons: [
        {
          id: OTHER.lesson,
          blockId: OTHER.block,
          title: 'Clase alfa',
          description: '',
          durationSeconds: 300,
          position: 0,
          isFreeSample: false,
          offer: null,
        },
      ],
    },
  ],
};

/** Dos materias y tres cursos. El de Bloque dos no se vende */
export const TWO_SUBJECTS: StoreCatalog = { subjects: [...CATALOG.subjects, otherSubject] };
