// Los cuestionarios de la clase (C3). Se monta solo cuando el alumno tiene acceso a la clase. Pide la lista a
// lesson_quizzes, que revisa sesión, dispositivo y acceso, y lleva cada uno al reproductor. Sin cuestionarios, o si
// la lista no se puede leer por falta de acceso, no pinta nada. Un fallo de red avisa y deja reintentar. Las medidas
// de la tarjeta son las de la lámina 49 del rediseño de Ricardo
import { useCallback } from 'react';
import { Link } from 'react-router';
import type { QuizListItem } from '@/data/catalog/quizzes';
import { defaultLoadLessonQuizzes, type LoadLessonQuizzes } from '@/features/quiz/loaders';
import { lessonContextState } from '@/features/quiz/lessonContext';
import { quizPath } from '@/features/quiz/paths';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import { contentLaneText } from '@/i18n/lanes/content';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { useLoaded } from './useLoaded';

const text = contentLaneText.quiz;
const lesson = contentLaneText.lesson;

function Meta({ item }: { item: QuizListItem }) {
  const parts = [text.questions(item.questionCount)];
  if (item.timeLimitSeconds !== null) {
    parts.push(text.timeLimit(Math.max(1, Math.round(item.timeLimitSeconds / 60))));
  }
  if (item.scope === 'block') parts.push(text.scopeBlock);
  if (item.scope === 'subject') parts.push(text.scopeSubject);
  return <span className="text-sm leading-tight text-fg-muted">{parts.join('. ')}</span>;
}

export function LessonQuizSlot({
  lessonId,
  loadQuizzes = defaultLoadLessonQuizzes,
  lessonContext,
}: {
  lessonId: string;
  loadQuizzes?: LoadLessonQuizzes;
  /** De la clase, para que las fallas del cuestionario se vuelvan tarjetas de ella */
  lessonContext?: LessonContext;
}) {
  const load = useCallback(() => loadQuizzes(lessonId), [loadQuizzes, lessonId]);
  const { state, retry } = useLoaded(load);

  if (state.status === 'loading') return <LoadingState label={text.slotLoading} />;
  if (state.status === 'error' || (!state.value.ok && state.value.reason === 'failed')) {
    return (
      <section aria-label={lesson.quizRegionLabel} className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-danger">
          {text.slotError}
        </p>
        <Button variant="secondary" size="sm" onClick={retry}>
          {text.slotRetry}
        </Button>
      </section>
    );
  }
  // Sin acceso, en otro dispositivo o sin sesión la página de clase ya lo dice. Aquí no se repite
  if (!state.value.ok || state.value.items.length === 0) return null;
  return (
    <section aria-labelledby="clase-cuestionarios" className="flex flex-col gap-3.5">
      <h2 id="clase-cuestionarios" className="text-lg font-bold text-fg">
        {text.sectionTitle}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {state.value.items.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-3.5"
          >
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="flex flex-wrap items-center gap-2 text-xl leading-tight font-semibold text-fg">
                {item.title}
                {item.status === 'draft' ? (
                  <Badge variant="warning">{text.draftBadge}</Badge>
                ) : null}
                {item.status === 'hidden' ? <Badge variant="info">{text.hiddenBadge}</Badge> : null}
              </span>
              <Meta item={item} />
            </div>
            <Button asChild variant="secondary" size="sm">
              <Link
                to={quizPath(item.id, lessonId)}
                {...(lessonContext ? { state: lessonContextState(lessonContext) } : {})}
                aria-label={text.startFor(item.title)}
              >
                {text.start}
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
