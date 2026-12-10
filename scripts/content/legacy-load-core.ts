// Carga real de M1 (8.2, paso 10). Lógica pura que convierte el catalogo-m1.json de la corrida en seco en el
// documento JSON de UNA materia y en el SQL que lo carga. No lee ni escribe archivos y no se conecta a nada.
// El CLI es legacy-load.ts.
//
// Reglas, las mismas del guion de la primera carga (Bioquímica, 2026-12-09)
//   - Lo que venía en draft se publica y lo escondido se queda escondido
//   - Una clase sin ningún recurso cargable entra escondida
//   - Videos solo con id de YouTube de 11 caracteres. PDF e imágenes, cuyo original falta, no entran y se reportan
//   - Opciones con ids a, b, c. Verdadero o falso a ["true"] o ["false"]. Completar con sus respuestas o null
//   - Productos visibles a 12 meses de la materia, de cada bloque publicado y de cada clase publicada. SIN precios
//   - Todo con legacy_key y on conflict do nothing, para poder repetir la carga
// Antes de armar el SQL se revisa todo lo que rechazarían los checks de las tablas (catálogo y cuestionarios)
import { z } from 'zod';
import { CatalogOutputSchema, type CatalogOutput } from './legacy-schema.ts';

export const OPTION_IDS = 'abcdefghij';
export const DEFAULT_TAG = 'm1carga';
export const ACCESS_MONTHS = 12;

// ---------------------------------------------------------------------------------------------------
// Entrada. El catálogo y los extras
// ---------------------------------------------------------------------------------------------------

export const LoadExtrasSchema = z.record(
  z.string(),
  z.record(
    z.string(),
    z.strictObject({
      block: z.string().min(1),
      title: z.string().min(1).nullish(),
    }),
  ),
);
export type LoadExtras = z.infer<typeof LoadExtrasSchema>;

export class LoadError extends Error {
  override name = 'LoadError';
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`No se genera. ${problems.join('. ')}`);
    this.problems = problems;
  }
}

export function parseCatalog(raw: unknown): CatalogOutput {
  const parsed = CatalogOutputSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new LoadError([
      `El catálogo no tiene la forma esperada (${first ? `${first.path.join('.')} ${first.message}` : 'sin detalle'})`,
    ]);
  }
  return parsed.data;
}

export function parseExtras(raw: unknown): LoadExtras {
  const parsed = LoadExtrasSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new LoadError([
      `El archivo de extras no tiene la forma esperada (${first ? `${first.path.join('.')} ${first.message}` : 'sin detalle'})`,
    ]);
  }
  return parsed.data;
}

// ---------------------------------------------------------------------------------------------------
// Documento
// ---------------------------------------------------------------------------------------------------

export interface PayloadSubject {
  legacy_key: string;
  slug: string;
  title: string;
  status: string;
  position: number;
}
export interface PayloadBlock {
  legacy_key: string;
  slug: string;
  title: string;
  status: string;
  position: number;
}
export interface PayloadLesson {
  legacy_key: string;
  block_key: string | null;
  title: string;
  description: string;
  duration_seconds: number | null;
  position: number;
  status: string;
}
export interface PayloadAsset {
  legacy_key: string;
  lesson_key: string;
  kind: 'video';
  part: number;
  title: string;
  duration_seconds: number | null;
  youtube_id: string;
}
export interface PayloadQuiz {
  legacy_key: string;
  lesson_key: string | null;
  block_key: string | null;
  title: string;
  status: string;
  time_limit_seconds: number | null;
  position: number;
}
export interface PayloadOption {
  id: string;
  text: string;
}
export interface PayloadQuestion {
  legacy_key: string;
  quiz_key: string;
  position: number;
  kind: string;
  prompt: string;
  options: PayloadOption[];
  correct: string[] | null;
  explanation: string;
}
export interface Payload {
  subject: PayloadSubject;
  blocks: PayloadBlock[];
  lessons: PayloadLesson[];
  assets: PayloadAsset[];
  quizzes: PayloadQuiz[];
  questions: PayloadQuestion[];
}

export interface Skipped {
  key: string;
  reason: string;
}

export interface BuildReport {
  /** Clases que entran escondidas por no tener ningún recurso cargable */
  hiddenNoAsset: string[];
  skippedAssets: (Skipped & { kind: string })[];
  skippedQuestions: Skipped[];
  /** Clases de held que no se ubicaron en esta materia */
  unplacedHeld: number;
  questionsTotal: number;
}

