// Pruebas de la carga real de M1 con un catálogo inventado y chico. No hay contenido real de cursos
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { main } from '../../scripts/content/legacy-load.ts';
import {
  LoadError,
  buildPayload,
  parseCatalog,
  parseExtras,
  pickDollarTag,
  questionInvalidReason,
  renderSql,
  trimForRehearsal,
  validatePayload,
} from '../../scripts/content/legacy-load-core.ts';
import {
  emptyTables,
  type CatalogOutput,
  type QuizQuestionRow,
} from '../../scripts/content/legacy-schema.ts';

const S = 'subject:demo';

function question(over: Partial<QuizQuestionRow> & Pick<QuizQuestionRow, 'key' | 'kind'>) {
  return {
    quizKey: 'quiz:1',
    order: 1,
    prompt: '  Enunciado inventado  ',
    options: [],
    correct: [],
    acceptedAnswers: [],
    explanation: null,
    biasTags: [],
    issues: [],
    legacyId: 'x',
    ...over,
  } satisfies QuizQuestionRow;
}

function catalog(): CatalogOutput {
  const tables = emptyTables();
  tables.subjects.push({
    key: S,
    title: 'Materia demo',
    order: 3,
    state: 'draft',
    ownerLegacyInstructorId: null,
  });
  tables.blocks.push(
    { key: 'block:demo/uno', subjectKey: S, title: 'Uno', order: 1, state: 'draft' },
    { key: 'block:demo/dos', subjectKey: S, title: 'Dos', order: 2, state: 'hidden' },
  );
  const legacy = { cid: '1', lessonIds: ['1'], section: null, courseTitle: 'c' };
  const lesson = (
    key: string,
    blockKey: string | null,
    order: number,
    state: 'draft' | 'hidden',
  ) => ({
    key,
    blockKey,
    title: `Clase ${key}`,
    description: null,
    order,
    durationSeconds: 60,
    isFreeSample: false,
    state,
    legacy,
  });
  tables.lessons.push(
    lesson('lesson:a', 'block:demo/uno', 1, 'draft'),
    lesson('lesson:b', 'block:demo/uno', 2, 'draft'),
    lesson('lesson:c', 'block:demo/uno', 3, 'draft'),
    lesson('lesson:d', 'block:demo/dos', 1, 'draft'),
    lesson('lesson:e', 'block:demo/dos', 2, 'hidden'),
    lesson('lesson:solo-pdf', 'block:demo/dos', 3, 'draft'),
  );
  const asset = (
    key: string,
    lessonKey: string,
    kind: 'video' | 'pdf' | 'image',
    youtubeId: string | null,
    sourceMissing = false,
    part = 1,
  ) => ({
    key,
    lessonKey,
    kind,
    part,
    title: 'Parte',
    durationSeconds: 30,
    legacyFreePreview: false,
    youtubeId,
    bunnyVideoId: null,
    storagePath: null,
    sourceMissing,
    legacyLessonId: '1',
  });
  tables.lesson_assets.push(
    asset('asset:a', 'lesson:a', 'video', 'abcdefghijk'),
    asset('asset:b', 'lesson:b', 'video', 'bad'),
    asset('asset:c', 'lesson:c', 'video', 'ABCDEFGHI_-'),
    asset('asset:c2', 'lesson:c', 'video', 'zzzzzzzzzzz', false, 2),
    asset('asset:d', 'lesson:d', 'video', 'dddddddddd1'),
    asset('asset:e', 'lesson:e', 'video', 'eeeeeeeeee1'),
    asset('asset:pdf', 'lesson:solo-pdf', 'pdf', null, true),
    asset('asset:img', 'lesson:a', 'image', null, true, 1),
  );
  const quiz = (
    key: string,
    lessonKey: string | null,
    blockKey: string | null,
    state: 'draft' | 'hidden',
  ) => ({
    key,
    scope: lessonKey ? ('lesson' as const) : ('block' as const),
    lessonKey,
    blockKey,
    title: `Cuestionario ${key}`,
    instructions: null,
    timeLimitSeconds: null,
    legacyRetakes: null,
    legacyTotalMarks: null,
    order: 1,
    state,
    coversLessonKeys: [],
    legacy: { cid: '1', quizId: '1' },
  });
  tables.quizzes.push(
    quiz('quiz:1', 'lesson:a', null, 'draft'),
    quiz('quiz:2', null, 'block:demo/dos', 'hidden'),
  );
  tables.quiz_questions.push(
    question({ key: 'q:single', kind: 'single', options: [' Uno ', 'Dos', 'Tres'], correct: [1] }),
    question({
      key: 'q:multi',
      kind: 'multiple',
      order: 2,
      options: ['a', 'b', 'c'],
      correct: [0, 2],
    }),
    question({
      key: 'q:tf',
      kind: 'true_false',
      order: 3,
      options: ['Verdadero', 'Falso'],
      correct: [1],
    }),
    question({
      key: 'q:tf2',
      kind: 'true_false',
      order: 4,
      options: ['Cierto', 'Falso'],
      correct: [0],
    }),
    question({
      key: 'q:fill',
      kind: 'fill_blank',
      order: 5,
      acceptedAnswers: [' respuesta ', ' '],
    }),
    question({ key: 'q:fill-open', kind: 'fill_blank', order: 6 }),
    question({
      key: 'q:block',
      kind: 'single',
      quizKey: 'quiz:2',
      options: ['x', 'y'],
      correct: [0],
    }),
  );
  // Pendientes de ubicar
  const held = emptyTables();
  held.lessons.push(
    lesson('lesson:h1', null, 1, 'draft'),
    lesson('lesson:h2', null, 1, 'hidden'),
    lesson('lesson:h3', null, 1, 'draft'),
  );
  held.lesson_assets.push(
    asset('asset:h1', 'lesson:h1', 'video', 'hhhhhhhhhh1'),
    asset('asset:h2', 'lesson:h2', 'video', 'hhhhhhhhhh2'),
  );
  held.quizzes.push(quiz('quiz:h1', 'lesson:h1', null, 'draft'));
  held.quiz_questions.push(
    question({
      key: 'q:held',
      kind: 'single',
      quizKey: 'quiz:h1',
      options: ['p', 'q'],
      correct: [1],
    }),
  );
  return { schemaVersion: 1, note: 'prueba', instructors: [], tables, held };
}

