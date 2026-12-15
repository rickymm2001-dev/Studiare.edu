// Modelo de la pantalla Precios. Los montos son valores de prueba, ningún precio real vive en el código
import { describe, expect, it } from 'vitest';
import type { AdminProduct } from '@/data/admin/courses/courseAdminApi';
import {
  applyToLessons,
  buildSheet,
  courseStatuses,
  defaultMonths,
  emptyLessons,
  goesOnSale,
  initialEdits,
  needsReview,
  overallStatus,
  pricedLessons,
  reviewSheet,
  rowKey,
  rowWarnings,
  searchPrices,
  sumSuggestion,
} from './pricesModel';

const AT = '2027-03-10T12:00:00.000Z';
const SUBJECT = { id: 's1', title: 'Anatomía' };
const BLOCKS = [
  { id: 'b1', title: 'Miembro superior' },
  { id: 'b2', title: 'Tórax' },
];
const LESSONS = new Map([
  [
    'b1',
    [
      { id: 'l1', title: 'Hombro' },
      { id: 'l2', title: 'Codo' },
    ],
  ],
  ['b2', [{ id: 'l3', title: 'Corazón' }]],
]);

const product = (patch: Partial<AdminProduct>): AdminProduct => ({
  productId: 'p',
  kind: 'lesson',
  plan: null,
  targetId: 'l1',
  title: 'Hombro',
  contextTitle: 'Anatomía',
  accessMonths: 6,
  visible: true,
  createdAt: AT,
  prices: [],
  ...patch,
});

const priced = (amountMxn: number) => [
  {
    id: `pr-${String(amountMxn)}`,
    amountMxn,
    billing: 'one_time' as const,
    validFrom: AT,
    stripePriceId: null,
  },
];

describe('buildSheet', () => {
  it('ordena curso completo, cada unidad y sus clases, con el precio vigente de cada uno', () => {
    const sheet = buildSheet(SUBJECT, BLOCKS, LESSONS, [
      product({ productId: 'pl1', targetId: 'l1', prices: priced(1.5) }),
      product({
        productId: 'ps',
        kind: 'subject',
        targetId: 's1',
        title: 'Anatomía',
        contextTitle: null,
      }),
    ]);
    expect(sheet.rows.map((row) => row.key)).toEqual([
      'subject:s1',
      'block:b1',
      'lesson:l1',
      'lesson:l2',
      'block:b2',
      'lesson:l3',
    ]);
    expect(sheet.units).toBe(2);
    expect(sheet.lessons).toBe(3);
    expect(sheet.rows[2]?.currentMxn).toBe(1.5);
    expect(sheet.rows[0]?.product?.productId).toBe('ps');
    expect(sheet.rows[1]?.product).toBeNull();
    expect(sheet.rows[3]?.blockKey).toBe('block:b1');
  });
});

describe('sumas y cambios', () => {
  const sheet = buildSheet(SUBJECT, BLOCKS, LESSONS, [
    product({ productId: 'pl1', targetId: 'l1', prices: priced(1.5) }),
  ]);

  it('propone la suma solo cuando todas las clases tienen monto', () => {
    const unit = sheet.rows[1];
    const course = sheet.rows[0];
    if (!unit || !course) throw new Error('faltan renglones');
    const edits = initialEdits(sheet);
    expect(sumSuggestion(sheet, unit, edits)).toBeNull();
    const filled = { ...edits, 'lesson:l2': '2', 'lesson:l3': '3,25' };
    expect(sumSuggestion(sheet, unit, filled)).toBe(3.5);
    expect(sumSuggestion(sheet, course, filled)).toBe(6.75);
    expect(sumSuggestion(sheet, sheet.rows[2] ?? unit, filled)).toBeNull();
  });

  it('cuenta como cambio lo nuevo y lo distinto, ignora lo vacío y marca lo ilegible', () => {
    const edits = { ...initialEdits(sheet), 'lesson:l2': '2', 'lesson:l3': 'abc', 'block:b2': '' };
    const review = reviewSheet(sheet, edits);
    expect(review.changes.map((change) => [change.row.key, change.amountMxn])).toEqual([
      ['lesson:l2', 2],
    ]);
    expect([...review.invalid]).toEqual(['lesson:l3']);
    expect(reviewSheet(sheet, initialEdits(sheet)).changes).toHaveLength(0);
  });

  it('pone el mismo monto en todas las clases sin tocar unidades ni curso', () => {
    const next = applyToLessons(sheet, initialEdits(sheet), ' 4 ');
    expect(next['lesson:l1']).toBe('4');
    expect(next['lesson:l3']).toBe('4');
    expect(next['block:b1']).toBe('');
    expect(next['subject:s1']).toBe('');
  });

  it('con onlyEmpty llena solo las clases vacías y no pisa el precio que ya estaba', () => {
    const edits = initialEdits(sheet);
    expect(emptyLessons(sheet, edits)).toBe(2);
    const next = applyToLessons(sheet, edits, '4', true);
    expect(next['lesson:l1']).toBe(edits['lesson:l1']);
    expect(next['lesson:l2']).toBe('4');
    expect(next['lesson:l3']).toBe('4');
    expect(emptyLessons(sheet, next)).toBe(0);
  });
});