export interface BuildResult {
  payload: Payload;
  report: BuildReport;
}

export interface BuildOptions {
  rehearsal?: boolean;
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function slugOf(key: string): string {
  const rest = key.slice(key.indexOf(':') + 1);
  return rest.slice(rest.lastIndexOf('/') + 1);
}

/** Lo que dejó la corrida en seco en draft se publica. Lo escondido se queda escondido */
function publishedState(state: string): string {
  return state === 'draft' ? 'published' : state;
}

/** Sin acentos, en minúsculas y sin espacios en los extremos. Igual que el guion original */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .trim();
}

const TRUE_WORDS = new Set(['verdadero', 'true', 'cierto']);
const ALL_TF_WORDS = new Set(['verdadero', 'falso', 'true', 'false', 'cierto']);

function maxOrder(values: number[]): number {
  return values.reduce((max, value) => (value > max ? value : max), 0);
}

export function buildPayload(
  catalog: CatalogOutput,
  subjectKey: string,
  extras: LoadExtras = {},
  options: BuildOptions = {},
): BuildResult {
  const T = catalog.tables;
  const H = catalog.held;
  const subject = T.subjects.find((row) => row.key === subjectKey);
  if (!subject) {
    throw new LoadError([`La materia ${subjectKey} no está en el catálogo`]);
  }
  const blocks = T.blocks.filter((row) => row.subjectKey === subjectKey);
  const blockKeys = new Set(blocks.map((row) => row.key));
  const lessons = T.lessons.filter((row) => row.blockKey !== null && blockKeys.has(row.blockKey));
  const lessonKeys = new Set(lessons.map((row) => row.key));

  // Clases pendientes de ubicar que el dueño pasa a esta materia
  const subjectExtras = extras[subjectKey] ?? {};
  const placementProblems: string[] = [];
  const heldByKey = new Map(H.lessons.map((row) => [row.key, row]));
  for (const [lessonKey, placement] of Object.entries(subjectExtras)) {
    if (!heldByKey.has(lessonKey)) {
      placementProblems.push(`El extra ${lessonKey} no está entre las clases pendientes`);
    }
    if (!blockKeys.has(placement.block)) {
      placementProblems.push(
        `El extra ${lessonKey} apunta al bloque ${placement.block}, que no es de ${subjectKey}`,
      );
    }
  }
  if (placementProblems.length > 0) throw new LoadError(placementProblems);

  let placed = 0;
  for (const held of H.lessons) {
    const placement = subjectExtras[held.key];
    if (!placement) continue;
    const last = maxOrder(
      lessons.filter((row) => row.blockKey === placement.block).map((row) => row.order),
    );
    lessons.push({
      ...held,
      blockKey: placement.block,
      title: placement.title ?? held.title,
      order: last + 1,
    });
    lessonKeys.add(held.key);
    placed += 1;
  }

  const assets = [
    ...T.lesson_assets.filter((row) => lessonKeys.has(row.lessonKey)),
    ...H.lesson_assets.filter((row) => row.lessonKey in subjectExtras),
  ];
  const quizzes = [...T.quizzes, ...H.quizzes].filter(
    (row) =>
      (row.lessonKey !== null && lessonKeys.has(row.lessonKey)) ||
      (row.blockKey !== null && blockKeys.has(row.blockKey)),
  );
  const quizKeys = new Set(quizzes.map((row) => row.key));
  const questions = [...T.quiz_questions, ...H.quiz_questions].filter((row) =>
    quizKeys.has(row.quizKey),
  );

  const skippedAssets: (Skipped & { kind: string })[] = [];
  const outAssets: PayloadAsset[] = [];
  for (const asset of assets) {
    if (asset.kind === 'video' && asset.youtubeId !== null && YOUTUBE_ID.test(asset.youtubeId)) {
      outAssets.push({
        legacy_key: asset.key,
        lesson_key: asset.lessonKey,
        kind: 'video',
        part: asset.part,
        title: asset.title.slice(0, 200),
        duration_seconds: asset.durationSeconds,
        youtube_id: asset.youtubeId,
      });
    } else {
      skippedAssets.push({
        key: asset.key,
        kind: asset.kind,
        reason: asset.sourceMissing ? 'falta el original' : 'sin fuente que se pueda cargar',
      });
    }
  }
  const withAsset = new Set(outAssets.map((row) => row.lesson_key));

  const skippedQuestions: Skipped[] = [];
  const outQuestions: PayloadQuestion[] = [];
  for (const question of questions) {
    const kind = question.kind;
    let options: PayloadOption[] = [];
    let correct: string[] | null;
    if (kind === 'single' || kind === 'multiple') {
      options = question.options.map((text, index) => ({
        id: OPTION_IDS[index] ?? `x${index}`,
        text: text.trim(),
      }));
      const ids = question.correct.map((index) => OPTION_IDS[index] ?? `x${index}`);
      if (
        options.length < 2 ||
        ids.length === 0 ||
        (kind === 'single' && ids.length !== 1) ||
        options.some((option) => option.text === '')
      ) {
        skippedQuestions.push({ key: question.key, reason: 'forma que la base rechaza' });
        continue;
      }
      correct = ids;
    } else if (kind === 'true_false') {
      const only = question.correct.length === 1 ? question.correct[0] : undefined;
      if (only === undefined) {
        skippedQuestions.push({ key: question.key, reason: 'verdadero o falso sin una correcta' });
        continue;
      }
      const word = fold(question.options[only] ?? '');
      if (!ALL_TF_WORDS.has(word)) {
        skippedQuestions.push({ key: question.key, reason: 'verdadero o falso con otra palabra' });
        continue;
      }
      correct = [TRUE_WORDS.has(word) ? 'true' : 'false'];
    } else {
      const accepted = question.acceptedAnswers.map((text) => text.trim()).filter((t) => t !== '');
      correct = accepted.length > 0 ? accepted : null;
    }
    if (question.prompt.trim() === '') {
      skippedQuestions.push({ key: question.key, reason: 'enunciado vacío' });
      continue;
    }
    outQuestions.push({
      legacy_key: question.key,
      quiz_key: question.quizKey,
      position: question.order,
      kind,
      prompt: question.prompt.trim(),
      options,
      correct,
      explanation: '',
    });
  }

  const payload: Payload = {
    subject: {
      legacy_key: subject.key,
      slug: slugOf(subject.key),
      title: subject.title,
      status: publishedState(subject.state),
      position: subject.order,
    },
    blocks: blocks.map((row) => ({
      legacy_key: row.key,
      slug: slugOf(row.key),
      title: row.title,
      status: publishedState(row.state),
      position: row.order,
    })),
    lessons: lessons.map((row) => ({
      legacy_key: row.key,
      block_key: row.blockKey,
      title: row.title,
      description: (row.description ?? '').trim(),
      duration_seconds: row.durationSeconds,
      position: row.order,
      // Una clase sin ningún recurso cargable entra escondida, para no publicar una clase vacía
      status: withAsset.has(row.key) ? publishedState(row.state) : 'hidden',
    })),
    assets: outAssets,
    quizzes: quizzes.map((row) => ({
      legacy_key: row.key,
      lesson_key: row.lessonKey,
      block_key: row.blockKey,
      title: row.title,
      status: publishedState(row.state),
      time_limit_seconds: row.timeLimitSeconds,
      position: row.order,
    })),
    questions: outQuestions,
  };

  const report: BuildReport = {
    hiddenNoAsset: lessons.filter((row) => !withAsset.has(row.key)).map((row) => row.key),
    skippedAssets,
    skippedQuestions,
    unplacedHeld: H.lessons.length - placed,
    questionsTotal: questions.length,
  };

  // La validación corre sobre la materia completa, aunque el ensayo la recorte después
  const problems = validatePayload(payload);
  if (problems.length > 0) throw new LoadError(problems);

  return { payload: options.rehearsal ? trimForRehearsal(payload) : payload, report };
}

