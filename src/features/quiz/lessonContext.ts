// El contexto de la clase viaja de LessonQuizSlot y de Mis calificaciones a QuizScreen en el estado de la ruta. Se lee
// con cuidado, porque el estado puede venir de cualquier parte, y solo vale si es de la misma clase que dice ?clase=.
// Cuando no viene, por un enlace directo o por una pantalla que no lo manda, se arma con la vitrina, que trae la
// clase con su unidad y su curso. Sin contexto las fallas del cuestionario no se vuelven tarjetas
import { useEffect, useState } from 'react';
import { findLesson, type StoreCatalog } from '@/data/catalog/storeCatalog';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import { defaultLoadCatalog, type LoadCatalog } from '@/features/store/loaders';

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

/**
 * El mismo contexto que arma la página de la clase, sacado de la vitrina. Los IDs y los títulos tienen que coincidir
 * con los de la clase, porque los mazos del alumno salen de ellos. null si la vitrina no trae esa clase
 */
export function lessonContextFromCatalog(
  catalog: StoreCatalog,
  lessonId: string,
): LessonContext | null {
  const found = findLesson(catalog, lessonId);
  if (!found) return null;
  const context: LessonContext = {
    lessonId,
    blockId: found.block.id,
    courseTitle: found.block.title,
    lessonTitle: found.lesson.title,
    subjectName: found.subject.title,
  };
  return FIELDS.every((field) => context[field] !== '') ? context : null;
}

/**
 * El contexto de la clase del cuestionario. Primero el que viene en el estado de la ruta. Si no viene y la dirección
 * dice de qué clase es, se busca en la vitrina. Mientras llega, o si no se encuentra, es null y todo sigue como antes
 */
export function useQuizLessonContext(
  state: unknown,
  lessonId: string | null,
  loadCatalog: LoadCatalog = defaultLoadCatalog,
): LessonContext | null {
  const fromState = lessonContextFromState(state, lessonId);
  const needsLookup = fromState === null && lessonId !== null;
  const [found, setFound] = useState<LessonContext | null>(null);
  useEffect(() => {
    if (!needsLookup) return;
    let alive = true;
    loadCatalog().then(
      (reply) => {
        if (alive && reply.ok) setFound(lessonContextFromCatalog(reply.catalog, lessonId));
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [needsLookup, lessonId, loadCatalog]);
  if (fromState) return fromState;
  return found !== null && found.lessonId === lessonId ? found : null;
}
