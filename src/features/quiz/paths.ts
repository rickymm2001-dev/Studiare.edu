// Dirección del reproductor de cuestionario, armada con la plantilla del carril de contenido
import { contentLaneText } from '@/i18n/lanes/content';

/** Con lessonId, el cuestionario sabe a qué clase volver (?clase=). Sin él, vuelve a Mis cursos */
export const quizPath = (quizId: string, lessonId?: string) => {
  const base = contentLaneText.paths.quiz.replace(':quizId', encodeURIComponent(quizId));
  return lessonId ? `${base}?clase=${encodeURIComponent(lessonId)}` : base;
};