/** Un bloque, dos de sus clases, un cuestionario y una pregunta de cada tipo. El SQL termina en rollback */
export function trimForRehearsal(payload: Payload): Payload {
  const block = payload.blocks[0];
  if (!block) return payload;
  const lessons = payload.lessons.filter((row) => row.block_key === block.legacy_key).slice(0, 2);
  const lessonKeys = new Set(lessons.map((row) => row.legacy_key));
  const quiz = payload.quizzes.find(
    (row) => row.lesson_key !== null && lessonKeys.has(row.lesson_key),
  );
  const byKind = new Map<string, PayloadQuestion>();
  if (quiz) {
    for (const question of payload.questions) {
      if (!byKind.has(question.kind)) {
        byKind.set(question.kind, {
          ...question,
          quiz_key: quiz.legacy_key,
          legacy_key: `ensayo-${question.kind}`,
        });
      }
    }
  }
  return {
    ...payload,
    blocks: [block],
    lessons,
    assets: payload.assets.filter((row) => lessonKeys.has(row.lesson_key)),
    quizzes: quiz ? [quiz] : [],
    questions: [...byKind.values()],
  };
}

// ---------------------------------------------------------------------------------------------------
// Validación. Lo que rechazarían los checks de las tablas
// ---------------------------------------------------------------------------------------------------

