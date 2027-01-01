// La pestaña Resultados de un cuestionario. Cuántos intentos lleva, cuántos alumnos distintos, el promedio y sus preguntas de la más
// fallada a la menos, con la respuesta correcta junto y un botón para corregir la que salió mal. Solo agregados que calcula el
// servidor, nunca quién contestó qué. Mientras calibra no hay promedio ni porcentajes, y el umbral lo manda el servidor
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import type { InstructorApi } from '@/data/instructor/api';
import type { QuizDetail } from '@/data/instructor/instructorApi';
import { panelsNav, TAB_PARAM } from '@/i18n/lanes/panelsNav';
import { text, useInstructorLoad } from './instructorState';
import { QuestionResults, ResultsLoaded } from './lesson/QuestionResults';
import { correctAnswerText } from './quizResults';

const copy = text.results;

/** La lista con todos, en la pestaña Resultados de Alumnos */
const ALL_RESULTS = `${panelsNav.paths.instructor}/${panelsNav.instructorPanels.students}?${TAB_PARAM}=${panelsNav.instructorTabs.students.results}`;

export function QuizResultsTab({
  api,
  subjectId,
  quiz,
  onEdit,
}: {
  api: InstructorApi;
  subjectId: string;
  quiz: QuizDetail;
  /** Abre esa pregunta en la pestaña Preguntas */
  onEdit: (questionId: string) => void;
}) {
  return (
    <section
      aria-label={text.quizScreen.results}
      className="@container flex flex-col gap-5 rounded-lg border border-line bg-surface p-4 sm:p-5"
    >
      {/* Un borrador no lo ha visto nadie, así que no hay nada que pedir */}
      {quiz.status === 'draft' ? (
        <p className="m-0 text-fg-muted">{copy.draft}</p>
      ) : (
        <Numbers api={api} subjectId={subjectId} quiz={quiz} onEdit={onEdit} />
      )}
    </section>
  );
}

function Numbers({
  api,
  subjectId,
  quiz,
  onEdit,
}: {
  api: InstructorApi;
  subjectId: string;
  quiz: QuizDetail;
  onEdit: (questionId: string) => void;
}) {
  const navState: unknown = useLocation().state;
  const results = useInstructorLoad(() => api.listQuizResults(subjectId), `results-${subjectId}`);
  return (
    <ResultsLoaded state={results.state} reload={results.reload} label={copy.loadingLabel}>
      {(value) => {
        const row = value.quizzes.find((one) => one.id === quiz.id);
        if (!row) return <p className="m-0 text-fg-muted">{copy.missing}</p>;
        const average = row.calibrating ? null : row.average;
        return (
          <>
            <dl className="m-0 flex flex-wrap gap-x-10 gap-y-4">
              <Count
                name={copy.countAttempts}
                note={row.lateAttempts > 0 ? copy.late(row.lateAttempts) : null}
              >
                {row.attempts.toLocaleString('es-MX')}
              </Count>
              <Count name={copy.countStudents}>{row.students.toLocaleString('es-MX')}</Count>
              <Count name={copy.countAverage}>
                {average === null ? (
                  <span className="text-base font-semibold text-fg-muted">{copy.calibrating}</span>
                ) : (
                  average.toLocaleString('es-MX', { maximumFractionDigits: 1 })
                )}
              </Count>
            </dl>
            {average === null ? (
              <p className="m-0 max-w-prose text-fg-muted">
                {row.attempts === 0
                  ? copy.noAttempts
                  : copy.calibratingHint(row.attempts - row.lateAttempts, value.minAttempts)}
              </p>
            ) : (
              <div className="flex flex-col gap-1 border-t border-line pt-4">
                <h2 className="m-0 text-lg font-bold text-heading">{copy.mostMissed}</h2>
                <p className="m-0 text-sm text-fg-muted">{copy.unansweredCounts}</p>
                <QuestionResults
                  api={api}
                  quizId={quiz.id}
                  title={quiz.title}
                  extras={{
                    answerOf: (id) => {
                      const question = quiz.questions.find((one) => one.id === id);
                      return question ? correctAnswerText(question) : null;
                    },
                    editOf: (id) =>
                      quiz.questions.some((one) => one.id === id)
                        ? () => {
                            onEdit(id);
                          }
                        : null,
                  }}
                />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-4 text-sm">
              <p className="m-0 max-w-prose text-fg-muted">{copy.note}</p>
              <Link
                to={ALL_RESULTS}
                state={navState}
                className="inline-flex items-center font-semibold text-primary-ink hover:underline pointer-coarse:min-h-touch"
              >
                {copy.all}
              </Link>
            </div>
          </>
        );
      }}
    </ResultsLoaded>
  );
}

function Count({
  name,
  note,
  children,
}: {
  name: string;
  note?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-24 flex-col">
      <dt className="text-sm text-fg-muted">{name}</dt>
      <dd className="m-0 text-2xl leading-tight font-bold text-heading tabular-nums">{children}</dd>
      {note ? <dd className="m-0 text-sm text-fg-muted">{note}</dd> : null}
    </div>
  );
}
