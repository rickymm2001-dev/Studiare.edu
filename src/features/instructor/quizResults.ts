// Las preguntas en los resultados de un cuestionario, en qué orden van y cómo se dice su respuesta correcta. Funciones puras, sin React
import type { QuestionResult, QuizQuestion } from '@/data/instructor/instructorApi';
import { text } from './instructorState';

/**
 * De la más fallada a la menos. Primero las que ya tienen porcentaje, de menor a mayor acierto. Después las que todavía
 * calibran y al final las abiertas, que no se califican. Los empates quedan en el orden del cuestionario
 */
export function mostMissedFirst(questions: readonly QuestionResult[]): QuestionResult[] {
  const group = (q: QuestionResult) => (q.correctPct !== null ? 0 : q.open ? 2 : 1);
  return [...questions].sort(
    (a, b) =>
      group(a) - group(b) || (a.correctPct ?? 0) - (b.correctPct ?? 0) || a.position - b.position,
  );
}

/** La respuesta correcta con palabras. Si son varias, separadas por un punto. null es una pregunta abierta */
export function correctAnswerText({
  kind,
  options,
  correct,
}: Pick<QuizQuestion, 'kind' | 'options' | 'correct'>): string | null {
  if (correct === null || correct.length === 0) return null;
  if (kind === 'true_false')
    return correct[0] === 'true' ? text.quizzes.trueLabel : text.quizzes.falseLabel;
  if (kind === 'fill_blank') return correct.join(' · ');
  const names = options.filter((one) => correct.includes(one.id)).map((one) => one.text);
  return names.length === 0 ? null : names.join(' · ');
}