/** char_length de Postgres cuenta caracteres, no unidades UTF-16 */
function charLength(text: string): number {
  let count = 0;
  for (const _ of text) count += 1;
  return count;
}

/** btrim sin segundo argumento quita solo espacios */
function btrim(text: string): string {
  return text.replace(/^ +| +$/g, '');
}

function between(text: string, min: number, max: number): boolean {
  const length = charLength(text);
  return length >= min && length <= max;
}

/**
 * Misma regla de public.quiz_question_valid (20261217000001_course_quizzes.sql). Devuelve el motivo o null si
 * la pregunta es válida
 */
export function questionInvalidReason(
  kind: string,
  options: PayloadOption[],
  correct: string[] | null,
): string | null {
  const ids: string[] = [];
  for (const option of options) {
    if (!/^[a-z0-9_]{1,20}$/.test(option.id)) return 'id de opción inválido';
    if (!between(btrim(option.text), 1, 600)) return 'texto de opción de 1 a 600 caracteres';
    if (ids.includes(option.id)) return 'ids de opción repetidos';
    ids.push(option.id);
  }
  const n = ids.length;
  if (kind === 'single' || kind === 'multiple') {
    if (n < 2 || n > 10) return 'debe tener de 2 a 10 opciones';
    if (correct === null) return 'sin correcta';
    if (correct.length < 1 || correct.length > n) return 'cantidad de correctas fuera de rango';
    if (kind === 'single' && correct.length !== 1) return 'una correcta exige exactamente una';
    const seen: string[] = [];
    for (const id of correct) {
      if (!ids.includes(id)) return 'correcta que no es una opción';
      if (seen.includes(id)) return 'correcta repetida';
      seen.push(id);
    }
    return null;
  }
  if (kind === 'true_false') {
    if (n !== 0) return 'verdadero o falso sin opciones guardadas';
    return correct !== null &&
      correct.length === 1 &&
      (correct[0] === 'true' || correct[0] === 'false')
      ? null
      : 'verdadero o falso debe ser ["true"] o ["false"]';
  }
  if (kind === 'fill_blank') {
    if (n !== 0) return 'completar sin opciones guardadas';
    if (correct === null) return null;
    if (correct.length < 1 || correct.length > 20) return 'de 1 a 20 respuestas aceptadas';
    if (correct.some((text) => !between(btrim(text), 1, 200))) {
      return 'respuesta aceptada de 1 a 200 caracteres';
    }
    return null;
  }
  return 'tipo desconocido';
}

function hasNul(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('\u0000');
  if (Array.isArray(value)) return value.some(hasNul);
  if (value !== null && typeof value === 'object') return Object.values(value).some(hasNul);
  return false;
}

