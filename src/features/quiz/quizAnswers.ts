// Lo que el alumno va contestando y cómo se manda. Funciones puras, sin React
import type { QuizAnswer, QuizAnswers, QuizQuestion } from '@/data/catalog/quizzes';

/** Borrador de respuestas por id de pregunta. Una lista vacía o un texto en blanco es sin contestar */
export type QuizDraft = Record<string, QuizAnswer>;

export function isAnswered(question: QuizQuestion, draft: QuizDraft): boolean {
  const value = draft[question.id];
  if (value === undefined) return false;
  return Array.isArray(value) ? value.length > 0 : value.trim() !== '';
}

export function countAnswered(questions: readonly QuizQuestion[], draft: QuizDraft): number {
  return questions.filter((question) => isAnswered(question, draft)).length;
}

/** Solo lo contestado, con la forma que pide el servidor. El texto de completar va tal cual lo escribió */
export function buildAnswers(questions: readonly QuizQuestion[], draft: QuizDraft): QuizAnswers {
  const answers: QuizAnswers = {};
  for (const question of questions) {
    const value = draft[question.id];
    if (value !== undefined && isAnswered(question, draft)) answers[question.id] = value;
  }
  return answers;
}

/** Marca o desmarca una opción de varias correctas, conservando el orden de las opciones */
export function toggleOption(
  question: QuizQuestion,
  current: QuizAnswer | undefined,
  optionId: string,
): string[] {
  const chosen = new Set(Array.isArray(current) ? current : []);
  if (chosen.has(optionId)) chosen.delete(optionId);
  else chosen.add(optionId);
  return question.options.map((option) => option.id).filter((id) => chosen.has(id));
}

/** A, B, C... para la posición de una opción */
export function optionLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

/** Segundos como minutos y segundos, 5:07 */
export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
