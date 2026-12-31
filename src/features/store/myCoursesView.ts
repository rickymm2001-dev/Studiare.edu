// Cuentas puras de Mis cursos. La fecha que se muestra de una materia o bloque es la más próxima a vencer, para que
// el alumno no se entere tarde de que una clase ya se le acabó. Y la clase a la que sigue «Continuar donde te quedaste».
// Cuándo una clase está terminada lo dice un solo lugar, src/engines/lessonCompletion.ts
import type {
  ExpiredAccess,
  ExpiredAccessState,
  MyBlock,
  MyLesson,
  MySubject,
} from '@/data/catalog/myCourses';
import type { QuizGradeItem } from '@/data/catalog/quizzes';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import {
  isLessonDone,
  lessonProgressPercent,
  resolveWatchedPercent,
} from '@/engines/lessonCompletion';

const pick = (dates: readonly string[], sooner: boolean): string =>
  dates.reduce((best, date) =>
    Date.parse(date) < Date.parse(best) === sooner && Date.parse(date) !== Date.parse(best)
      ? date
      : best,
  );

/** El primer vencimiento de un bloque, el más próximo entre sus clases */
export const blockFirstEnd = (block: MyBlock): string =>
  pick(
    block.lessons.map((lesson) => lesson.endsAt),
    true,
  );

/** El primer vencimiento de una materia, el más próximo entre todas sus clases */
export const subjectFirstEnd = (subject: MySubject): string =>
  pick(subject.blocks.map(blockFirstEnd), true);

/** El último vencimiento de una materia. Sirve para saber si todas vencen el mismo día */
export const subjectLastEnd = (subject: MySubject): string =>
  pick(
    subject.blocks.flatMap((block) => block.lessons.map((lesson) => lesson.endsAt)),
    false,
  );

/** Si las clases de la materia vencen en fechas distintas */
export const endsVary = (subject: MySubject): boolean =>
  Date.parse(subjectFirstEnd(subject)) !== Date.parse(subjectLastEnd(subject));

/**
 * La primera clase, en el orden de Mis cursos, que no está terminada (vista al umbral o marcada a mano). Sin dato de
 * avance cuenta como pendiente
 */
export function firstUnfinishedLesson(subjects: readonly MySubject[]): MyLesson | null {
  for (const subject of subjects) {
    for (const block of subject.blocks) {
      for (const lesson of block.lessons) {
        if (!isLessonDone(lesson)) return lesson;
      }
    }
  }
  return null;
}

/**
 * Las mismas materias con el avance que se muestra. Es lo que guardó el servidor, y lo que guardó este dispositivo
 * (local, de 0 a 100 por clase) lo completa donde el servidor tiene menos o no tiene nada (resolveWatchedPercent).
 * Sin nada local devuelve lo mismo que recibió
 */
export function withLocalProgress(
  subjects: readonly MySubject[],
  local: ReadonlyMap<string, number>,
): readonly MySubject[] {
  if (local.size === 0) return subjects;
  const resolved = (lesson: MyLesson): number | null =>
    resolveWatchedPercent(lesson.watchedPercent, local.get(lesson.id));
  const changes = (lesson: MyLesson): boolean => resolved(lesson) !== lesson.watchedPercent;
  if (!subjects.some((subject) => subject.blocks.some((block) => block.lessons.some(changes)))) {
    return subjects;
  }
  return subjects.map((subject) => ({
    ...subject,
    blocks: subject.blocks.map((block) => ({
      ...block,
      lessons: block.lessons.map((lesson) =>
        changes(lesson) ? { ...lesson, watchedPercent: resolved(lesson) } : lesson,
      ),
    })),
  }));
}

/** Los ids de todas las clases, en el orden de Mis cursos */
export const lessonIdsOf = (subjects: readonly MySubject[]): string[] =>
  subjects.flatMap((subject) =>
    subject.blocks.flatMap((block) => block.lessons.map((lesson) => lesson.id)),
  );

/** Todas las clases que el alumno tiene de una materia, en el orden del catálogo */
export const subjectLessons = (subject: MySubject): MyLesson[] =>
  subject.blocks.flatMap((block) => block.lessons);

/**
 * Cuánto lleva de lo que tiene del curso, de 0 a 100 (lámina 10). Suma lo visto de cada clase que tiene y lo reparte
 * entre esas mismas clases. Una clase marcada a mano cuenta completa. Antes se repartía entre todas las clases
 * publicadas, y quien compraba una sola unidad nunca llegaba al 100 %. Si tiene el curso entero da lo mismo. Si
 * tiene una parte, progressScope dice que el número es de lo comprado
 */
export function courseProgress(subject: MySubject): number {
  const lessons = subjectLessons(subject);
  if (lessons.length === 0) return 0;
  return Math.round(
    lessons.reduce((sum, lesson) => sum + lessonProgressPercent(lesson), 0) / lessons.length,
  );
}