describe('clases de muestra', () => {
  // Hombro se ve sin pagar, Codo y Corazón se venden
  const withSample = new Map([
    [
      'b1',
      [
        { id: 'l1', title: 'Hombro', isFreeSample: true },
        { id: 'l2', title: 'Codo', isFreeSample: false },
      ],
    ],
    ['b2', [{ id: 'l3', title: 'Corazón' }]],
  ]);
  const sheet = buildSheet(SUBJECT, BLOCKS, withSample, []);
  const at = (key: string) => {
    const row = sheet.rows.find((item) => item.key === key);
    if (!row) throw new Error(`falta ${key}`);
    return row;
  };

  it('salen en la hoja marcadas como de muestra, pero no cuentan como clases que se venden', () => {
    expect(sheet.rows.filter((row) => row.free).map((row) => row.key)).toEqual(['lesson:l1']);
    expect(sheet.lessons).toBe(3);
    expect(pricedLessons(sheet)).toBe(2);
    expect(emptyLessons(sheet, initialEdits(sheet))).toBe(2);
  });

  it('el mismo precio para todas no las toca', () => {
    const next = applyToLessons(sheet, initialEdits(sheet), '4');
    expect(next['lesson:l1']).toBe('');
    expect(next['lesson:l2']).toBe('4');
    expect(next['lesson:l3']).toBe('4');
    expect(emptyLessons(sheet, next)).toBe(0);
  });

  it('la suma que se propone no las espera ni las suma', () => {
    const edits = { ...initialEdits(sheet), 'lesson:l2': '2', 'lesson:l3': '3' };
    expect(sumSuggestion(sheet, at('block:b1'), edits)).toBe(2);
    expect(sumSuggestion(sheet, at('subject:s1'), edits)).toBe(5);
    expect(sumSuggestion(sheet, at('block:b1'), { ...edits, 'lesson:l1': '9' })).toBe(2);
    // Una unidad donde todo es de muestra no propone nada
    const onlySample = buildSheet(
      SUBJECT,
      [{ id: 'b1', title: 'Miembro superior' }],
      new Map([['b1', [{ id: 'l1', title: 'Hombro', isFreeSample: true }]]]),
      [],
    );
    const unit = onlySample.rows[1];
    if (!unit) throw new Error('falta la unidad');
    expect(sumSuggestion(onlySample, unit, initialEdits(onlySample))).toBeNull();
  });

  it('sin precio no cuentan como pendientes de su curso', () => {
    // Curso completo, dos unidades, Codo y Corazón
    expect(courseStatuses([sheet])).toEqual([
      { subjectId: 's1', title: 'Anatomía', total: 5, missing: 5 },
    ]);
  });
});

describe('rowWarnings', () => {
  const sheet = buildSheet(SUBJECT, BLOCKS, LESSONS, [
    product({ productId: 'pl1', targetId: 'l1', prices: priced(1.5) }),
  ]);
  const at = (key: string) => {
    const row = sheet.rows.find((item) => item.key === key);
    if (!row) throw new Error(`falta ${key}`);
    return row;
  };
  const base = { ...initialEdits(sheet), 'lesson:l2': '2', 'lesson:l3': '3' };

  it('avisa una unidad más cara que sus clases y un curso más barato que una unidad', () => {
    const edits = { ...base, 'block:b1': '5', 'subject:s1': '4' };
    expect(rowWarnings(sheet, at('block:b1'), edits)).toEqual([
      { kind: 'moreThanLessons', sum: 3.5 },
    ]);
    const course = rowWarnings(sheet, at('subject:s1'), edits);
    expect(course).toEqual([
      { kind: 'saving', amount: 2.5 },
      { kind: 'cheaperThanUnit', name: 'Miembro superior', amount: 5 },
    ]);
    expect(needsReview(course)).toEqual([
      { kind: 'cheaperThanUnit', name: 'Miembro superior', amount: 5 },
    ]);
  });

  it('avisa un cambio grande contra el precio anterior y una clase lejos de las demás', () => {
    expect(rowWarnings(sheet, at('lesson:l1'), { ...base, 'lesson:l1': '20' })).toEqual([
      { kind: 'bigChange', before: 1.5 },
      { kind: 'farFromLessons', typical: 2.5 },
    ]);
    expect(rowWarnings(sheet, at('lesson:l1'), { ...base, 'lesson:l1': '2.5' })).toEqual([]);
    expect(rowWarnings(sheet, at('block:b1'), { ...base, 'block:b1': '' })).toEqual([]);
  });
});

