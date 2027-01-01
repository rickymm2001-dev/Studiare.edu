// Cuentas puras del tablero del alumno en Inicio (pregrado). Reutilizan la lógica de Mis cursos (la clase en que
// va, los vencimientos), sin duplicarla
import type { MyBlock, MyLesson, MySubject } from '@/data/catalog/myCourses';
import type { CalendarDate } from '@/data/catalog/studentDates';
import { isExamKind } from '@/data/schemas/studentDates';
import { isLessonDone } from '@/engines/lessonCompletion';
import { daysBetween } from '@/engines/studyDay';
import { nextLessonToWatch, subjectFirstEnd, subjectLessons } from '@/features/store/myCoursesView';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { subjectTone, type SubjectTone } from '@/ui/tones';

/** Cuántos cursos salen en Inicio y cuántas fechas en Lo que sigue. Los demás están en Mis cursos y en el Calendario */
export const HOME_CLASSES_LIMIT = 2;
export const HOME_DATES_LIMIT = 5;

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
 * la siguiente sin terminar después de ella en el orden de Mis cursos. Si no hay o no la tiene, la que lleva a
 * medias y, sin ninguna, la primera sin empezar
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
  return nextLessonToWatch(subjects);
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

export interface HomeClass extends ContinueTarget {
  /** La clase sin terminar que sigue después de ella en el mismo curso, o null */
  after: MyLesson | null;
}

/** La siguiente clase sin terminar del curso después de la que se muestra */
function lessonAfter(subject: MySubject, lesson: MyLesson): MyLesson | null {
  const lessons = subjectLessons(subject);
  const at = lessons.findIndex((entry) => entry.id === lesson.id);
  return lessons.slice(at + 1).find((entry) => !isSeen(entry)) ?? null;
}

/**
 * Las clases de Tus clases, una por curso. Primero la de Continuar y después la que sigue en cada uno de
 * los demás cursos, en el orden de Mis cursos. Un curso terminado no sale
 */
export function homeClasses(
  subjects: readonly MySubject[],
  lastLessonId?: string | null,
  limit = HOME_CLASSES_LIMIT,
): HomeClass[] {
  const first = continueView(subjects, lastLessonId);
  if (first.kind !== 'lesson') return [];
  const targets: ContinueTarget[] = [first];
  for (const subject of subjects) {
    if (subject.id === first.subject.id) continue;
    const lesson = nextLessonToWatch([subject]);
    const block = lesson ? subject.blocks.find((entry) => entry.lessons.includes(lesson)) : null;
    if (lesson && block) targets.push({ lesson, block, subject });
  }
  return targets.slice(0, limit).map(({ lesson, block, subject }) => ({
    lesson,
    block,
    subject,
    after: lessonAfter(subject, lesson),
  }));
}

export interface HomeDate {
  id: string;
  /** own la anotó el alumno en su Calendario. expiry es el día en que vence su acceso a un curso */
  kind: 'own' | 'expiry';
  /** AAAA-MM-DD */
  day: string;
  /** Cuántos días faltan desde hoy. 0 es hoy */
  days: number;
  title: string;
  /** Lo que escribió el alumno, o null */
  note: string | null;
  /** La dirección del curso que vence, o null */
  slug: string | null;
  /** El tono de su materia, el mismo de sus demás tarjetas. Grafito si no es de ninguna */
  tone: SubjectTone;
  /** Es un parcial, un ordinario o un extraordinario, para poder contar los días que faltan */
  exam: boolean;
}

/** El día del vencimiento en la hora de este equipo, la misma con la que Mis cursos escribe la fecha */
const localDay = (iso: string): string => {
  const date = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/**
 * Las próximas fechas del alumno, de la más cercana a la más lejana. Las que anotó en su Calendario y el vencimiento
 * de cada curso, que es el primero de sus clases, como en Mis cursos. Lo que ya pasó y los pendientes hechos no salen
 */
export function homeDates(
  own: readonly CalendarDate[],
  subjects: readonly MySubject[],
  today: string,
  now: Date,
  limit = HOME_DATES_LIMIT,
): HomeDate[] {
  const slugOf = new Map(subjects.map((subject) => [subject.id, subject.slug]));
  const rows: Omit<HomeDate, 'days'>[] = own
    .filter((date) => date.day >= today && date.doneAt === null)
    .map((date) => ({
      id: date.id,
      kind: 'own',
      day: date.day,
      // Con el título que le puso, y si no le puso, por su tipo y su materia
      title:
        date.title.trim() === ''
          ? studentDatesText.dateTitle(date.kind, date.subjectTitle)
          : date.title.trim(),
      note: date.note === '' ? null : date.note,
      slug: null,
      // De una materia que no tiene, el tono sale de su id, y sigue siendo siempre el mismo
      tone: subjectTone(
        date.subjectId === null ? null : (slugOf.get(date.subjectId) ?? date.subjectId),
      ),
      exam: isExamKind(date.kind),
    }));
  for (const subject of subjects) {
    if (subjectLessons(subject).length === 0) continue;
    const end = subjectFirstEnd(subject);
    if (Date.parse(end) < now.getTime()) continue;
    rows.push({
      id: `vence-${subject.id}`,
      kind: 'expiry',
      day: localDay(end),
      title: subject.title,
      note: null,
      slug: subject.slug,
      tone: subjectTone(subject.slug),
      exam: false,
    });
  }
  return rows
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(0, limit)
    .map((row) => ({ ...row, days: Math.max(daysBetween(today, row.day), 0) }));
}

/** Los cursos distintos de los apuntes del alumno. Un apunte sin materia no suma ninguna */
export function countSubjects(
  outlines: readonly { subject?: { kind: string; name?: string; branch?: string } | null }[],
): number {
  const names = outlines.flatMap(({ subject }) => {
    const name = subject?.name ?? subject?.branch;
    return name ? [name.trim().toLocaleLowerCase('es-MX')] : [];
  });
  return new Set(names).size;
}