/**
 * De qué es el avance de courseProgress. course si tiene todas las clases publicadas del curso. owned si tiene solo
 * una parte, o si no se sabe cuántas tiene el curso (total null, sin catálogo), porque entonces lo único seguro es
 * que el número cuenta lo que compró
 */
export function progressScope(subject: MySubject, total: number | null): 'course' | 'owned' {
  return total !== null && subjectLessons(subject).length >= total ? 'course' : 'owned';
}

/**
 * Cuántas clases publicadas tiene cada curso según el catálogo, por id del curso. Es el total que usa progressScope
 * en Mis cursos y en el Inicio, y el de «Tienes acceso a 2 de 4 clases». Sin catálogo queda vacío y no se sabe si el
 * alumno tiene el curso entero
 */
export function catalogLessonTotals(catalog: StoreCatalog | null): Map<string, number> {
  return new Map(
    (catalog?.subjects ?? []).map((subject) => [
      subject.id,
      subject.blocks.reduce((sum, block) => sum + block.lessons.length, 0),
    ]),
  );
}

/** La clase a la que lleva «Continúa donde te quedaste» en un curso. Si ya las vio todas, la primera */
export function continueLessonOf(subject: MySubject): MyLesson | null {
  return firstUnfinishedLesson([subject]) ?? subjectLessons(subject)[0] ?? null;
}

/** El bloque de una clase dentro de su materia */
export function blockOfLesson(subject: MySubject, lessonId: string): MyBlock | null {
  return subject.blocks.find((block) => block.lessons.some((one) => one.id === lessonId)) ?? null;
}

/**
 * Si el alumno tiene todas las clases publicadas de la unidad. Es lo que pide el servidor para simular un parcial
 * (partial_exam_can_take). Sin catálogo no se sabe, y entonces cuenta como que no
 */
export function ownsWholeUnit(block: MyBlock, catalog: StoreCatalog | null): boolean {
  const listed = catalog?.subjects
    .flatMap((subject) => subject.blocks)
    .find((one) => one.id === block.id);
  if (!listed || listed.lessons.length === 0) return false;
  const mine = new Set(block.lessons.map((lesson) => lesson.id));
  return listed.lessons.every((lesson) => mine.has(lesson.id));
}

/**
 * La unidad que ofrece Simular un parcial en la tarjeta de un curso. La de la clase en que va si la tiene completa,
 * y si no, la primera que tenga completa. null si no tiene ninguna entera, porque el servidor rechazaría el intento
 */
export function examUnitOf(subject: MySubject, catalog: StoreCatalog | null): MyBlock | null {
  const next = continueLessonOf(subject);
  const current = next ? blockOfLesson(subject, next.id) : null;
  if (current && ownsWholeUnit(current, catalog)) return current;
  return subject.blocks.find((block) => ownsWholeUnit(block, catalog)) ?? null;
}

/** Un renglón de la sección Vencidos de Mis cursos */
export interface ExpiredRow {
  key: string;
  /** Qué era. Un curso completo, una unidad o una clase */
  kind: 'course' | 'unit' | 'lesson';
  title: string;
  /** El curso al que pertenece */
  courseTitle: string;
  courseSlug: string;
  endedAt: string;
  state: ExpiredAccessState;
  /** El curso sigue a la venta y su página existe */
  listed: boolean;
  /** Se ofrece Volver a comprar. Solo lo que venció por su fecha. Lo devuelto y lo retirado nunca */
  canRebuy: boolean;
}

const KIND_OF = { subject: 'course', block: 'unit', lesson: 'lesson' } as const;

/** Si un acceso más amplio, del mismo curso, ya cuenta lo mismo que este. Así no sale la clase y además su curso */
function coveredBy(narrow: ExpiredAccess, wide: ExpiredAccess): boolean {
  if (wide === narrow || wide.subjectId !== narrow.subjectId) return false;
  const wider =
    (wide.scope === 'subject' && narrow.scope !== 'subject') ||
    (wide.scope === 'block' && narrow.scope === 'lesson' && wide.blockId === narrow.blockId);
  if (!wider) return false;
  // Solo si terminó igual o después y dice lo mismo, o venció por su fecha
  return (
    Date.parse(wide.endedAt) >= Date.parse(narrow.endedAt) &&
    (wide.state === narrow.state || wide.state === 'expired')
  );
}

/**
 * Los renglones de Vencidos, lo más reciente primero. El servidor ya quita lo que hoy vuelve a estar cubierto. Aquí
 * se quita la clase o la unidad cuyo curso completo también venció, y se decide si se ofrece volver a comprar
 */
