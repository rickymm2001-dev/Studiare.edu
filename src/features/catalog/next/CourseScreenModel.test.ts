// El modelo de la ficha nueva de un curso. Índice de productos, traslapes, estado de cada renglón y resumen del carrito
import { describe, expect, it } from 'vitest';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreBlock, StoreLesson, StoreSubject } from '@/data/catalog/storeCatalog';
import {
  courseState,
  indexProducts,
  lessonState,
  parseCourseTab,
  productsCoveredBy,
  sharedAccessMonths,
  summarizeCart,
  unitState,
  type RowContext,
} from './CourseScreenModel';
import { BIO, CHEM, COURSES, KIT_PRICES, UNKNOWN_PRODUCT } from './CourseScreenTestKit';

const NOW = new Date('2027-01-15T12:00:00Z');
const bio = COURSES.subjects[0] as StoreSubject;
const chem = COURSES.subjects[1] as StoreSubject;
const [unitA, unitB, unitC] = bio.blocks as [StoreBlock, StoreBlock, StoreBlock];
const [lesson1, lesson2, , lesson4] = unitA.lessons as [
  StoreLesson,
  StoreLesson,
  StoreLesson,
  StoreLesson,
];
const index = indexProducts(COURSES);

const context = (patch: Partial<RowContext> = {}): RowContext => ({
  access: [],
  now: NOW,
  cart: [],
  ...patch,
});
const grant = (patch: Partial<AccessEntry>): AccessEntry => ({
  scope: 'subject',
  subjectId: BIO.subject,
  blockId: null,
  lessonId: null,
  title: null,
  subjectTitle: null,
  startsAt: '2027-01-01T00:00:00Z',
  endsAt: '2027-12-01T00:00:00Z',
  source: 'purchase',
  ...patch,
});

describe('indexProducts', () => {
  it('trae el curso, las unidades y las clases que se venden, con su tipo y su curso', () => {
    expect(index.size).toBe(8);
    expect(index.get(BIO.courseProduct)).toMatchObject({
      kind: 'course',
      title: 'Biología de prueba',
    });
    expect(index.get(BIO.unitAProduct)).toMatchObject({ kind: 'unit', title: 'La célula' });
    expect(index.get(BIO.lesson2Product)).toMatchObject({
      kind: 'lesson',
      title: 'Clase dos',
      priceMxn: KIT_PRICES.lesson,
    });
    expect(index.get(BIO.lesson2Product)?.subject.id).toBe(BIO.subject);
  });

  it('guarda los ids en minúsculas, como el carrito', () => {
    const upper = indexProducts({
      subjects: [
        {
          ...chem,
          offer: { productId: CHEM.courseProduct.toUpperCase(), priceMxn: 9, accessMonths: 12 },
        },
      ],
    });
    expect(upper.has(CHEM.courseProduct)).toBe(true);
  });
});

describe('sharedAccessMonths', () => {
  it('da el plazo de los productos solo cuando todos dan el mismo y todos se conocen', () => {
    expect(sharedAccessMonths([index.get(BIO.courseProduct), index.get(CHEM.courseProduct)])).toBe(
      12,
    );
    expect(sharedAccessMonths([{ accessMonths: 12 }, { accessMonths: 6 }])).toBeNull();
    expect(sharedAccessMonths([{ accessMonths: 12 }, undefined])).toBeNull();
    expect(sharedAccessMonths([undefined])).toBeNull();
    expect(sharedAccessMonths([])).toBeNull();
  });
});

describe('productsCoveredBy', () => {
  it('el curso incluye sus unidades y sus clases, y no las de otro curso', () => {
    const product = index.get(BIO.courseProduct);
    expect(product && productsCoveredBy(product).sort()).toEqual(
      [
        BIO.unitAProduct,
        BIO.unitBProduct,
        BIO.lesson2Product,
        BIO.lesson3Product,
        BIO.lesson5Product,
      ].sort(),
    );
  });

  it('la unidad incluye sus clases y una clase no incluye nada', () => {
    const unit = index.get(BIO.unitAProduct);
    expect(unit && productsCoveredBy(unit)).toEqual([BIO.lesson2Product, BIO.lesson3Product]);
    const lesson = index.get(BIO.lesson2Product);
    expect(lesson && productsCoveredBy(lesson)).toEqual([]);
  });
});

