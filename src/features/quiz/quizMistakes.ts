// De un resultado calificado a las fallas que se vuelven tarjetas (Clase como centro). Función pura. La respuesta
// correcta y la explicación ya vienen del servidor, aquí no se calcula nada de la calificación
import type { QuestionResult, QuizQuestion, QuizResult } from '@/data/catalog/quizzes';
import type { QuizMistake } from '@/data/usecases/lessonStudy';
import { optionLetter } from './quizAnswers';

/** La respuesta correcta como texto. En completar, las respuestas aceptadas. Si no hay, cadena vacía */
function correctTextOf(question: QuizQuestion, entry: QuestionResult): string {
  if (entry.correct === null) return '';
  if (question.kind === 'fill_blank') return entry.correct.join(' / ');
  return entry.correct
    .map((id) => {
      const index = question.options.findIndex((option) => option.id === id);
      const option = question.options[index];
      return option ? `${optionLetter(index)}. ${option.text}` : '';
    })
    .filter((line) => line !== '')
    .join('\n');
}

/**
 * Una falla por pregunta calificada que salió mal o se dejó sin contestar. Las abiertas (que califica una
 * persona) y las correctas no. Sin respuesta correcta conocida no hay tarjeta que valga
 */
export function mistakesOf(
  questions: readonly QuizQuestion[],
  result: Pick<QuizResult, 'results'>,
): QuizMistake[] {
  const byId = new Map(result.results.map((entry) => [entry.questionId, entry]));
  const mistakes: QuizMistake[] = [];
  for (const question of questions) {
    const entry = byId.get(question.id);
    if (entry?.status !== 'incorrect' && entry?.status !== 'unanswered') continue;
    const correctText = correctTextOf(question, entry);
    if (correctText === '') continue;
    mistakes.push({
      questionId: question.id,
      prompt: question.prompt,
      options: question.kind === 'fill_blank' ? [] : question.options.map((option) => option.text),
      correctText,
      explanation: entry.explanation,
    });
  }
  return mistakes;
}
