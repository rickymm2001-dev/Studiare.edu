// Los cuestionarios de la clase (C3). Se monta solo cuando el alumno tiene acceso a la clase. Pide la lista a
// lesson_quizzes, que revisa sesión, dispositivo y acceso, y lleva cada uno al reproductor. Sin cuestionarios, o si
// la lista no se puede leer por falta de acceso, no pinta nada. Un fallo de red avisa y deja reintentar. Va todo en una
// tarjeta, con una línea fina entre un cuestionario y otro
// Debajo de la lista va el enlace a Mis calificaciones del curso, solo cuando esa vista existe. Se sabe preguntando
// al servidor por las calificaciones del curso, igual que la pantalla del cuestionario solo lo ofrece con las
// funciones nuevas en la base. Esa misma respuesta trae el último resultado de cada cuestionario, que es el que se
// muestra. El que guarda este dispositivo queda de respaldo
import { ListChecks } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { LessonQuizzesResult, QuizListItem } from '@/data/catalog/quizzes';
import {
  latestQuizScore,
  useQuizScores,
  type ServerQuizScore,
} from '@/features/quiz/localQuizScores';
import { roundScore } from '@/features/quiz/quizHistory';
import {
  defaultLoadLessonQuizzes,
  defaultLoadQuizGrades,
  type LoadLessonQuizzes,
  type LoadQuizGradesFn,
} from '@/features/quiz/loaders';
import { lessonContextState } from '@/features/quiz/lessonContext';
import { quizGradesPath, quizPath } from '@/features/quiz/paths';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import { contentLaneText } from '@/i18n/lanes/content';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { useLoaded, type Loaded } from './useLoaded';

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

/** Tu último resultado, con el color de qué tan bien te fue */
function LastScore({ score }: { score: number | null }) {
  const tone =
    score === null
      ? 'text-fg-muted'
      : score >= 80
        ? 'text-success'
        : score >= 60
          ? 'text-warning'
          : 'text-danger';
  return (
    <span className={`text-sm font-semibold ${tone}`}>
      {score === null ? text.lastDone : text.lastScore(score)}
    </span>
  );
}

/**
 * Las calificaciones del curso que guarda el servidor. available dice si Mis calificaciones existe para ese curso, y
 * scores trae el último resultado de cada cuestionario ya contestado. Sin curso no pregunta. Mientras no llega la
 * respuesta, o si el servidor todavía no trae esa vista o falla, no hay enlace ni resultados del servidor
 */