const EXTRAS = {
  [S]: {
    'lesson:h1': { block: 'block:demo/uno', title: 'Título nuevo' },
    'lesson:h2': { block: 'block:demo/uno' },
  },
};

describe('buildPayload, reglas', () => {
  const { payload, report } = buildPayload(catalog(), S, EXTRAS);

  it('publica lo que venía en draft y deja escondido lo escondido', () => {
    expect(payload.subject).toMatchObject({ slug: 'demo', status: 'published', position: 3 });
    expect(payload.blocks.map((b) => [b.slug, b.status])).toEqual([
      ['uno', 'published'],
      ['dos', 'hidden'],
    ]);
    const status = Object.fromEntries(payload.lessons.map((l) => [l.legacy_key, l.status]));
    expect(status['lesson:a']).toBe('published');
    expect(status['lesson:e']).toBe('hidden');
    expect(payload.quizzes.map((q) => q.status)).toEqual(['published', 'hidden', 'published']);
  });

  it('esconde la clase sin ningún recurso cargable y lo reporta', () => {
    const status = Object.fromEntries(payload.lessons.map((l) => [l.legacy_key, l.status]));
    // b tiene un id de YouTube inválido, solo-pdf no tiene original
    expect(status['lesson:b']).toBe('hidden');
    expect(status['lesson:solo-pdf']).toBe('hidden');
    expect(report.hiddenNoAsset.sort()).toEqual(['lesson:b', 'lesson:solo-pdf']);
  });

  it('carga videos con id de 11 caracteres y reporta PDF e imágenes sin original', () => {
    expect(payload.assets.map((a) => a.legacy_key)).toEqual([
      'asset:a',
      'asset:c',
      'asset:c2',
      'asset:d',
      'asset:e',
      'asset:h1',
      'asset:h2',
    ]);
    expect(report.skippedAssets).toEqual([
      { key: 'asset:b', kind: 'video', reason: 'sin fuente que se pueda cargar' },
      { key: 'asset:pdf', kind: 'pdf', reason: 'falta el original' },
      { key: 'asset:img', kind: 'image', reason: 'falta el original' },
    ]);
  });

  it('arma las preguntas por tipo', () => {
    const by = Object.fromEntries(payload.questions.map((x) => [x.legacy_key, x]));
    expect(by['q:single']?.options).toEqual([
      { id: 'a', text: 'Uno' },
      { id: 'b', text: 'Dos' },
      { id: 'c', text: 'Tres' },
    ]);
    expect(by['q:single']?.correct).toEqual(['b']);
    expect(by['q:single']?.prompt).toBe('Enunciado inventado');
    expect(by['q:multi']?.correct).toEqual(['a', 'c']);
    expect(by['q:tf']).toMatchObject({ options: [], correct: ['false'] });
    expect(by['q:tf2']?.correct).toEqual(['true']);
    expect(by['q:fill']).toMatchObject({ options: [], correct: ['respuesta'] });
    expect(by['q:fill-open']?.correct).toBeNull();
    expect(by['q:fill-open']?.explanation).toBe('');
  });

  it('ubica los extras al final del bloque, con título opcional, y trae sus recursos y preguntas', () => {
    const h1 = payload.lessons.find((l) => l.legacy_key === 'lesson:h1');
    const h2 = payload.lessons.find((l) => l.legacy_key === 'lesson:h2');
    expect(h1).toMatchObject({ block_key: 'block:demo/uno', title: 'Título nuevo', position: 4 });
    expect(h2).toMatchObject({ title: 'Clase lesson:h2', position: 5, status: 'hidden' });
    expect(payload.lessons.some((l) => l.legacy_key === 'lesson:h3')).toBe(false);
    expect(payload.questions.some((x) => x.legacy_key === 'q:held')).toBe(true);
    expect(report.unplacedHeld).toBe(1);
  });

  it('sin extras no entra nada de held', () => {
    const plain = buildPayload(catalog(), S).payload;
    expect(plain.lessons.some((l) => l.legacy_key.startsWith('lesson:h'))).toBe(false);
  });

  it('rechaza un extra que no existe o que apunta a otro bloque', () => {
    expect(() =>
      buildPayload(catalog(), S, { [S]: { 'lesson:nada': { block: 'block:demo/uno' } } }),
    ).toThrow(/no está entre las clases pendientes/);
    expect(() =>
      buildPayload(catalog(), S, { [S]: { 'lesson:h1': { block: 'block:otra/x' } } }),
    ).toThrow(/no es de subject:demo/);
  });

  it('falla si la materia no existe', () => {
    expect(() => buildPayload(catalog(), 'subject:nada')).toThrow(LoadError);
  });

  it('reporta preguntas que no entran en vez de cargarlas', () => {
    const c = catalog();
    c.tables.quiz_questions.push(
      question({ key: 'q:malo1', kind: 'single', options: ['solo una'], correct: [0] }),
      question({ key: 'q:malo2', kind: 'single', options: ['a', 'b'], correct: [0, 1] }),
      question({ key: 'q:malo3', kind: 'true_false', options: ['Quizás', 'No'], correct: [0] }),
      question({ key: 'q:malo4', kind: 'multiple', options: ['a', ' '], correct: [0] }),
      question({ key: 'q:malo5', kind: 'fill_blank', prompt: '   ' }),
    );
    const out = buildPayload(c, S);
    expect(out.report.skippedQuestions.map((x) => x.key)).toEqual([
      'q:malo1',
      'q:malo2',
      'q:malo3',
      'q:malo4',
      'q:malo5',
    ]);
    expect(out.payload.questions.some((x) => x.legacy_key.startsWith('q:malo'))).toBe(false);
  });
});

