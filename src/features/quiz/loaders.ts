// Cargadores por omisión del reproductor y del hueco de la clase. Cada pantalla los recibe por props para
// probarse sin red. Sin servidor configurado devuelven un fallo
import {
  loadLessonQuizzes,
  loadQuizGrades,
  loadQuizOverview,
  openQuiz,
  submitQuiz,
  type LessonQuizzesResult,
  type OpenQuizResult,
  type QuizAnswers,
  type QuizGradesResult,
  type QuizOverviewResult,
  type SubmitQuizResult,
} from '@/data/catalog/quizzes';
import { cloudOrLoad } from '@/features/store/loaders';

export type LoadLessonQuizzes = (lessonId: string) => Promise<LessonQuizzesResult>;
/** La pantalla de inicio. No abre el intento. lessonId es la clase desde la que se llegó, si se sabe */
export type LoadQuizOverviewFn = (
  quizId: string,
  lessonId: string | null,
) => Promise<QuizOverviewResult>;
/** Abre el intento. Con tiempo límite, aquí arranca el reloj en el servidor */
export type OpenQuizFn = (quizId: string) => Promise<OpenQuizResult>;
export type LoadQuizGradesFn = (blockId: string) => Promise<QuizGradesResult>;
export type SubmitQuizFn = (
  quizId: string,
  answers: QuizAnswers,
  attemptId: string | null,
) => Promise<SubmitQuizResult>;

export const defaultLoadLessonQuizzes: LoadLessonQuizzes = async (lessonId) => {
  const cloud = await cloudOrLoad();
  return cloud ? loadLessonQuizzes(cloud, lessonId) : { ok: false, reason: 'failed' };
};
export const defaultLoadQuizOverview: LoadQuizOverviewFn = async (quizId, lessonId) => {
  const cloud = await cloudOrLoad();
  return cloud ? loadQuizOverview(cloud, quizId, lessonId) : { ok: false, reason: 'failed' };
};
export const defaultLoadQuizGrades: LoadQuizGradesFn = async (blockId) => {
  const cloud = await cloudOrLoad();
  return cloud ? loadQuizGrades(cloud, blockId) : { ok: false, reason: 'failed' };
};
export const defaultOpenQuiz: OpenQuizFn = async (quizId) => {
  const cloud = await cloudOrLoad();
  return cloud ? openQuiz(cloud, quizId) : { ok: false, reason: 'failed' };
};
export const defaultSubmitQuiz: SubmitQuizFn = async (quizId, answers, attemptId) => {
  const cloud = await cloudOrLoad();
  return cloud ? submitQuiz(cloud, quizId, answers, attemptId) : { ok: false, reason: 'failed' };
};
