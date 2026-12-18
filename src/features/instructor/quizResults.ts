// Orden de las preguntas en los resultados de un cuestionario. Función pura, sin React
import type { QuestionResult } from '@/data/instructor/instructorApi';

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