describe('validación', () => {
  it('nombra la llave y el motivo y no devuelve nada que escribir', () => {
    const c = catalog();
    const lesson = c.tables.lessons[0];
    if (!lesson) throw new Error('falta la clase');
    lesson.title = '   ';
    const quiz = c.tables.quizzes[0];
    if (!quiz) throw new Error('falta el cuestionario');
    quiz.timeLimitSeconds = 30;
    let caught: unknown;
    try {
      buildPayload(c, S);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(LoadError);
    const problems = (caught as LoadError).problems;
    expect(problems.some((p) => p.startsWith('lesson:a.') && p.includes('título'))).toBe(true);
    expect(problems.some((p) => p.startsWith('quiz:1.') && p.includes('tiempo'))).toBe(true);
  });

  it('rechaza un bloque repetido, texto largo y llaves largas o repetidas', () => {
    const { payload } = buildPayload(catalog(), S);
    const bad = structuredClone(payload);
    const second = bad.blocks[1];
    if (!second) throw new Error('falta el bloque');
    second.slug = 'uno';
    const lesson = bad.lessons[0];
    if (!lesson) throw new Error('falta la clase');
    lesson.title = 'x'.repeat(161);
    lesson.legacy_key = 'k'.repeat(121);
    const found = validatePayload(bad).join('\n');
    expect(found).toMatch(/slug de bloque repetido/);
    expect(found).toMatch(/título de clase/);
    expect(found).toMatch(/legacy_key de 1 a 120/);
  });

  it('rechaza un cuestionario sin alcance o con dos, y recursos repetidos', () => {
    const { payload } = buildPayload(catalog(), S);
    const bad = structuredClone(payload);
    const first = bad.quizzes[0];
    const dup = bad.assets[0];
    if (!first || !dup) throw new Error('faltan filas');
    first.block_key = 'block:demo/uno';
    bad.assets.push({ ...dup, legacy_key: 'asset:otra' });
    const found = validatePayload(bad).join('\n');
    expect(found).toMatch(/no de ambos/);
    expect(found).toMatch(/parte repetida/);
  });

  it('copia quiz_question_valid', () => {
    const opts = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: 'abcdefghijk'[i] ?? 'z', text: 't' }));
    expect(questionInvalidReason('single', opts(2), ['a'])).toBeNull();
    expect(questionInvalidReason('single', opts(1), ['a'])).not.toBeNull();
    expect(questionInvalidReason('single', opts(11), ['a'])).not.toBeNull();
    expect(questionInvalidReason('single', opts(3), ['a', 'b'])).not.toBeNull();
    expect(questionInvalidReason('multiple', opts(3), ['a', 'a'])).not.toBeNull();
    expect(questionInvalidReason('multiple', opts(3), ['z'])).not.toBeNull();
    expect(questionInvalidReason('multiple', opts(3), null)).not.toBeNull();
    expect(questionInvalidReason('true_false', [], ['true'])).toBeNull();
    expect(questionInvalidReason('true_false', [], ['maybe'])).not.toBeNull();
    expect(questionInvalidReason('true_false', opts(2), ['true'])).not.toBeNull();
    expect(questionInvalidReason('fill_blank', [], null)).toBeNull();
    expect(questionInvalidReason('fill_blank', [], [])).not.toBeNull();
    expect(questionInvalidReason('fill_blank', [], ['x'.repeat(201)])).not.toBeNull();
    expect(questionInvalidReason('fill_blank', [], Array(21).fill('x'))).not.toBeNull();
    expect(questionInvalidReason('fill_blank', opts(2), ['x'])).not.toBeNull();
    expect(
      questionInvalidReason('single', [{ id: 'A', text: 't' }, ...opts(1)], ['a']),
    ).not.toBeNull();
    expect(questionInvalidReason('otro', [], null)).not.toBeNull();
  });

  it('rechaza un carácter nulo', () => {
    const { payload } = buildPayload(catalog(), S);
    const bad = structuredClone(payload);
    const q = bad.questions[0];
    if (!q) throw new Error('falta la pregunta');
    q.prompt = 'a\u0000b';
    expect(validatePayload(bad).join('\n')).toMatch(/carácter nulo/);
  });
});

