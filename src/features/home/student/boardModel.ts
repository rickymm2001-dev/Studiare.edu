// Cuentas puras del tablero del alumno en Inicio (pregrado). Reutilizan la lógica de Mis cursos (la clase en que
// va, los vencimientos) y el modelo del catálogo (los cursos y su orden), sin duplicarlos
import { coveringAccess } from '@/data/catalog/coverage';
import type { AccessEntry, MyBlock, MyLesson, MySubject } from '@/data/catalog/myCourses';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import { isLessonDone } from '@/engines/lessonCompletion';
import type { NextUpExpiry, NextUpLesson } from '@/engines/nextUp';
import { listCourses, type Course } from '@/features/catalog/model';
import { daysLeft } from '@/features/store/expiry';
import {
  continueLessonOf,
  courseProgress,
  firstUnfinishedLesson,
  subjectFirstEnd,
  subjectLessons,
} from '@/features/store/myCoursesView';

/** Cuántos cursos se listan en Mis cursos y en Recomendados */
export const HOME_COURSES_LIMIT = 4;
export const HOME_RECOMMENDED_LIMIT = 3;

/** Una clase terminada. Es la misma regla del temario y de Mis cursos (src/engines/lessonCompletion.ts) */
export const isSeen = (lesson: MyLesson): boolean => isLessonDone(lesson);

/**
 * La clase en la que el servidor recibió el aviso más reciente del reproductor. Sirve cuando este dispositivo no
 * recuerda cuál fue la última clase abierta, por ejemplo al entrar desde otro. null si no hay ningún aviso
 */
export function latestWatchedLessonId(subjects: readonly MySubject[]): string | null {
  let best: { id: string; at: number } | null = null;
  for (const subject of subjects) {
    for (const block of subject.blocks) {
      for (const lesson of block.lessons) {
        const at = lesson.lastWatchedAt ? Date.parse(lesson.lastWatchedAt) : Number.NaN;
        if (Number.isFinite(at) && (best === null || at > best.at)) best = { id: lesson.id, at };
      }
    }
  }
  return best?.id ?? null;
}

export interface ContinueTarget {
  lesson: MyLesson;
  block: MyBlock;
  subject: MySubject;
}

export type ContinueView =
  { kind: 'empty' } | { kind: 'done' } | ({ kind: 'lesson' } & ContinueTarget);

/**
 * La clase de Continuar. Con la última clase que abrió el alumno y sin terminar, esa. La última es la que recuerda
 * este dispositivo y, si no recuerda ninguna, la del aviso más reciente que guardó el servidor. Si ya la terminó,
 * la siguiente sin terminar después de ella en el orden de Mis cursos. Si no hay o no la tiene, la primera sin
 * terminar de siempre
 */
function pickContinueLesson(
  subjects: readonly MySubject[],
  localLastLessonId: string | null | undefined,
): MyLesson | null {
  const lastLessonId = localLastLessonId ?? latestWatchedLessonId(subjects);
  if (lastLessonId) {
    const ordered = subjects.flatMap((subject) => subject.blocks.flatMap((block) => block.lessons));
    const at = ordered.findIndex((lesson) => lesson.id === lastLessonId);
    const last = ordered[at];
    if (last) {
      if (!isSeen(last)) return last;
      const after = ordered.slice(at + 1).find((lesson) => !isSeen(lesson));
      if (after) return after;
    }
  }
  return firstUnfinishedLesson(subjects);
}

/** Con qué clase sigue el alumno. Vacío sin clases, terminado si ya vio todas */
export function continueView(
  subjects: readonly MySubject[],
  lastLessonId?: string | null,
): ContinueView {
  const lesson = pickContinueLesson(subjects, lastLessonId);
  if (lesson === null) {
    const any = subjects.some((subject) =>
      subject.blocks.some((block) => block.lessons.length > 0),
    );
    return any ? { kind: 'done' } : { kind: 'empty' };
  }
  for (const subject of subjects) {
    for (const block of subject.blocks) {
      if (block.lessons.includes(lesson)) return { kind: 'lesson', lesson, block, subject };
    }
  }
  return { kind: 'empty' };
}

/** Todas las clases en el orden de Mis cursos, para lo que sigue */
export function flattenLessons(subjects: readonly MySubject[]): NextUpLesson[] {
  return subjects.flatMap((subject) =>
    subject.blocks.flatMap((block) =>
      block.lessons.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        blockId: block.id,
        seen: isSeen(lesson),
      })),
    ),
  );
}

