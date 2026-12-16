// Modelo de la pantalla Precios. Los montos son valores de prueba, ningún precio real vive en el código
import { describe, expect, it } from 'vitest';
import type { AdminProduct } from '@/data/admin/courses/courseAdminApi';
import {
  buildSheet,
  courseMonths,
  courseStatuses,
  hiddenBy,
  defaultMonths,
  goesOnSale,
  hasPending,
  initialEdits,
  lessonPrice,
  needsReview,
  overallStatus,
  parseMonths,
  pendingLessons,
  pricedLessons,
  reviewSheet,
  rowKey,
  rowWarnings,
  sameMonthsChanges,
  samePriceChanges,
  sampleState,
  searchPrices,
  sumDetail,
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

  it('el mismo precio va en todas las clases sin tocar unidades ni curso, y no repite la que ya lo tiene', () => {
    const keys = (amount: number) => samePriceChanges(sheet, amount).map(({ row }) => row.key);
    expect(keys(4)).toEqual(['lesson:l1', 'lesson:l2', 'lesson:l3']);
    expect(keys(1.5)).toEqual(['lesson:l2', 'lesson:l3']);
  });

  it('los meses de lo que se vende son un cambio, y los de lo demás van con su precio', () => {
    const edits = initialEdits(sheet);
    const months = { 'lesson:l1': '9', 'lesson:l2': '9' };
    expect(reviewSheet(sheet, edits, months).changes).toMatchObject([
      { row: { key: 'lesson:l1' }, amountMxn: null, months: 9 },
    ]);
    expect(reviewSheet(sheet, { ...edits, 'lesson:l2': '2' }, months).changes).toMatchObject([
      { row: { key: 'lesson:l1' }, amountMxn: null, months: 9 },
      { row: { key: 'lesson:l2' }, amountMxn: 2, months: 9 },
    ]);
    // Los que ya tenía no son un cambio, y lo ilegible se marca
    expect(reviewSheet(sheet, edits, { 'lesson:l1': '6' }).changes).toHaveLength(0);
    expect([...reviewSheet(sheet, edits, { 'lesson:l1': '40' }).invalid]).toEqual(['lesson:l1']);
    expect(['1', ' 36 ', '0', '37', '', 'x', '2.5'].map(parseMonths)).toEqual([
      1,
      36,
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(sameMonthsChanges(sheet, 9).map(({ row }) => row.key)).toEqual(['lesson:l1']);
    expect(sameMonthsChanges(sheet, 6)).toEqual([]);
  });

  it('lo que comparten las clases sale arriba, y con varios lo dice', () => {
    expect(lessonPrice(sheet)).toBe(1.5);
    expect(courseMonths(sheet)).toBe(6);
    const none = buildSheet(SUBJECT, BLOCKS, LESSONS, []);
    expect([lessonPrice(none), courseMonths(none)]).toEqual([null, null]);
    const many = buildSheet(SUBJECT, BLOCKS, LESSONS, [
      product({ productId: 'a', targetId: 'l1', prices: priced(1) }),
      product({ productId: 'b', targetId: 'l2', prices: priced(2), accessMonths: 3 }),
    ]);
    expect([lessonPrice(many), courseMonths(many)]).toEqual(['mixed', 'mixed']);
  });
});

describe('qué cuenta la suma', () => {
  // Como Bioquímica el día que Ricardo lo reportó. Todas las clases enseñan su precio, pero hay dos de muestra y una oculta
  const lessons = new Map([
    [
      'b1',
      [
        { id: 'a1', title: 'Muestra 1', isFreeSample: true },
        { id: 'a2', title: 'Muestra 2', isFreeSample: true },
        { id: 'a3', title: 'De paga 1' },
        { id: 'a4', title: 'De paga 2' },
        { id: 'a5', title: 'De paga 3' },
        { id: 'a6', title: 'Escondida', status: 'hidden' as const },
      ],
    ],
    [
      'b2',
      [
        { id: 'a7', title: 'De unidad oculta' },
        { id: 'a8', title: 'Borrador', status: 'draft' as const },
      ],
    ],
  ]);
  const sheet = buildSheet(
    SUBJECT,
    [
      { id: 'b1', title: 'Visible' },
      { id: 'b2', title: 'Oculta', status: 'hidden' },
    ],
    lessons,
    [],
  );
  const edits = Object.fromEntries(
    sheet.rows.filter((row) => row.kind === 'lesson').map((row) => [row.key, '2.5']),
  );
  const at = (key: string) => {
    const row = sheet.rows.find((item) => item.key === key);
    if (!row) throw new Error(`falta ${key}`);
    return row;
  };

  it('suma lo que el alumno puede comprar y dice qué dejó fuera', () => {
    expect(sumDetail(sheet, at('block:b1'), edits)).toEqual({
      amountMxn: 7.5,
      total: 6,
      counted: 3,
      missing: 0,
      samples: 2,
      hidden: 1,
      drafts: 0,
    });
    expect(sumDetail(sheet, at('lesson:a3'), edits)).toBeNull();
  });

  it('el curso no suma las clases de una unidad que no se vende', () => {
    expect(sumDetail(sheet, at('subject:s1'), edits)).toMatchObject({
      amountMxn: 7.5,
      total: 8,
      counted: 3,
      samples: 2,
      hidden: 3,
    });
  });

  it('sin precio en alguna no da cifra y dice cuántas faltan', () => {
    const some = { ...edits, 'lesson:a3': '', 'lesson:a4': 'abc' };
    expect(sumDetail(sheet, at('block:b1'), some)).toMatchObject({
      amountMxn: null,
      counted: 3,
      missing: 2,
    });
    // El precio de una que no cuenta no estorba
    expect(sumSuggestion(sheet, at('block:b1'), { ...edits, 'lesson:a6': '' })).toBe(7.5);
  });

  it('sin clases a la venta no hay nada que sumar', () => {
    const empty = buildSheet(SUBJECT, [{ id: 'b1', title: 'Vacía' }], new Map(), []);
    expect(sumDetail(empty, empty.rows[1] ?? at('block:b1'), {})).toMatchObject({
      amountMxn: null,
      total: 0,
      counted: 0,
    });
  });
});

describe('lo que espera aprobación', () => {
  const waiting = new Map([
    [
      'b1',
      [
        { id: 'l1', title: 'Hombro', status: 'pending' as const },
        { id: 'l2', title: 'Codo' },
      ],
    ],
  ]);
  const sheet = buildSheet(SUBJECT, [{ id: 'b1', title: 'Miembro superior' }], waiting, []);

  it('se cuenta aparte, no como precio faltante, y entra en la suma', () => {
    expect(pendingLessons(sheet)).toBe(1);
    expect(hasPending(sheet)).toBe(true);
    expect(courseStatuses([sheet])[0]).toMatchObject({ pending: 1, missing: 3, total: 3 });
    const unit = sheet.rows[1];
    if (!unit) throw new Error('falta la unidad');
    expect(sumSuggestion(sheet, unit, { 'lesson:l2': '2' })).toBeNull();
    expect(sumSuggestion(sheet, unit, { 'lesson:l1': '1', 'lesson:l2': '2' })).toBe(3);
  });

  it('una unidad que espera, sin clases por aprobar, también cuenta', () => {
    const unit = buildSheet(
      SUBJECT,
      [{ id: 'b1', title: 'Miembro superior', status: 'pending' }],
      new Map(),
      [],
    );
    expect([pendingLessons(unit), hasPending(unit)]).toEqual([0, true]);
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
  });

  it('una unidad o un curso es de muestra si lo son todas sus clases, y a medias si solo algunas', () => {
    expect(sampleState(sheet, at('lesson:l1'))).toBe(true);
    expect(sampleState(sheet, at('block:b1'))).toBe('mixed');
    expect(sampleState(sheet, at('block:b2'))).toBe(false);
    expect(sampleState(sheet, at('subject:s1'))).toBe('mixed');
  });

  it('el mismo precio para todas no las toca', () => {
    expect(samePriceChanges(sheet, 4).map(({ row }) => row.key)).toEqual([
      'lesson:l2',
      'lesson:l3',
    ]);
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
      {
        subjectId: 's1',
        title: 'Anatomía',
        total: 5,
        missing: 5,
        pending: 0,
        published: true,
        hidden: false,
        hiddenLessons: 0,
      },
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
        {
          subjectId: 'a',
          title: 'A',
          missing: 3,
          total: 5,
          pending: 0,
          published: true,
          hidden: false,
          hiddenLessons: 0,
        },
        {
          subjectId: 'b',
          title: 'B',
          missing: 0,
          total: 4,
          pending: 0,
          published: true,
          hidden: false,
          hiddenLessons: 0,
        },
        {
          subjectId: 'c',
          title: 'C',
          missing: 1,
          total: 2,
          pending: 0,
          published: true,
          hidden: false,
          hiddenLessons: 0,
        },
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

describe('clases ocultas', () => {
  it('cuenta las ocultas solas y las de una unidad oculta, y distingue por qué', () => {
    const sheet = buildSheet(
      SUBJECT,
      [
        { id: 'b1', title: 'Visible' },
        { id: 'b2', title: 'Oculta', status: 'hidden' },
      ],
      new Map([
        [
          'b1',
          [
            { id: 'l1', title: 'A la vista' },
            { id: 'l2', title: 'Escondida', status: 'hidden' as const },
          ],
        ],
        ['b2', [{ id: 'l3', title: 'Publicada en unidad oculta' }]],
      ]),
      [],
    );
    expect(sheet.rows.map((row) => [row.targetId, hiddenBy(sheet, row)])).toEqual([
      ['s1', null],
      ['b1', null],
      ['l1', null],
      ['l2', 'self'],
      ['b2', 'self'],
      ['l3', 'unit'],
    ]);
    expect(courseStatuses([sheet])[0]).toMatchObject({ hiddenLessons: 2 });
  });
});

describe('courseStatuses', () => {
  it('un curso oculto lo dice, y sin verse no le falta ningún precio', () => {
    const sheet = buildSheet(
      { ...SUBJECT, status: 'hidden' },
      [{ id: 'b1', title: 'Miembro superior' }],
      new Map([['b1', [{ id: 'l1', title: 'Hombro' }]]]),
      [],
    );
    expect(courseStatuses([sheet])[0]).toMatchObject({
      published: false,
      hidden: true,
      missing: 0,
    });
  });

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
      {
        subjectId: 's1',
        title: 'Anatomía',
        total: 3,
        missing: 2,
        pending: 0,
        published: true,
        hidden: false,
        hiddenLessons: 0,
      },
      {
        subjectId: 's2',
        title: 'Fisiología',
        total: 0,
        missing: 0,
        pending: 0,
        published: false,
        hidden: false,
        hiddenLessons: 0,
      },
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