export function validatePayload(payload: Payload): string[] {
  const errors: string[] = [];
  const add = (key: string, why: string): void => {
    errors.push(`${key}. ${why}`);
  };

  const { subject } = payload;
  if (!SLUG.test(subject.slug) || subject.slug.length > 80)
    add(subject.legacy_key, 'slug de materia');
  if (!between(btrim(subject.title), 1, 120)) add(subject.legacy_key, 'título de materia');
  if (subject.position < 0) add(subject.legacy_key, 'posición negativa');

  const blockKeys = new Set(payload.blocks.map((row) => row.legacy_key));
  const slugs = new Set<string>();
  for (const block of payload.blocks) {
    if (!SLUG.test(block.slug) || block.slug.length > 80) add(block.legacy_key, 'slug de bloque');
    if (slugs.has(block.slug)) add(block.legacy_key, 'slug de bloque repetido en la materia');
    slugs.add(block.slug);
    if (!between(btrim(block.title), 1, 120)) add(block.legacy_key, 'título de bloque');
    if (block.position < 0) add(block.legacy_key, 'posición negativa');
  }

  const lessonKeys = new Set(payload.lessons.map((row) => row.legacy_key));
  for (const lesson of payload.lessons) {
    if (lesson.block_key === null || !blockKeys.has(lesson.block_key)) {
      add(lesson.legacy_key, 'clase sin bloque de esta materia');
    }
    if (!between(btrim(lesson.title), 1, 160)) add(lesson.legacy_key, 'título de clase de 1 a 160');
    if (charLength(lesson.description) > 4000) add(lesson.legacy_key, 'descripción de más de 4000');
    if (lesson.duration_seconds !== null && lesson.duration_seconds < 0) {
      add(lesson.legacy_key, 'duración negativa');
    }
    if (lesson.position < 0) add(lesson.legacy_key, 'posición negativa');
  }

  const assetSlots = new Set<string>();
  for (const asset of payload.assets) {
    if (!lessonKeys.has(asset.lesson_key))
      add(asset.legacy_key, 'recurso de una clase que no entra');
    const slot = `${asset.lesson_key}|${asset.kind}|${asset.part}`;
    if (assetSlots.has(slot)) add(asset.legacy_key, 'parte repetida en la clase');
    assetSlots.add(slot);
    if (asset.part < 1 || asset.part > 20) add(asset.legacy_key, 'parte fuera de 1 a 20');
    if (charLength(asset.title) > 200) add(asset.legacy_key, 'título de recurso de más de 200');
    if (asset.duration_seconds !== null && asset.duration_seconds < 0) {
      add(asset.legacy_key, 'duración negativa');
    }
    if (!YOUTUBE_ID.test(asset.youtube_id)) add(asset.legacy_key, 'id de YouTube inválido');
  }

  const quizKeys = new Set(payload.quizzes.map((row) => row.legacy_key));
  for (const quiz of payload.quizzes) {
    if (!between(btrim(quiz.title), 1, 160))
      add(quiz.legacy_key, 'título de cuestionario de 1 a 160');
    if ((quiz.lesson_key === null) === (quiz.block_key === null)) {
      add(
        quiz.legacy_key,
        'el cuestionario debe ser de una clase o de un bloque, no de ambos ni de ninguno',
      );
    }
    if (quiz.lesson_key !== null && !lessonKeys.has(quiz.lesson_key)) {
      add(quiz.legacy_key, 'cuestionario de una clase que no entra');
    }
    if (quiz.block_key !== null && !blockKeys.has(quiz.block_key)) {
      add(quiz.legacy_key, 'cuestionario de un bloque que no entra');
    }
    if (
      quiz.time_limit_seconds !== null &&
      (quiz.time_limit_seconds < 60 || quiz.time_limit_seconds > 14400)
    ) {
      add(quiz.legacy_key, 'tiempo límite fuera de 60 a 14400 segundos');
    }
    if (quiz.position < 0) add(quiz.legacy_key, 'posición negativa');
  }

  for (const question of payload.questions) {
    if (!quizKeys.has(question.quiz_key))
      add(question.legacy_key, 'pregunta de un cuestionario que no entra');
    if (!between(btrim(question.prompt), 1, 4000))
      add(question.legacy_key, 'enunciado de 1 a 4000');
    if (charLength(question.explanation) > 4000)
      add(question.legacy_key, 'explicación de más de 4000');
    if (question.position < 0) add(question.legacy_key, 'posición negativa');
    const reason = questionInvalidReason(question.kind, question.options, question.correct);
    if (reason !== null) add(question.legacy_key, `quiz_question_valid. ${reason}`);
  }

  const keys = [
    ...payload.blocks.map((row) => row.legacy_key),
    ...payload.lessons.map((row) => row.legacy_key),
    ...payload.assets.map((row) => row.legacy_key),
    ...payload.quizzes.map((row) => row.legacy_key),
    ...payload.questions.map((row) => row.legacy_key),
  ];
  const seen = new Set<string>();
  for (const key of keys) {
    if (key.length < 1 || charLength(key) > 120)
      add(key.slice(0, 40), 'legacy_key de 1 a 120 caracteres');
    if (seen.has(key)) add(key, 'legacy_key repetida');
    seen.add(key);
  }
  if (charLength(subject.legacy_key) > 120)
    add(subject.legacy_key.slice(0, 40), 'legacy_key de más de 120');
  if (hasNul(payload)) errors.push('El documento trae un carácter nulo, que jsonb no acepta');
  return errors;
}