function useCourseGrades(
  blockId: string | null,
  loadGrades: LoadQuizGradesFn,
): { available: boolean; scores: ReadonlyMap<string, ServerQuizScore> } {
  const [known, setKnown] = useState<{
    blockId: string;
    ok: boolean;
    scores: ReadonlyMap<string, ServerQuizScore>;
  } | null>(null);
  useEffect(() => {
    if (blockId === null) return undefined;
    let alive = true;
    const settle = (ok: boolean, scores: ReadonlyMap<string, ServerQuizScore> = NO_SCORES) => {
      if (alive) setKnown({ blockId, ok, scores });
    };
    void loadGrades(blockId).then(
      (reply) => {
        if (!reply.ok) {
          settle(false);
          return;
        }
        const scores = new Map<string, ServerQuizScore>();
        for (const quiz of reply.grades.quizzes) {
          if (quiz.attemptCount <= 0) continue;
          const at = quiz.lastAt === null ? Number.NaN : Date.parse(quiz.lastAt);
          scores.set(quiz.id, {
            score: roundScore(quiz.lastScore),
            at: Number.isFinite(at) ? at : null,
          });
        }
        settle(true, scores);
      },
      () => {
        settle(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [blockId, loadGrades]);
  const current = blockId !== null && known?.blockId === blockId ? known : null;
  return { available: current?.ok === true, scores: current?.scores ?? NO_SCORES };
}

const NO_SCORES: ReadonlyMap<string, ServerQuizScore> = new Map();

export function LessonQuizSlot({
  lessonId,
  loadQuizzes = defaultLoadLessonQuizzes,
  loadGrades,
  lessonContext,
}: {
  lessonId: string;
  loadQuizzes?: LoadLessonQuizzes;
  /** Cambia solo en pruebas */
  loadGrades?: LoadQuizGradesFn;
  /** De la clase, para que las fallas del cuestionario se vuelvan tarjetas de ella */
  lessonContext?: LessonContext;
}) {
  const load = useCallback(() => loadQuizzes(lessonId), [loadQuizzes, lessonId]);
  const { state, retry } = useLoaded(load);
  return (
    <LessonQuizList
      lessonId={lessonId}
      state={state}
      retry={retry}
      {...(loadGrades ? { loadGrades } : {})}
      {...(lessonContext ? { lessonContext } : {})}
    />
  );
}

/** La lista ya cargada. La clase la carga una vez arriba, para saber también qué cuestionarios ya contestaste */
export function LessonQuizList({
  lessonId,
  state,
  retry,
  loadGrades = defaultLoadQuizGrades,
  lessonContext,
}: {
  lessonId: string;
  state: Loaded<LessonQuizzesResult>;
  retry: () => void;
  /** Con qué se pregunta si Mis calificaciones existe para el curso. Cambia solo en pruebas */
  loadGrades?: LoadQuizGradesFn;
  /** De la clase. Trae el curso, con el que se arma el enlace a Mis calificaciones */
  lessonContext?: LessonContext;
}) {
  const ids =
    state.status === 'ready' && state.value.ok ? state.value.items.map((item) => item.id) : [];
  const localScores = useQuizScores(ids);
  // Solo se pregunta por las calificaciones cuando hay cuestionarios que mostrar y se sabe de qué curso son
  const gradesBlockId = ids.length > 0 ? (lessonContext?.blockId ?? null) : null;
  const { available: gradesAvailable, scores: serverScores } = useCourseGrades(
    gradesBlockId,
    loadGrades,
  );
  // El último resultado de cada cuestionario. El del servidor, con el de este dispositivo de respaldo
  const lastOf = (quizId: string) =>
    latestQuizScore(serverScores.get(quizId), localScores.get(quizId));
  if (state.status === 'loading') return <LoadingState label={text.slotLoading} />;
  if (state.status === 'error' || (!state.value.ok && state.value.reason === 'failed')) {
    return (
      <section aria-label={lesson.quizRegionLabel} className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-danger">
          {text.slotError}
        </p>
        <Button
          variant="secondary"
          size="sm"
          className="pointer-coarse:min-h-touch"
          onClick={retry}
        >
          {text.slotRetry}
        </Button>
      </section>
    );
  }
  // Sin acceso, en otro dispositivo o sin sesión la página de clase ya lo dice. Aquí no se repite
  if (!state.value.ok || state.value.items.length === 0) return null;
  return (
    <section
      aria-labelledby="clase-cuestionarios"
      className="rounded-lg border border-line bg-surface px-4 py-1"
    >
      {/* El título ya no se ve (lámina 11). La tarjeta de cada cuestionario dice lo que es */}
      <h2 id="clase-cuestionarios" className="sr-only">
        {text.sectionTitle}
      </h2>
      <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
        {state.value.items.map((item) => {
          const last = lastOf(item.id);
          return (
            <li
              key={item.id}
              className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-start gap-3 py-3"
            >
              <span
                aria-hidden
                className="grid size-10 place-items-center rounded-md bg-primary-soft text-primary-ink"
              >
                <ListChecks className="size-5" strokeWidth={1.75} />
              </span>
              <div className="flex min-w-0 flex-col items-start gap-1">
                {/* Un nombre con una palabra más ancha que el teléfono se parte en vez de salirse de la pantalla */}
                <span className="flex flex-wrap items-center gap-2 text-base leading-snug font-bold wrap-anywhere text-heading">
                  {item.title}
                  {item.status === 'draft' ? (
                    <Badge variant="warning">{text.draftBadge}</Badge>
                  ) : null}
                  {item.status === 'hidden' ? (
                    <Badge variant="info">{text.hiddenBadge}</Badge>
                  ) : null}
                </span>
                <Meta item={item} />
                {last ? <LastScore score={last.score} /> : null}
                {/* En el teléfono mide los 44 px de un dedo */}
                <Button asChild variant="tint" size="sm" className="mt-1.5 max-lg:min-h-11">
                  <Link
                    to={quizPath(item.id, lessonId)}
                    {...(lessonContext ? { state: lessonContextState(lessonContext) } : {})}
                    aria-label={last ? text.retryFor(item.title) : text.startFor(item.title)}
                  >
                    {last ? text.retryShort : text.start}
                  </Link>
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {gradesAvailable && gradesBlockId !== null ? (
        <Link
          to={quizGradesPath(gradesBlockId, lessonId)}
          className="flex min-h-touch items-center border-t border-line text-sm font-semibold text-primary-ink underline underline-offset-4"
        >
          {text.history.gradesLink}
        </Link>
      ) : null}
    </section>
  );
}