describe('ensayo', () => {
  it('recorta a un bloque, dos clases, un cuestionario y una pregunta de cada tipo', () => {
    const c = catalog();
    const { payload } = buildPayload(c, S, EXTRAS, { rehearsal: true });
    expect(payload.blocks).toHaveLength(1);
    expect(payload.lessons.map((l) => l.legacy_key)).toEqual(['lesson:a', 'lesson:b']);
    expect(payload.quizzes.map((q) => q.legacy_key)).toEqual(['quiz:1']);
    expect(payload.questions.map((x) => x.legacy_key)).toEqual([
      'ensayo-single',
      'ensayo-multiple',
      'ensayo-true_false',
      'ensayo-fill_blank',
    ]);
    expect(payload.questions.every((x) => x.quiz_key === 'quiz:1')).toBe(true);
    expect(payload.assets.every((a) => ['lesson:a', 'lesson:b'].includes(a.lesson_key))).toBe(true);
    const { sql } = renderSql(payload, { rehearsal: true });
    expect(sql).toMatch(/rollback;\n$/);
    expect(sql).not.toMatch(/^commit;$/m);
  });

  it('no truena si el bloque no tiene cuestionario', () => {
    const { payload } = buildPayload(catalog(), S);
    const none = { ...payload, quizzes: [] };
    expect(trimForRehearsal(none).questions).toEqual([]);
  });
});

