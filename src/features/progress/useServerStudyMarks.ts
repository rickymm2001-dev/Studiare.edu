// Las clases vistas en otro dispositivo también cuentan para la racha. El servidor guarda, por clase, cuánto se vio
// y cuándo fue el último aviso (my_lesson_progress). Aquí se copia ese último aviso como marca de estudio de este
// dispositivo, una vez por pantalla. Solo se copia, nunca se cambia nada en el servidor. Si el servidor todavía no
// trae esa función, o no hay sesión, no pasa nada y la racha sigue con lo que sabe este dispositivo
import { useEffect } from 'react';
import { loadMyLessonProgress, type LessonProgressResult } from '@/data/catalog/lessonProgress';
import type { StudyMark } from '@/engines/streak';
import { cloudOrLoad } from '../store/loaders';
import { MIN_LESSON_SECONDS, recordStudyMarks } from './studyMarks';

export type LoadLessonProgressFn = () => Promise<LessonProgressResult>;

export const defaultLoadLessonProgress: LoadLessonProgressFn = async () => {
  const cloud = await cloudOrLoad();
  return cloud ? loadMyLessonProgress(cloud) : { ok: false, reason: 'failed' };
};

/** Las marcas de clase vista que salen del avance del servidor. Pide lo mismo que el reproductor para contar */
export function lessonMarksFromProgress(reply: LessonProgressResult): StudyMark[] {
  if (!reply.ok) return [];
  const marks: StudyMark[] = [];
  for (const entry of reply.progress.values()) {
    if (entry.lastWatchedAt === null || entry.watchedSeconds < MIN_LESSON_SECONDS) continue;
    const at = Date.parse(entry.lastWatchedAt);
    if (Number.isFinite(at)) marks.push({ kind: 'lesson', at });
  }
  return marks;
}

/** Con viewerId vacío no pregunta nada */
export function useServerStudyMarks(
  viewerId: string,
  load: LoadLessonProgressFn = defaultLoadLessonProgress,
): void {
  useEffect(() => {
    if (viewerId === '') return undefined;
    let alive = true;
    void load().then(
      (reply) => {
        if (alive) recordStudyMarks(viewerId, lessonMarksFromProgress(reply));
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [viewerId, load]);
}