describe('goesOnSale', () => {
  it('pone a la venta lo nuevo y lo escondido sin precio, no lo escondido con precio', () => {
    const sheet = buildSheet(SUBJECT, BLOCKS, LESSONS, [
      product({ productId: 'pl1', targetId: 'l1', visible: false }),
      product({ productId: 'pl2', targetId: 'l2', visible: false, prices: priced(2) }),
      product({ productId: 'pl3', targetId: 'l3', prices: priced(3) }),
    ]);
    const sale = Object.fromEntries(sheet.rows.map((row) => [row.key, goesOnSale(row)]));
    expect(sale).toEqual({
      'subject:s1': true,
      'block:b1': true,
      'lesson:l1': true,
      'lesson:l2': false,
      'block:b2': true,
      'lesson:l3': false,
    });
  });
});

describe('overallStatus', () => {
  it('suma lo que falta en todos los cursos', () => {
    expect(
      overallStatus([
        { subjectId: 'a', title: 'A', missing: 3, total: 5 },
        { subjectId: 'b', title: 'B', missing: 0, total: 4 },
        { subjectId: 'c', title: 'C', missing: 1, total: 2 },
      ]),
    ).toEqual({ missing: 4, courses: 2, total: 3 });
  });
});

describe('defaultMonths', () => {
  it('usa los meses más comunes del curso, si no los de la tienda, si no 12', () => {
    const sheet = buildSheet(SUBJECT, BLOCKS, LESSONS, []);
    expect(defaultMonths([], sheet)).toBe(12);
    const other = product({ targetId: 'zz', accessMonths: 3 });
    expect(defaultMonths([other], sheet)).toBe(3);
    expect(
      defaultMonths(
        [
          other,
          product({ productId: 'a', targetId: 'l1', accessMonths: 6 }),
          product({ productId: 'b', targetId: 'l2', accessMonths: 6 }),
          product({ productId: 'c', targetId: 'l3', accessMonths: 9 }),
        ],
        sheet,
      ),
    ).toBe(6);
  });
});

describe('courseStatuses', () => {
  it('cuenta lo publicado de cada curso y lo que no tiene precio, sin borradores', () => {
    const lessons = new Map([
      [
        'b1',
        [
          { id: 'l1', title: 'Hombro' },
          { id: 'l2', title: 'Codo', status: 'draft' as const },
        ],
      ],
    ]);
    const sheets = [
      buildSheet(SUBJECT, [{ id: 'b1', title: 'Miembro superior' }], lessons, [
        product({ productId: 'a', targetId: 'l1', prices: priced(1) }),
      ]),
      buildSheet({ id: 's2', title: 'Fisiología', status: 'draft' }, [], new Map(), []),
    ];
    expect(courseStatuses(sheets)).toEqual([
      { subjectId: 's1', title: 'Anatomía', total: 3, missing: 2 },
      { subjectId: 's2', title: 'Fisiología', total: 0, missing: 0 },
    ]);
  });

  it('la suma de la unidad deja fuera las clases en borrador', () => {
    const sheet = buildSheet(
      SUBJECT,
      [{ id: 'b1', title: 'Miembro superior' }],
      new Map([
        [
          'b1',
          [
            { id: 'l1', title: 'Hombro' },
            { id: 'l2', title: 'Codo', status: 'draft' as const },
          ],
        ],
      ]),
      [product({ productId: 'a', targetId: 'l1', prices: priced(5) })],
    );
    const unit = sheet.rows[1];
    if (!unit) throw new Error('falta la unidad');
    expect(sumSuggestion(sheet, unit, initialEdits(sheet))).toBe(5);
  });
});

describe('searchPrices', () => {
  const sheets = [
    buildSheet(SUBJECT, BLOCKS, LESSONS, []),
    buildSheet({ id: 's2', title: 'Histología' }, [], new Map(), []),
  ];

  it('sugiere sin acentos ni mayúsculas, cursos primero, aunque todavía no se venda', () => {
    expect(searchPrices('a', sheets)).toEqual([]);
    expect(searchPrices('ho', sheets).map((hit) => hit.key)).toEqual([rowKey('lesson', 'l1')]);
    expect(searchPrices('TORAX', sheets)[0]).toMatchObject({
      key: 'block:b2',
      subjectId: 's1',
      context: 'Anatomía',
      kind: 'block',
    });
    expect(searchPrices('log', sheets).map((hit) => hit.title)).toEqual(['Histología']);
    expect(searchPrices('anat', sheets)[0]?.kind).toBe('subject');
  });
});
