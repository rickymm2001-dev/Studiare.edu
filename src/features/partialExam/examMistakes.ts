// De la revisión de un simulador a las fallas que se vuelven tarjetas, agrupadas por clase. Función pura. Reusa
// mistakesOf de los cuestionarios, así una falla del simulador queda igual que una del cuestionario de la clase y con
// el mismo id fijo (no se duplica si ya estaba). La correcta y la explicación ya vienen del servidor
import type { ExamQuestion, ExamResult } from '@/data/catalog/partialExam';
import type { QuizQuestion } from '@/data/catalog/quizzes';
import type { LessonContext, QuizMistake } from '@/data/usecases/lessonStudy';
import { mistakesOf } from '@/features/quiz/quizMistakes';

/** Una pregunta del simulador con la forma de una de cuestionario. Las abiertas no entran al simulador */
export function asQuizQuestion(
  question: Pick<ExamQuestion, 'id' | 'kind' | 'prompt' | 'options'>,
): QuizQuestion {
  return {
    id: question.id,
    kind: question.kind,
    prompt: question.prompt,
    options: question.options,
    graded: true,
  };
}

export interface LessonMistakes {
  context: LessonContext;
  mistakes: QuizMistake[];
}

/** Las fallas de cada clase, en el orden de las clases, con el contexto de la clase para las tarjetas */
export function mistakesByLesson(
  result: Pick<ExamResult, 'review' | 'byLesson'>,
  block: { id: string; title: string; subjectTitle: string },
): LessonMistakes[] {
  const groups: LessonMistakes[] = [];
  const lessons = [...result.byLesson].sort((a, b) => a.position - b.position);
  for (const lesson of lessons) {
    const items = result.review.filter((item) => item.lessonId === lesson.lessonId);
    const mistakes = mistakesOf(
      items.map((item) => asQuizQuestion({ ...item, id: item.questionId })),
      {
        results: items.map((item) => ({
          questionId: item.questionId,
          status: item.status,
          correct: item.correct,
          explanation: item.explanation,
        })),
      },
    );
    if (mistakes.length === 0) continue;
    groups.push({
      context: {
        lessonId: lesson.lessonId,
        blockId: block.id,
        courseTitle: block.title,
        lessonTitle: lesson.title,
        subjectName: block.subjectTitle,
      },
      mistakes,
    });
  }
  return groups;
}

/** Cuántas fallas hay en total */
export function countMistakes(groups: readonly LessonMistakes[]): number {
  return groups.reduce((total, group) => total + group.mistakes.length, 0);
}
