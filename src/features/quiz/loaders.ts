// Cargadores por omisión del reproductor y del hueco de la clase. Cada pantalla los recibe por props para
// probarse sin red. Sin servidor configurado devuelven un fallo
import {
  loadLessonQuizzes,
  openQuiz,
  submitQuiz,
  type LessonQuizzesResult,
  type OpenQuizResult,
  type QuizAnswers,
  type SubmitQuizResult,
} from '@/data/catalog/quizzes';
import { cloudOrLoad } from '@/features/store/loaders';

export type LoadLessonQuizzes = (lessonId: string) => Promise<LessonQuizzesResult>;
export type OpenQuizFn = (quizId: string) => Promise<OpenQuizResult>;
export type SubmitQuizFn = (
  quizId: string,
  answers: QuizAnswers,
  attemptId: string | null,
) => Promise<SubmitQuizResult>;

export const defaultLoadLessonQuizzes: LoadLessonQuizzes = async (lessonId) => {
  const cloud = await cloudOrLoad();
  return cloud ? loadLessonQuizzes(cloud, lessonId) : { ok: false, reason: 'failed' };
};
export const defaultOpenQuiz: OpenQuizFn = async (quizId) => {
  const cloud = await cloudOrLoad();
  return cloud ? openQuiz(cloud, quizId) : { ok: false, reason: 'failed' };
};
export const defaultSubmitQuiz: SubmitQuizFn = async (quizId, answers, attemptId) => {
  const cloud = await cloudOrLoad();
  return cloud ? submitQuiz(cloud, quizId, answers, attemptId) : { ok: false, reason: 'failed' };
};