describe('SQL', () => {
  it('lleva commit en la carga y deja el documento entre las etiquetas', () => {
    const { payload } = buildPayload(catalog(), S, EXTRAS);
    const { sql, tag } = renderSql(payload);
    expect(tag).toBe('m1carga');
    expect(sql).toMatch(/^commit;$/m);
    expect(sql).not.toMatch(/rollback/);
    const doc = /\$m1carga\$(.*?)\$m1carga\$/s.exec(sql)?.[1];
    expect(JSON.parse(doc ?? '')).toEqual(payload);
    expect(sql).toMatch(/on conflict \(legacy_key\) do nothing/);
    expect(sql).toMatch(/products \(kind, subject_id, access_months, visible\)/);
    // Sin precios
    expect(sql).not.toMatch(/insert into public\.product_prices/);
    expect(sql).not.toMatch(/amount_mxn/);
  });

  it('cambia de etiqueta si el contenido la trae', () => {
    expect(pickDollarTag('{"a":"nada"}')).toBe('m1carga');
    expect(pickDollarTag('{"a":"$m1carga$"}')).toBe('m1carga1');
    expect(pickDollarTag('{"a":"$m1carga$ y $m1carga1x"}')).toBe('m1carga2');
    // Una mención sin cierre también obliga a cambiarla
    expect(pickDollarTag('{"a":"$m1carga"}')).toBe('m1carga1');

    const c = catalog();
    const first = c.tables.quiz_questions[0];
    if (!first) throw new Error('falta la pregunta');
    first.prompt = 'Cuesta $m1carga$ y $m1carga1$ dólares';
    const { payload } = buildPayload(c, S);
    const { sql, tag } = renderSql(payload);
    expect(tag).toBe('m1carga2');
    const doc = new RegExp(`\\$${tag}\\$(.*?)\\$${tag}\\$`, 's').exec(sql)?.[1];
    expect(JSON.parse(doc ?? '')).toEqual(payload);
  });

  it('un título con salto de línea no se sale del comentario', () => {
    const c = catalog();
    const subject = c.tables.subjects[0];
    if (!subject) throw new Error('falta la materia');
    subject.title = 'Demo\ndrop table x;';
    const { sql } = renderSql(buildPayload(c, S).payload);
    expect(sql.split('\n')[0]).toMatch(/Demo drop table x;/);
  });
});

describe('entradas', () => {
  it('valida la forma del catálogo y de los extras', () => {
    expect(() => parseCatalog({ nada: 1 })).toThrow(LoadError);
    expect(() => parseExtras({ [S]: { 'lesson:x': { block: '' } } })).toThrow(LoadError);
    expect(parseExtras({ [S]: { 'lesson:x': { block: 'b', title: null } } })).toBeTruthy();
  });
});

describe('CLI', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function setup() {
    const dir = mkdtempSync(join(tmpdir(), 'legacy-load-'));
    dirs.push(dir);
    writeFileSync(join(dir, 'catalogo.json'), JSON.stringify(catalog()));
    writeFileSync(join(dir, 'extras.json'), JSON.stringify(EXTRAS));
    return dir;
  }

  it('escribe el SQL y no imprime el contenido de las preguntas', () => {
    const dir = setup();
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const out = join(dir, 'salida.sql');
    const code = main([join(dir, 'catalogo.json'), S, out, '--extras', join(dir, 'extras.json')]);
    expect(code).toBe(0);
    expect(existsSync(out)).toBe(true);
    const printed = log.mock.calls.flat().join('\n');
    expect(printed).toMatch(/Bloques 2, clases 8/);
    expect(printed).not.toMatch(/Enunciado inventado/);
    expect(readFileSync(out, 'utf8')).toMatch(/begin;/);
  });

  it('con --ensayo termina en rollback', () => {
    const dir = setup();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const out = join(dir, 'ensayo.sql');
    expect(main([join(dir, 'catalogo.json'), S, out, '--ensayo'])).toBe(0);
    expect(readFileSync(out, 'utf8')).toMatch(/rollback;/);
  });

  it('si algo no pasa no escribe el archivo', () => {
    const dir = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const bad = catalog();
    const lesson = bad.tables.lessons[0];
    if (!lesson) throw new Error('falta la clase');
    lesson.title = ' ';
    writeFileSync(join(dir, 'malo.json'), JSON.stringify(bad));
    const out = join(dir, 'no.sql');
    expect(main([join(dir, 'malo.json'), S, out])).toBe(1);
    expect(existsSync(out)).toBe(false);
    expect(err.mock.calls.flat().join('\n')).toMatch(/lesson:a/);
  });

  it('no escribe dentro del repo y pide los argumentos', () => {
    const dir = setup();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(main([join(dir, 'catalogo.json'), S, 'salida-dentro.sql'])).toBe(1);
    expect(existsSync('salida-dentro.sql')).toBe(false);
    expect(main([])).toBe(2);
  });
});
