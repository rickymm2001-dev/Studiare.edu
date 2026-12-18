// Direcciones del reproductor de cuestionario y de Mis calificaciones, armadas con las plantillas del carril de contenido
import { contentLaneText } from '@/i18n/lanes/content';

/** Con lessonId, el cuestionario sabe a qué clase volver (?clase=). Sin él, vuelve a Mis cursos */
export const quizPath = (quizId: string, lessonId?: string) => {
  const base = contentLaneText.paths.quiz.replace(':quizId', encodeURIComponent(quizId));
  return lessonId ? `${base}?clase=${encodeURIComponent(lessonId)}` : base;
};

/** Mis calificaciones de un curso (un bloque). Con lessonId, la pantalla sabe a qué clase volver (?clase=) */
export const quizGradesPath = (blockId: string, lessonId?: string | null) => {
  const base = contentLaneText.paths.quizGrades.replace(':blockId', encodeURIComponent(blockId));
  return lessonId ? `${base}?clase=${encodeURIComponent(lessonId)}` : base;
};