describe('estado de cada renglón', () => {
  it('lo que se vende ofrece agregarse', () => {
    expect(courseState(bio, context())).toEqual({ kind: 'add', productId: BIO.courseProduct });
    expect(unitState(bio, unitA, context())).toEqual({ kind: 'add', productId: BIO.unitAProduct });
    expect(lessonState(bio, unitA, lesson2, context())).toEqual({
      kind: 'add',
      productId: BIO.lesson2Product,
    });
  });

  it('lo que está en el carrito lo dice', () => {
    // Lleva su producto, para poder quitarlo desde el mismo renglón
    expect(courseState(bio, context({ cart: [BIO.courseProduct] }))).toEqual({
      kind: 'inCart',
      productId: BIO.courseProduct,
    });
    expect(unitState(bio, unitA, context({ cart: [BIO.unitAProduct] }))).toEqual({
      kind: 'inCart',
      productId: BIO.unitAProduct,
    });
    expect(lessonState(bio, unitA, lesson2, context({ cart: [BIO.lesson2Product] }))).toEqual({
      kind: 'inCart',
      productId: BIO.lesson2Product,
    });
  });

  it('con el curso en el carrito, sus unidades y clases quedan incluidas', () => {
    const cart = context({ cart: [BIO.courseProduct] });
    expect(unitState(bio, unitA, cart)).toEqual({ kind: 'covered', by: 'course' });
    expect(lessonState(bio, unitA, lesson2, cart)).toEqual({ kind: 'covered', by: 'course' });
  });

  it('con la unidad en el carrito, sus clases quedan incluidas y las de otra unidad no', () => {
    const cart = context({ cart: [BIO.unitAProduct] });
    expect(lessonState(bio, unitA, lesson2, cart)).toEqual({ kind: 'covered', by: 'unit' });
    expect(lessonState(bio, unitB, unitB.lessons[0] as StoreLesson, cart)).toEqual({
      kind: 'add',
      productId: BIO.lesson5Product,
    });
  });

  it('lo que el alumno ya tiene gana a todo lo demás', () => {
    const whole = context({ access: [grant({})], cart: [BIO.courseProduct] });
    expect(courseState(bio, whole)).toEqual({ kind: 'owned' });
    expect(unitState(bio, unitA, whole)).toEqual({ kind: 'owned' });
    expect(lessonState(bio, unitA, lesson2, whole)).toEqual({ kind: 'owned' });
    const oneUnit = context({ access: [grant({ scope: 'block', blockId: BIO.unitA })] });
    expect(courseState(bio, oneUnit)).toEqual({ kind: 'add', productId: BIO.courseProduct });
    expect(unitState(bio, unitA, oneUnit)).toEqual({ kind: 'owned' });
    expect(unitState(bio, unitB, oneUnit)).toEqual({ kind: 'add', productId: BIO.unitBProduct });
    const oneLesson = context({ access: [grant({ scope: 'lesson', lessonId: BIO.lesson2 })] });
    expect(lessonState(bio, unitA, lesson2, oneLesson)).toEqual({ kind: 'owned' });
    expect(unitState(bio, unitA, oneLesson)).toEqual({ kind: 'add', productId: BIO.unitAProduct });
  });

  it('un acceso vencido no cuenta', () => {
    const expired = context({ access: [grant({ endsAt: '2027-01-10T00:00:00Z' })] });
    expect(courseState(bio, expired)).toEqual({ kind: 'add', productId: BIO.courseProduct });
  });

  it('la clase de muestra se ve gratis', () => {
    expect(lessonState(bio, unitA, lesson1, context())).toEqual({ kind: 'sample' });
  });

  it('lo que no se vende suelto dice con qué sí, o que no está disponible', () => {
    expect(lessonState(bio, unitA, lesson4, context())).toEqual({
      kind: 'onlyWith',
      parent: 'unit',
    });
    expect(unitState(bio, unitC, context())).toEqual({ kind: 'onlyWith', parent: 'course' });
    const noCourse = { ...bio, offer: null };
    expect(courseState(noCourse, context())).toEqual({ kind: 'none' });
    expect(unitState(noCourse, unitC, context())).toEqual({ kind: 'unavailable' });
    expect(lessonState(noCourse, { ...unitA, offer: null }, lesson4, context())).toEqual({
      kind: 'unavailable',
    });
    // Una unidad sin precio con clases sueltas no necesita aviso
    expect(unitState(noCourse, { ...unitA, offer: null }, context())).toEqual({ kind: 'none' });
    expect(lessonState({ ...bio }, { ...unitA, offer: null }, lesson4, context())).toEqual({
      kind: 'onlyWith',
      parent: 'course',
    });
  });
});