export function expiredRows(expired: readonly ExpiredAccess[]): ExpiredRow[] {
  return expired
    .filter((entry) => !expired.some((other) => coveredBy(entry, other)))
    .map((entry) => ({
      key: `${entry.scope}:${entry.lessonId ?? entry.blockId ?? entry.subjectId}`,
      kind: KIND_OF[entry.scope],
      title:
        (entry.scope === 'lesson'
          ? entry.lessonTitle
          : entry.scope === 'block'
            ? entry.blockTitle
            : null) ?? entry.subjectTitle,
      courseTitle: entry.subjectTitle,
      courseSlug: entry.subjectSlug,
      endedAt: entry.endedAt,
      state: entry.state,
      listed: entry.listed,
      canRebuy: entry.state === 'expired' && entry.listed,
    }))
    .sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt));
}

/** En qué minuto va una clase y cuántos dura. Null si no se sabe cuánto dura o si no la ha empezado */
export function lessonMinutes(lesson: MyLesson): { minute: number; total: number } | null {
  const percent = lessonProgressPercent(lesson);
  if (lesson.durationSeconds === null || lesson.durationSeconds <= 0 || percent <= 0) return null;
  const total = Math.max(1, Math.round(lesson.durationSeconds / 60));
  const minute = Math.floor((lesson.durationSeconds * percent) / 100 / 60);
  return { minute: Math.min(Math.max(minute, 1), total), total };
}

/** Cómo va una clase. A medias, sin empezar o terminada */
export type LessonStage = 'started' | 'new' | 'done';

export const lessonStage = (lesson: MyLesson): LessonStage =>
  isLessonDone(lesson) ? 'done' : lessonProgressPercent(lesson) > 0 ? 'started' : 'new';

/** Un renglón de la tabla Tus clases */
export interface LessonRow {
  lesson: MyLesson;
  subject: Pick<MySubject, 'id' | 'slug' | 'title'>;
  block: Pick<MyBlock, 'id' | 'title'>;
  stage: LessonStage;
}

const STAGE_ORDER: Record<LessonStage, number> = { started: 0, new: 1, done: 2 };
const lastWatched = (row: LessonRow): number => Date.parse(row.lesson.lastWatchedAt ?? '') || 0;

/**
 * Las clases de todos los cursos en una sola lista. Primero las que lleva a medias, la que vio más reciente arriba,
 * luego las que no ha empezado y al final las terminadas. Dentro de cada grupo queda el orden de Mis cursos
 */
export function lessonRows(subjects: readonly MySubject[]): LessonRow[] {
  return subjects
    .flatMap((subject) =>
      subject.blocks.flatMap((block) =>
        block.lessons.map((lesson) => ({ lesson, subject, block, stage: lessonStage(lesson) })),
      ),
    )
    .sort(
      (a, b) =>
        STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] ||
        (a.stage === 'started' ? lastWatched(b) - lastWatched(a) : 0),
    );
}

/** Los ids de las unidades que tienen al menos una clase del alumno */
export const unitIdsOf = (subjects: readonly MySubject[]): string[] =>
  subjects.flatMap((subject) =>
    subject.blocks.filter((block) => block.lessons.length > 0).map((block) => block.id),
  );

/**
 * Los cuestionarios de cada unidad, por id de unidad. Null si esa unidad no se pudo leer. La lista entera es null
 * mientras carga
 */
export type UnitQuizzes = ReadonlyMap<string, readonly QuizGradeItem[] | null>;

/** Lo que dice la columna Cuestionario de una clase */
export type LessonQuizCell =
  | { kind: 'loading' }
  /** No se pudo leer. No se dice que no hay cuestionario, porque no se sabe */
  | { kind: 'unknown' }
  | { kind: 'none' }
  | { kind: 'pending'; quizId: string; title: string }
  | { kind: 'best'; score: number | null }
  | { kind: 'several'; count: number };

/**
 * El cuestionario de una clase. Si le falta alguno por contestar, ese. Si ya contestó el único que tiene, su mejor
 * resultado. Con varios contestados, cuántos son. Solo cuentan los de la clase, no los de toda la unidad
 */
export function lessonQuizCell(
  units: UnitQuizzes | null,
  blockId: string,
  lessonId: string,
): LessonQuizCell {
  if (units === null) return { kind: 'loading' };
  const quizzes = units.get(blockId);
  if (!quizzes) return { kind: 'unknown' };
  const own = quizzes.filter((quiz) => quiz.scope === 'lesson' && quiz.lessonId === lessonId);
  const pending = own.find((quiz) => quiz.attemptCount === 0 && quiz.canOpen);
  if (pending) return { kind: 'pending', quizId: pending.id, title: pending.title };
  const taken = own.filter((quiz) => quiz.attemptCount > 0);
  const [only] = taken;
  if (!only) return { kind: 'none' };
  return taken.length === 1
    ? { kind: 'best', score: only.bestScore === null ? null : Math.round(only.bestScore) }
    : { kind: 'several', count: taken.length };
}
