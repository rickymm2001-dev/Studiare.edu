// El acierto de cada pregunta de un cuestionario, de la más fallada a la menos. Solo agregados que calcula el servidor. Lo usan la
// lista de resultados de todos los cuestionarios y la pestaña Resultados de uno, que además dice la respuesta correcta y lleva a
// corregir la pregunta
import type { ReactNode } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import { SERVER_UPDATE_NEEDED } from '@/data/instructor/instructorApi';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { ProgressBar } from '@/ui/components/progress-bar';
import { Loaded } from '../InstructorShared';
import { text, useInstructorLoad, type LoadState } from '../instructorState';
import { mostMissedFirst } from '../quizResults';

const copy = text.results;

/** La función todavía no está en el servidor. Se dice claro y sin botón de reintento, porque reintentar no la trae */
export function ResultsLoaded<T>({
  state,
  ...rest
}: {
  state: LoadState<T>;
  reload: () => void;
  label: string;
  children: (value: T) => ReactNode;
}) {
  return state.status === 'failed' && state.failure.hint === SERVER_UPDATE_NEEDED ? (
    <p role="status" className="m-0 rounded-lg bg-muted p-3 text-sm">
      {copy.updateNeeded}
    </p>
  ) : (
    <Loaded state={state} {...rest} />
  );
}

/** Lo que solo sale dentro del propio cuestionario */
export interface QuestionExtras {
  /** La respuesta correcta con palabras, o null si no se sabe o es abierta */
  answerOf: (questionId: string) => string | null;
  /** Abre la pregunta para corregirla. null si ya no está en el cuestionario */
  editOf: (questionId: string) => (() => void) | null;
}

export function QuestionResults({
  api,
  quizId,
  title,
  extras,
}: {
  api: InstructorApi;
  quizId: string;
  title: string;
  extras?: QuestionExtras;
}) {
  const detail = useInstructorLoad(() => api.getQuizResult(quizId), `result-${quizId}`);
  // Las columnas cuando hay espacio. El encabezado y los renglones llevan las mismas
  const grid = cn(
    'grid gap-x-6 gap-y-1.5 @2xl:items-center',
    extras
      ? '@2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_9rem_8.5rem_4.5rem]'
      : '@2xl:grid-cols-[minmax(0,1fr)_14rem_11rem]',
  );
  return (
    <ResultsLoaded state={detail.state} reload={detail.reload} label={copy.detailLoading}>
      {(value) =>
        value.calibrating ? (
          <p className="m-0 text-sm text-fg-muted">
            {copy.calibratingHint(value.attempts, value.minAttempts)}
          </p>
        ) : value.questions.length === 0 ? (
          <p className="m-0 text-sm text-fg-muted">{copy.detailEmpty}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {extras ? null : <p className="m-0 text-sm text-fg-muted">{copy.detailHint}</p>}
            {/* Con su propia rejilla. En el teléfono la pregunta va a todo lo ancho, con su barra debajo. Los papeles van
                escritos porque el navegador los quita cuando una tabla deja de pintarse como tabla */}
            <table
              role="table"
              aria-label={copy.detailLabel(title)}
              className="block text-left text-sm"
            >
              <thead role="rowgroup" className="hidden @2xl:block">
                <tr role="row" className={cn(grid, 'py-2 text-fg-muted')}>
                  {[
                    copy.colQuestion,
                    ...(extras ? [copy.colAnswer] : []),
                    copy.colCorrect,
                    copy.colAnswers,
                  ].map((column) => (
                    <th key={column} role="columnheader" scope="col" className="font-semibold">
                      {column}
                    </th>
                  ))}
                  {extras ? (
                    <th role="columnheader" scope="col">
                      <span className="sr-only">{copy.edit}</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody role="rowgroup" className="block">
                {mostMissedFirst(value.questions).map((question) => {
                  const edit = extras?.editOf(question.id);
                  return (
                    <tr
                      key={question.id}
                      role="row"
                      className={cn(grid, 'border-t border-line py-2.5')}
                    >
                      <th
                        role="rowheader"
                        scope="row"
                        className="min-w-0 font-normal break-words text-fg"
                      >
                        <span className="font-semibold">
                          {copy.questionNumber(question.position)}
                        </span>{' '}
                        {question.prompt}
                      </th>
                      {extras ? (
                        <td role="cell" className="min-w-0 break-words">
                          <span className="text-fg-muted @2xl:hidden">{copy.colAnswer}</span>{' '}
                          {extras.answerOf(question.id) ?? ''}
                        </td>
                      ) : null}
                      <td role="cell">
                        {question.correctPct === null ? (
                          <span className="text-fg-muted">
                            {question.open ? copy.questionOpen : copy.questionCalibrating}
                          </span>
                        ) : (
                          <div className="flex items-center gap-3">
                            <ProgressBar
                              className="h-1.5 flex-1"
                              value={question.correctPct}
                              max={100}
                              label={`${copy.questionNumber(question.position)}, ${copy.correctPct(question.correctPct)}`}
                            />
                            <span className="min-w-11 shrink-0 text-right font-semibold tabular-nums">
                              {copy.correctPct(question.correctPct)}
                            </span>
                          </div>
                        )}
                      </td>
                      <td role="cell" className="text-fg-muted tabular-nums">
                        {question.open
                          ? ''
                          : [
                              copy.correctOf(question.correct, question.graded),
                              ...(question.unanswered > 0
                                ? [copy.unanswered(question.unanswered)]
                                : []),
                            ].join(' · ')}
                      </td>
                      {extras ? (
                        <td role="cell" className="@2xl:text-right">
                          {edit ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="px-3 text-primary-ink max-@2xl:-ml-3 pointer-coarse:min-h-touch"
                              aria-label={copy.editFor(question.position)}
                              onClick={edit}
                            >
                              {copy.edit}
                            </Button>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      }
    </ResultsLoaded>
  );
}
