// El mundo inventado de las pruebas de pregrado. Materias, bloques, clases, productos con su precio, un
// cuestionario y los archivos de una clase. Todo es de prueba y dice que lo es: ninguna persona, curso ni monto
// es real. Los montos viven aquí, en los datos del servidor simulado, igual que en producción viven en
// product_prices. Ninguna cifra de estos datos se escribe en el código de la app, y las pruebas las leen de
// aquí para comparar con lo que pinta la pantalla

/** Un identificador con forma de uuid v4, estable entre corridas para que los mensajes de falla sean legibles */
export function uuid(group: number, n: number): string {
  return `${group.toString(16).padStart(8, '0')}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

export const GROUP = {
  subject: 1,
  block: 2,
  lesson: 3,
  product: 4,
  price: 5,
  quiz: 6,
  question: 7,
  option: 8,
  asset: 9,
  order: 10,
  grant: 11,
  refund: 12,
  alert: 13,
  attempt: 14,
} as const;

export type CatalogStatus = 'draft' | 'published' | 'hidden';

export interface WorldMaterial {
  id: string;
  kind: 'pdf' | 'image';
  part: number;
  title: string;
}

export interface WorldSubject {
  id: string;
  slug: string;
  title: string;
  description: string;
  position: number;
  status: CatalogStatus;
  instructorId: string | null;
}

export interface WorldBlock {
  id: string;
  subjectId: string;
  slug: string;
  title: string;
  description: string;
  position: number;
  status: CatalogStatus;
}

export interface WorldLesson {
  id: string;
  blockId: string;
  title: string;
  description: string;
  durationSeconds: number | null;
  position: number;
  isFreeSample: boolean;
  status: CatalogStatus;
  materials: WorldMaterial[];
}

export type ProductKind = 'lesson' | 'block' | 'subject' | 'plan';

export interface WorldProduct {
  id: string;
  kind: ProductKind;
  /** El id de la clase, el bloque o la materia. null en un plan */
  targetId: string | null;
  plan: string | null;
  accessMonths: number | null;
  visible: boolean;
  createdAt: string;
}

export interface WorldPrice {
  id: string;
  productId: string;
  amountMxn: number;
  billing: 'one_time' | 'month' | 'year';
  validFrom: string;
}

export type QuestionKind = 'single' | 'multiple' | 'true_false' | 'fill_blank';

export interface WorldQuestion {
  id: string;
  kind: QuestionKind;
  prompt: string;
  options: { id: string; text: string }[];
  /** Ids de opción correctos, o las respuestas aceptadas en completar. Solo el servidor los conoce */
  correct: string[];
  explanation: string;
}

export interface WorldQuiz {
  id: string;
  lessonId: string;
  title: string;
  timeLimitSeconds: number | null;
  status: CatalogStatus;
  questions: WorldQuestion[];
}

export interface CourseWorld {
  subjects: WorldSubject[];
  blocks: WorldBlock[];
  lessons: WorldLesson[];
  products: WorldProduct[];
  prices: WorldPrice[];
  quizzes: WorldQuiz[];
}

/** Montos inventados. No son de ningún curso real y no aparecen en el código de la app */
export const WORLD_PRICES = {
  subject: 8765,
  block: 4321,
  lesson: 987.65,
} as const;

const LONG_AGO = '2026-01-01T12:00:00.000Z';

/**
 * El catálogo de prueba. La materia Uno tiene dos bloques, y el primero una clase de muestra, una clase con
 * cuestionario y archivos, y su precio. La materia Dos no tiene oferta, para ver el aviso de que no se vende.
 * Un bloque borrador y una materia escondida comprueban que la vitrina solo muestra lo publicado
 */
export function buildWorld(): CourseWorld {
  const subjectOne = uuid(GROUP.subject, 1);
  const subjectTwo = uuid(GROUP.subject, 2);
  const subjectHidden = uuid(GROUP.subject, 3);
  const blockA = uuid(GROUP.block, 1);
  const blockB = uuid(GROUP.block, 2);
  const blockC = uuid(GROUP.block, 3);
  const blockDraft = uuid(GROUP.block, 4);
  const lessonSample = uuid(GROUP.lesson, 1);
  const lessonMain = uuid(GROUP.lesson, 2);
  const lessonB = uuid(GROUP.lesson, 3);
  const lessonC = uuid(GROUP.lesson, 4);

  const quizQuestions: WorldQuestion[] = [
    {
      id: uuid(GROUP.question, 1),
      kind: 'single',
      prompt: 'Pregunta de prueba de una sola respuesta',
      options: [
        { id: 'a', text: 'Opción de prueba uno' },
        { id: 'b', text: 'Opción de prueba dos' },
        { id: 'c', text: 'Opción de prueba tres' },
      ],
      correct: ['b'],
      explanation: 'Explicación de prueba de la pregunta de una sola respuesta.',
    },
    {
      id: uuid(GROUP.question, 2),
      kind: 'multiple',
      prompt: 'Pregunta de prueba de varias respuestas',
      options: [
        { id: 'a', text: 'Casilla de prueba uno' },
        { id: 'b', text: 'Casilla de prueba dos' },
        { id: 'c', text: 'Casilla de prueba tres' },
      ],
      correct: ['a', 'c'],
      explanation: 'Explicación de prueba de la pregunta de varias respuestas.',
    },
    {
      id: uuid(GROUP.question, 3),
      kind: 'true_false',
      prompt: 'Pregunta de prueba de verdadero o falso',
      options: [
        { id: 'true', text: 'Verdadero' },
        { id: 'false', text: 'Falso' },
      ],
      correct: ['true'],
      explanation: 'Explicación de prueba del verdadero o falso.',
    },
    {
      id: uuid(GROUP.question, 4),
      kind: 'fill_blank',
      prompt: 'Pregunta de prueba para completar',
      options: [],
      correct: ['respuesta de prueba'],
      explanation: 'Explicación de prueba de completar.',
    },
  ];

  const products: WorldProduct[] = [
    {
      id: uuid(GROUP.product, 1),
      kind: 'subject',
      targetId: subjectOne,
      plan: null,
      accessMonths: 12,
      visible: true,
      createdAt: LONG_AGO,
    },
    {
      id: uuid(GROUP.product, 2),
      kind: 'block',
      targetId: blockA,
      plan: null,
      accessMonths: 12,
      visible: true,
      createdAt: LONG_AGO,
    },
    {
      id: uuid(GROUP.product, 3),
      kind: 'lesson',
      targetId: lessonMain,
      plan: null,
      accessMonths: 6,
      visible: true,
      createdAt: LONG_AGO,
    },
    // Un producto sin precio ni visibilidad, que el admin puede fijar en su pantalla
    {
      id: uuid(GROUP.product, 4),
      kind: 'block',
      targetId: blockB,
      plan: null,
      accessMonths: 12,
      visible: false,
      createdAt: LONG_AGO,
    },
  ];

  return {
    subjects: [
      {
        id: subjectOne,
        slug: 'materia-uno',
        title: 'Materia de prueba Uno',
        description: 'Descripción de la materia de prueba Uno. Contenido inventado.',
        position: 0,
        status: 'published',
        instructorId: null,
      },
      {
        id: subjectTwo,
        slug: 'materia-dos',
        title: 'Materia de prueba Dos',
        description: 'Descripción de la materia de prueba Dos. Contenido inventado.',
        position: 1,
        status: 'published',
        instructorId: null,
      },
      {
        id: subjectHidden,
        slug: 'materia-escondida',
        title: 'Materia escondida de prueba',
        description: 'Esta materia no se publica.',
        position: 2,
        status: 'hidden',
        instructorId: null,
      },
    ],
    blocks: [
      {
        id: blockA,
        subjectId: subjectOne,
        slug: 'bloque-a',
        title: 'Bloque de prueba A',
        description: 'Descripción del bloque de prueba A.',
        position: 0,
        status: 'published',
      },
      {
        id: blockB,
        subjectId: subjectOne,
        slug: 'bloque-b',
        title: 'Bloque de prueba B',
        description: 'Descripción del bloque de prueba B.',
        position: 1,
        status: 'published',
      },
      {
        id: blockC,
        subjectId: subjectTwo,
        slug: 'bloque-c',
        title: 'Bloque de prueba C',
        description: 'Descripción del bloque de prueba C.',
        position: 0,
        status: 'published',
      },
      {
        id: blockDraft,
        subjectId: subjectOne,
        slug: 'bloque-borrador',
        title: 'Bloque borrador de prueba',
        description: 'Este bloque no se publica.',
        position: 2,
        status: 'draft',
      },
    ],
    lessons: [
      {
        id: lessonSample,
        blockId: blockA,
        title: 'Clase de muestra de prueba',
        description: 'Una clase abierta para todos.',
        durationSeconds: 600,
        position: 0,
        isFreeSample: true,
        status: 'published',
        materials: [],
      },
      {
        id: lessonMain,
        blockId: blockA,
        title: 'Clase principal de prueba',
        description: 'Una clase con cuestionario y un archivo.',
        durationSeconds: 1200,
        position: 1,
        isFreeSample: false,
        status: 'published',
        materials: [{ id: uuid(GROUP.asset, 1), kind: 'pdf', part: 1, title: 'Apuntes de prueba' }],
      },
      {
        id: lessonB,
        blockId: blockB,
        title: 'Clase del bloque B de prueba',
        description: 'Otra clase de prueba.',
        durationSeconds: 900,
        position: 0,
        isFreeSample: false,
        status: 'published',
        materials: [],
      },
      {
        id: lessonC,
        blockId: blockC,
        title: 'Clase del bloque C de prueba',
        description: 'Una clase de la materia que no se vende.',
        durationSeconds: 800,
        position: 0,
        isFreeSample: false,
        status: 'published',
        materials: [],
      },
    ],
    products,
    prices: [
      {
        id: uuid(GROUP.price, 1),
        productId: uuid(GROUP.product, 1),
        amountMxn: WORLD_PRICES.subject,
        billing: 'one_time',
        validFrom: LONG_AGO,
      },
      {
        id: uuid(GROUP.price, 2),
        productId: uuid(GROUP.product, 2),
        amountMxn: WORLD_PRICES.block,
        billing: 'one_time',
        validFrom: LONG_AGO,
      },
      {
        id: uuid(GROUP.price, 3),
        productId: uuid(GROUP.product, 3),
        amountMxn: WORLD_PRICES.lesson,
        billing: 'one_time',
        validFrom: LONG_AGO,
      },
    ],
    quizzes: [
      {
        id: uuid(GROUP.quiz, 1),
        lessonId: lessonMain,
        title: 'Cuestionario de prueba',
        timeLimitSeconds: null,
        status: 'published',
        questions: quizQuestions,
      },
    ],
  };
}

/** Los identificadores con nombre, para que las pruebas no repitan los números */
export const IDS = {
  subjectOne: uuid(GROUP.subject, 1),
  subjectTwo: uuid(GROUP.subject, 2),
  blockA: uuid(GROUP.block, 1),
  blockB: uuid(GROUP.block, 2),
  blockC: uuid(GROUP.block, 3),
  lessonSample: uuid(GROUP.lesson, 1),
  lessonMain: uuid(GROUP.lesson, 2),
  lessonB: uuid(GROUP.lesson, 3),
  lessonC: uuid(GROUP.lesson, 4),
  productSubjectOne: uuid(GROUP.product, 1),
  productBlockA: uuid(GROUP.product, 2),
  productLessonMain: uuid(GROUP.product, 3),
  productBlockB: uuid(GROUP.product, 4),
  quiz: uuid(GROUP.quiz, 1),
  material: uuid(GROUP.asset, 1),
} as const;

/**
 * Una materia publicada con nombre de verdad, para que las capturas enseñen su icono y su color. Es un dato de ejemplo y lo
 * dice. Va aparte de buildWorld porque hay pruebas que cuentan las materias
 */
export function addExampleSubject(world: CourseWorld): void {
  const subjectId = uuid(GROUP.subject, 90);
  const blockId = uuid(GROUP.block, 90);
  world.subjects.push({
    id: subjectId,
    slug: 'biologia-celular-y-molecular',
    title: 'Biología celular y molecular',
    description: 'Datos de ejemplo. Materia inventada para revisar las pantallas.',
    position: 90,
    status: 'published',
    instructorId: null,
  });
  world.blocks.push({
    id: blockId,
    subjectId,
    slug: 'unidad-de-ejemplo',
    title: 'Unidad de ejemplo',
    description: 'Datos de ejemplo.',
    position: 0,
    status: 'published',
  });
  world.lessons.push({
    id: uuid(GROUP.lesson, 90),
    blockId,
    title: 'Clase de ejemplo',
    description: 'Datos de ejemplo.',
    durationSeconds: 900,
    position: 0,
    isFreeSample: false,
    status: 'published',
    materials: [],
  });
}
