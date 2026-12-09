// Dirección del reproductor de cuestionario, armada con la plantilla del carril de contenido
import { contentLaneText } from '@/i18n/lanes/content';

export const quizPath = (quizId: string) =>
  contentLaneText.paths.quiz.replace(':quizId', encodeURIComponent(quizId));