describe('summarizeCart', () => {
  it('agrupa por curso y tipo, en el orden en que entró cada grupo, y suma', () => {
    const summary = summarizeCart(
      [BIO.lesson2Product, CHEM.courseProduct, BIO.lesson3Product, BIO.unitBProduct],
      index,
    );
    expect(summary.rows).toEqual([
      {
        key: `${BIO.subject}:lesson`,
        courseTitle: 'Biología de prueba',
        // Con dos clases el renglón nombra el curso
        itemTitle: null,
        kind: 'lesson',
        quantity: 2,
        amountMxn: KIT_PRICES.lesson * 2,
      },
      {
        key: `${CHEM.subject}:course`,
        courseTitle: 'Química de prueba',
        itemTitle: 'Química de prueba',
        kind: 'course',
        quantity: 1,
        amountMxn: KIT_PRICES.chemCourse,
      },
      {
        key: `${BIO.subject}:unit`,
        courseTitle: 'Biología de prueba',
        // Una sola unidad se nombra a sí misma
        itemTitle: 'El núcleo',
        kind: 'unit',
        quantity: 1,
        amountMxn: KIT_PRICES.unitB,
      },
    ]);
    expect(summary.totalMxn).toBe(KIT_PRICES.lesson * 2 + KIT_PRICES.chemCourse + KIT_PRICES.unitB);
  });

  it('lo que el catálogo no trae va al final sin importe y no entra en el total', () => {
    const summary = summarizeCart([UNKNOWN_PRODUCT, BIO.lesson2Product], index);
    expect(summary.rows.map((row) => row.key)).toEqual([`${BIO.subject}:lesson`, 'unknown']);
    expect(summary.rows[1]).toMatchObject({ courseTitle: null, quantity: 1, amountMxn: null });
    expect(summary.totalMxn).toBe(KIT_PRICES.lesson);
  });

  it('un carrito vacío no tiene renglones y suma cero', () => {
    expect(summarizeCart([], index)).toEqual({ rows: [], totalMxn: 0 });
  });

  it('suma precios con centavos sin fracciones raras', () => {
    const cents = indexProducts({
      subjects: [
        {
          ...chem,
          offer: { productId: CHEM.courseProduct, priceMxn: 0.1, accessMonths: 12 },
          blocks: [
            {
              ...(chem.blocks[0] as StoreBlock),
              offer: { productId: CHEM.lessonProduct, priceMxn: 0.2, accessMonths: 12 },
              lessons: [],
            },
          ],
        },
      ],
    });
    expect(summarizeCart([CHEM.courseProduct, CHEM.lessonProduct], cents).totalMxn).toBe(0.3);
  });
});

describe('pestañas', () => {
  it('una pestaña desconocida o apagada abre Temario', () => {
    expect(parseCourseTab('instructor', ['syllabus', 'instructor'])).toBe('instructor');
    expect(parseCourseTab('instructor', ['syllabus'])).toBe('syllabus');
    expect(parseCourseTab('content', ['syllabus', 'reviews'])).toBe('syllabus');
    expect(parseCourseTab(null, ['syllabus'])).toBe('syllabus');
  });
});
