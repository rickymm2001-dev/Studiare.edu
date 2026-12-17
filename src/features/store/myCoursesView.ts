// Cuentas puras de Mis cursos. La fecha que se muestra de una materia o bloque es la más próxima a vencer, para que
// el alumno no se entere tarde de que una clase ya se le acabó. Y la clase a la que sigue «Continuar donde te quedaste»
import type { MyBlock, MyLesson, MySubject } from '@/data/catalog/myCourses';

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

/** La primera clase, en el orden de Mis cursos, cuyo avance es menor a 100 %. Sin dato de avance cuenta como pendiente */
export function firstUnfinishedLesson(subjects: readonly MySubject[]): MyLesson | null {
  for (const subject of subjects) {
    for (const block of subject.blocks) {
      for (const lesson of block.lessons) {
        if (lesson.watchedPercent === null || Math.round(lesson.watchedPercent) < 100) {
          return lesson;
        }
      }
    }
  }
  return null;
}

/** Todas las clases que el alumno tiene de una materia, en el orden del catálogo */
export const subjectLessons = (subject: MySubject): MyLesson[] =>
  subject.blocks.flatMap((block) => block.lessons);

const seen = (lesson: MyLesson): number =>
  lesson.watchedPercent === null ? 0 : Math.min(Math.max(lesson.watchedPercent, 0), 100);

/**
 * Cuánto lleva del curso, de 0 a 100 (lámina 10). Suma lo visto de cada clase que tiene y lo reparte entre todas las
 * clases del curso. total es el número de clases publicadas del curso. Si no se sabe, o es menor a las que tiene,
 * cuenta solo las que tiene
 */
export function courseProgress(subject: MySubject, total: number | null): number {
  const lessons = subjectLessons(subject);
  const all = Math.max(total ?? 0, lessons.length);
  if (all === 0) return 0;
  return Math.round(lessons.reduce((sum, lesson) => sum + seen(lesson), 0) / all);
}

/** La clase a la que lleva «Continúa donde te quedaste» en un curso. Si ya las vio todas, la primera */
export function continueLessonOf(subject: MySubject): MyLesson | null {
  return firstUnfinishedLesson([subject]) ?? subjectLessons(subject)[0] ?? null;
}

/** El bloque de una clase dentro de su materia */
export function blockOfLesson(subject: MySubject, lessonId: string): MyBlock | null {
  return subject.blocks.find((block) => block.lessons.some((one) => one.id === lessonId)) ?? null;
}