// ---------------------------------------------------------------------------------------------------
// SQL
// ---------------------------------------------------------------------------------------------------

/** Una etiqueta de dollar quoting tal que `$etiqueta` no aparece en el documento */
export function pickDollarTag(doc: string, base = DEFAULT_TAG): string {
  let tag = base;
  for (let n = 1; doc.includes(`$${tag}`); n += 1) tag = `${base}${n}`;
  return tag;
}

function sqlText(text: string): string {
  return `'${text.replace(/'/g, "''")}'`;
}

export interface SqlResult {
  sql: string;
  tag: string;
}

export function renderSql(
  payload: Payload,
  options: { rehearsal?: boolean; tag?: string } = {},
): SqlResult {
  const rehearsal = options.rehearsal === true;
  const doc = JSON.stringify(payload);
  const tag = pickDollarTag(doc, options.tag ?? DEFAULT_TAG);
  const quote = `$${tag}$`;
  const key = sqlText(payload.subject.legacy_key);
  const title = payload.subject.title.replace(/[\r\n]+/g, ' ');
  const scope = `from public.blocks b join public.subjects s on s.id = b.subject_id`;
  const lessonScope = `public.lessons l join public.blocks b on b.id = l.block_id join public.subjects s on s.id = b.subject_id`;

  const sql = `-- Carga real de ${title} desde la corrida en seco de M1. Generado por legacy-load.ts
-- Se puede repetir. Todo entra con su legacy_key y lo que ya existe no se toca.
begin;
create temporary table m1_payload on commit drop as select ${quote}${doc}${quote}::jsonb as doc;

insert into public.subjects (slug, title, status, position, legacy_key)
select s.slug, s.title, s.status, s.position, s.legacy_key
  from m1_payload, jsonb_to_record(doc -> 'subject')
    as s (slug text, title text, status text, position int, legacy_key text)
on conflict (legacy_key) do nothing;

insert into public.blocks (subject_id, slug, title, status, position, legacy_key)
select (select id from public.subjects where legacy_key = doc -> 'subject' ->> 'legacy_key'),
       b.slug, b.title, b.status, b.position, b.legacy_key
  from m1_payload, jsonb_to_recordset(doc -> 'blocks')
    as b (slug text, title text, status text, position int, legacy_key text)
on conflict (legacy_key) do nothing;

insert into public.lessons (block_id, title, description, duration_seconds, position, status, legacy_key)
select k.id, l.title, l.description, l.duration_seconds, l.position, l.status, l.legacy_key
  from m1_payload, jsonb_to_recordset(doc -> 'lessons')
    as l (block_key text, title text, description text, duration_seconds int, position int, status text, legacy_key text)
  join public.blocks k on k.legacy_key = l.block_key
on conflict (legacy_key) do nothing;

insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, youtube_id, legacy_key)
select k.id, a.kind, a.part, a.title, a.duration_seconds, a.youtube_id, a.legacy_key
  from m1_payload, jsonb_to_recordset(doc -> 'assets')
    as a (lesson_key text, kind text, part int, title text, duration_seconds int, youtube_id text, legacy_key text)
  join public.lessons k on k.legacy_key = a.lesson_key
on conflict (legacy_key) do nothing;

insert into public.quizzes (lesson_id, block_id, title, status, time_limit_seconds, position, legacy_key)
select (select id from public.lessons where legacy_key = q.lesson_key),
       (select id from public.blocks where legacy_key = q.block_key),
       q.title, q.status, q.time_limit_seconds, q.position, q.legacy_key
  from m1_payload, jsonb_to_recordset(doc -> 'quizzes')
    as q (lesson_key text, block_key text, title text, status text, time_limit_seconds int, position int, legacy_key text)
on conflict (legacy_key) do nothing;

insert into public.quiz_questions (quiz_id, position, kind, prompt, options, correct, explanation, legacy_key)
select k.id, x.position, x.kind, x.prompt, x.options, nullif(x.correct, 'null'::jsonb), x.explanation, x.legacy_key
  from m1_payload, jsonb_to_recordset(doc -> 'questions')
    as x (quiz_key text, position int, kind text, prompt text, options jsonb, correct jsonb, explanation text, legacy_key text)
  join public.quizzes k on k.legacy_key = x.quiz_key
on conflict (legacy_key) do nothing;

-- Un producto visible a ${ACCESS_MONTHS} meses por la materia, por bloque y por clase publicada. Sin precio
insert into public.products (kind, subject_id, access_months, visible)
select 'subject', s.id, ${ACCESS_MONTHS}, true from public.subjects s, m1_payload
 where s.legacy_key = doc -> 'subject' ->> 'legacy_key'
   and not exists (select 1 from public.products p where p.subject_id = s.id);
insert into public.products (kind, block_id, access_months, visible)
select 'block', b.id, ${ACCESS_MONTHS}, true
  from public.blocks b
  join public.subjects s on s.id = b.subject_id, m1_payload
 where s.legacy_key = doc -> 'subject' ->> 'legacy_key' and b.status = 'published'
   and not exists (select 1 from public.products p where p.block_id = b.id);
insert into public.products (kind, lesson_id, access_months, visible)
select 'lesson', l.id, ${ACCESS_MONTHS}, true
  from public.lessons l
  join public.blocks b on b.id = l.block_id
  join public.subjects s on s.id = b.subject_id, m1_payload
 where s.legacy_key = doc -> 'subject' ->> 'legacy_key' and l.status = 'published'
   and not exists (select 1 from public.products p where p.lesson_id = l.id);

${rehearsal ? '' : 'commit;'}

select
  (select count(*) ${scope} where s.legacy_key = ${key}) as bloques,
  (select count(*) from ${lessonScope} where s.legacy_key = ${key}) as clases,
  (select count(*) from public.lesson_assets a join public.lessons l on l.id = a.lesson_id join public.blocks b on b.id = l.block_id join public.subjects s on s.id = b.subject_id where s.legacy_key = ${key}) as videos,
  (select count(*) from public.quizzes q join public.lessons l on l.id = q.lesson_id join public.blocks b on b.id = l.block_id join public.subjects s on s.id = b.subject_id where s.legacy_key = ${key}) as cuestionarios,
  (select coalesce(sum(q.question_count), 0) from public.quizzes q join public.lessons l on l.id = q.lesson_id join public.blocks b on b.id = l.block_id join public.subjects s on s.id = b.subject_id where s.legacy_key = ${key}) as preguntas,
  (select count(*) from public.products) as productos_en_total,
  (select count(*) from public.product_prices) as precios;
${rehearsal ? 'rollback;' : ''}
`;
  return { sql, tag };
}

