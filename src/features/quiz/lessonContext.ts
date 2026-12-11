// El contexto de la clase viaja de LessonQuizSlot a QuizScreen en el estado de la ruta. Se lee con cuidado,
// porque el estado puede venir de cualquier parte, y solo vale si es de la misma clase que dice ?clase=
import type { LessonContext } from '@/data/usecases/lessonStudy';

const FIELDS = ['lessonId', 'blockId', 'courseTitle', 'lessonTitle', 'subjectName'] as const;

export function lessonContextState(context: LessonContext): { lessonContext: LessonContext } {
  return { lessonContext: context };
}

export function lessonContextFromState(
  state: unknown,
  lessonId: string | null,
): LessonContext | null {
  if (lessonId === null || typeof state !== 'object' || state === null) return null;
  const raw: unknown = (state as { lessonContext?: unknown }).lessonContext;
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  for (const field of FIELDS) {
    if (typeof record[field] !== 'string' || record[field] === '') return null;
  }
  const context = record as unknown as LessonContext;
  if (context.lessonId !== lessonId) return null;
  return {
    lessonId: context.lessonId,
    blockId: context.blockId,
    courseTitle: context.courseTitle,
    lessonTitle: context.lessonTitle,
    subjectName: context.subjectName,
  };
}