/** El vencimiento más próximo de cada materia, con los días que faltan */
export function expiriesOf(subjects: readonly MySubject[], now: Date): NextUpExpiry[] {
  return subjects
    .filter((subject) => subject.blocks.some((block) => block.lessons.length > 0))
    .map((subject) => ({ title: subject.title, days: daysLeft(subjectFirstEnd(subject), now) }));
}

/** El curso que vence primero, para el renglón de aviso del Inicio */
export interface SoonestExpiry {
  title: string;
  slug: string;
  /** Días que faltan, nunca menos de cero */
  days: number;
  /** Cuántos cursos más vencen dentro del plazo de aviso */
  others: number;
}

/**
 * El curso cuyo acceso vence primero dentro del plazo de aviso, o null si ninguno vence pronto. Usa la misma fecha que
 * Mis cursos, la más próxima entre las clases del curso
 */
export function soonestExpiry(
  subjects: readonly MySubject[],
  now: Date,
  warningDays: number,
): SoonestExpiry | null {
  const soon = subjects
    .filter((subject) => subject.blocks.some((block) => block.lessons.length > 0))
    .map((subject) => ({
      title: subject.title,
      slug: subject.slug,
      days: daysLeft(subjectFirstEnd(subject), now),
    }))
    .filter((entry) => entry.days <= warningDays)
    .sort((a, b) => a.days - b.days);
  const [first] = soon;
  if (!first) return null;
  return { ...first, days: Math.max(first.days, 0), others: soon.length - 1 };
}

export interface HomeCourse {
  /** El id del curso */
  id: string;
  title: string;
  /** Clases terminadas, de las que tiene */
  seen: number;
  /** Clases que tiene del curso. Pueden ser menos que las publicadas. Son la base del porcentaje */
  total: number;
  /** De 0 a 100. El mismo porcentaje de la tarjeta del curso en Mis cursos (courseProgress), de lo que tiene */
  percent: number;
  /** El catálogo dice que tiene solo una parte del curso, así que el avance es de lo que compró */
  partial: boolean;
  /** El primer enlace útil: su clase pendiente o la primera */
  lessonId: string;
}

const NO_TOTALS: ReadonlyMap<string, number> = new Map();

/**
 * Los cursos del alumno con su avance, uno por curso igual que en Mis cursos, con el de la clase actual primero.
 * Un curso con varias unidades es un solo renglón. El porcentaje se reparte entre las clases que tiene, como en Mis
 * cursos. totals trae cuántas clases publicadas tiene cada curso (catalogLessonTotals) y solo sirve para decir que el
 * avance es de lo comprado cuando tiene una parte. Sin ese dato no se dice nada
 */
export function homeCourses(
  subjects: readonly MySubject[],
  currentSubjectId: string | null,
  totals: ReadonlyMap<string, number> = NO_TOTALS,
): HomeCourse[] {
  const rows: HomeCourse[] = [];
  for (const subject of subjects) {
    const lessons = subjectLessons(subject);
    if (lessons.length === 0) continue;
    const published = totals.get(subject.id) ?? null;
    rows.push({
      id: subject.id,
      title: subject.title,
      seen: lessons.filter(isSeen).length,
      total: lessons.length,
      percent: courseProgress(subject),
      partial: published !== null && lessons.length < published,
      lessonId: continueLessonOf(subject)?.id ?? '',
    });
  }
  return rows.sort((a, b) => Number(b.id === currentSubjectId) - Number(a.id === currentSubjectId));
}

/**
 * Hasta tres cursos del catálogo que el alumno no tiene. Primero los de las materias que ya estudia, y dentro
 * de cada grupo el orden del catálogo. Solo entran los que se venden y tienen clases
 */
export function recommendedCourses(
  catalog: StoreCatalog,
  subjects: readonly MySubject[],
  access: readonly AccessEntry[],
  now: Date,
  limit = HOME_RECOMMENDED_LIMIT,
): Course[] {
  const studying = new Set(subjects.map((subject) => subject.id));
  const mine = new Set(subjects.flatMap((subject) => subject.blocks.map((block) => block.id)));
  const candidates = listCourses(catalog).filter(
    (course) =>
      course.block.offer !== null &&
      course.block.lessons.length > 0 &&
      !mine.has(course.block.id) &&
      coveringAccess(access, { subjectId: course.subject.id, blockId: course.block.id }, now) ===
        null,
  );
  const familiar = candidates.filter((course) => studying.has(course.subject.id));
  const others = candidates.filter((course) => !studying.has(course.subject.id));
  return [...familiar, ...others].slice(0, limit);
}