// ---------------------------------------------------------------------------------------------------
// Resumen. Conteos y motivos, nunca el contenido de las preguntas
// ---------------------------------------------------------------------------------------------------

export function summarize(
  payload: Payload,
  report: BuildReport,
  info: { rehearsal: boolean; bytes: number; tag: string },
): string {
  const lines = [
    `Materia ${payload.subject.legacy_key}${info.rehearsal ? ' (ensayo, termina en rollback)' : ''}`,
    `Bloques ${payload.blocks.length}, clases ${payload.lessons.length}, recursos ${payload.assets.length}, ` +
      `cuestionarios ${payload.quizzes.length}, preguntas ${payload.questions.length}` +
      (info.rehearsal ? '' : ` de ${report.questionsTotal}`),
    `Clases publicadas ${payload.lessons.filter((row) => row.status === 'published').length}, ` +
      `escondidas ${payload.lessons.filter((row) => row.status === 'hidden').length}`,
    `Clases sin recurso cargable, entran escondidas (${report.hiddenNoAsset.length})` +
      (report.hiddenNoAsset.length > 0 ? `. ${report.hiddenNoAsset.join(', ')}` : ''),
    `Recursos que no entran (${report.skippedAssets.length})` +
      (report.skippedAssets.length > 0
        ? `. ${report.skippedAssets.map((row) => `${row.key} ${row.kind} ${row.reason}`).join('; ')}`
        : ''),
    `Preguntas que no entran (${report.skippedQuestions.length})` +
      (report.skippedQuestions.length > 0
        ? `. ${report.skippedQuestions.map((row) => `${row.key} ${row.reason}`).join('; ')}`
        : ''),
    `Clases pendientes de ubicar que siguen sin materia ${report.unplacedHeld}`,
    `Etiqueta de dollar quoting $${info.tag}$, ${info.bytes} bytes`,
  ];
  return lines.join('\n');
}
