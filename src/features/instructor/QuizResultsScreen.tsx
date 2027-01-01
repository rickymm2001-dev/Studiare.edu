// Resultados de mis cuestionarios. Por cuestionario, cuántos intentos lleva, cuántos alumnos distintos, el promedio y
// las preguntas más falladas. Solo agregados que calcula el servidor. Nunca llega quién contestó qué, ni un alias. Con
// pocos intentos el cuestionario está calibrando y no da promedio ni preguntas. El umbral lo manda el servidor
import { useState } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { SERVER_UPDATE_NEEDED, type QuizResultRow } from '@/data/instructor/instructorApi';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { SelectField } from '@/ui/components/field';
import { ProgressBar } from '@/ui/components/progress-bar';
import { cn } from '@/ui/cn';
import { TabControls } from '@/features/shared/panels/TabControls';
import { Loaded, toolbarField } from './InstructorShared';
import { text, useInstructorLoad, type LoadState } from './instructorState';
import { mostMissedFirst } from './quizResults';

const copy = text.results;

/** La función todavía no está en el servidor. Se dice claro y sin botón de reintento, porque reintentar no la trae */
function needsServerUpdate(state: LoadState<unknown>): boolean {
  return state.status === 'failed' && state.failure.hint === SERVER_UPDATE_NEEDED;
}

function UpdateNeeded() {
  return (
    <p role="status" className="m-0 rounded-lg bg-muted p-3 text-sm">
      {copy.updateNeeded}
    </p>
  );
}

export function QuizResultsScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const [subjectId, setSubjectId] = useState('');
  const subjects = useInstructorLoad(() => api.listSubjects(), 'subjects');
  const results = useInstructorLoad(
    () => api.listQuizResults(subjectId === '' ? null : subjectId),
    `results-${subjectId}`,
  );

  return (
    <div className="flex flex-col gap-3">
      {subjects.state.status === 'ready' && subjects.state.value.length > 1 ? (
        <TabControls>
          <SelectField
            className={cn('w-full sm:w-64', toolbarField)}
            labelHidden
            label={copy.subjectFilter}
            value={subjectId}
            onChange={(event) => {
              setSubjectId(event.target.value);
            }}
            options={[
              { value: '', label: copy.allSubjects },
              ...subjects.state.value.map((s) => ({ value: s.id, label: s.title })),
            ]}
          />
        </TabControls>
      ) : null}
      {needsServerUpdate(results.state) ? (
        <UpdateNeeded />
      ) : (
        <Loaded state={results.state} reload={results.reload} label={copy.loadingLabel}>
          {(value) =>
            value.quizzes.length === 0 ? (
              <p className="m-0 text-sm text-fg-muted">{copy.empty}</p>
            ) : (
              <>
                <Card framed className="@container p-0 sm:p-0">
                  <ul
                    aria-label={copy.listLabel}
                    className="m-0 flex list-none flex-col divide-y divide-line p-0"
                  >
                    {value.quizzes.map((quiz) => (
                      <QuizResultItem
                        key={quiz.id}
                        api={api}
                        quiz={quiz}
                        minAttempts={value.minAttempts}
                        showSubject={subjectId === ''}
                      />
                    ))}
                  </ul>
                </Card>
                <p className="m-0 px-1 text-sm text-fg-muted">{copy.note}</p>
              </>
            )
          }
        </Loaded>
      )}
    </div>
  );
}

function whereOf(quiz: QuizResultRow): string {
  if (quiz.scope === 'lesson')
    return copy.where.lesson(quiz.lessonTitle ?? '', quiz.blockTitle ?? '');
  if (quiz.scope === 'block') return copy.where.block(quiz.blockTitle ?? '');
  return copy.where.subject;
}

function QuizResultItem({
  api,
  quiz,
  minAttempts,
  showSubject,
}: {
  api: InstructorApi;
  quiz: QuizResultRow;
  minAttempts: number;
  showSubject: boolean;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = `resultado-${quiz.id}`;
  const onTime = quiz.attempts - quiz.lateAttempts;
  const average = quiz.calibrating ? null : quiz.average;
  // Cada cuenta va junta, para que el número no se quede solo al final de un renglón
  const counts = [
    copy.attempts(quiz.attempts),
    copy.students(quiz.students),
    ...(quiz.lateAttempts > 0 ? [copy.late(quiz.lateAttempts)] : []),
  ].map((count) => count.replaceAll(' ', '\u00a0'));
  return (
    <li className="flex flex-col gap-3 px-4 py-3">
      <div className="grid items-center gap-x-6 gap-y-2 @2xl:grid-cols-[minmax(0,1fr)_11rem_10rem_8rem]">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2 text-base font-bold break-words">
            {quiz.title}
            {quiz.status === 'hidden' ? <Badge variant="warning">{copy.hiddenBadge}</Badge> : null}
          </span>
          <span className="text-sm break-words text-fg-muted">
            {showSubject ? `${quiz.subjectTitle} · ` : ''}
            {whereOf(quiz)}
          </span>
          {average === null ? (
            <span className="text-sm text-fg-muted">
              {quiz.attempts === 0 ? copy.noAttempts : copy.calibratingHint(onTime, minAttempts)}
            </span>
          ) : null}
        </div>
        {average === null ? (
          <Badge variant="neutral" className="justify-self-start">
            {copy.calibrating}
          </Badge>
        ) : (
          <div className="flex flex-col gap-1">
            <p className="m-0 flex items-baseline gap-2 text-sm text-fg-muted">
              <span>{copy.averageLabel}</span>
              <span className="text-base font-bold text-heading tabular-nums">
                {copy.average(average)}
              </span>
            </p>
            {/* El promedio ya va escrito, así que la barra es adorno */}
            <div aria-hidden>
              <ProgressBar
                className="h-1.5"
                value={average}
                max={100}
                label={copy.average(average)}
              />
            </div>
          </div>
        )}
        <p className="m-0 text-sm text-fg-muted tabular-nums">{counts.join(' · ')}</p>
        {average === null ? null : (
          <Button
            variant="secondary"
            size="sm"
            className="justify-self-start max-lg:min-h-touch @2xl:justify-self-end"
            aria-expanded={open}
            aria-controls={bodyId}
            aria-label={open ? undefined : copy.openFor(quiz.title)}
            onClick={() => {
              setOpen(!open);
            }}
          >
            {open ? copy.close : copy.open}
          </Button>
        )}
      </div>
      <div id={bodyId} hidden={!open}>
        {open ? <QuestionResults api={api} quizId={quiz.id} title={quiz.title} /> : null}
      </div>
    </li>
  );
}

/** Las columnas de las preguntas cuando hay espacio. El encabezado y los renglones llevan las mismas */
const QUESTION_GRID =
  'grid gap-x-6 gap-y-1.5 @2xl:grid-cols-[minmax(0,1fr)_14rem_11rem] @2xl:items-center';

function QuestionResults({
  api,
  quizId,
  title,
}: {
  api: InstructorApi;
  quizId: string;
  title: string;
}) {
  const detail = useInstructorLoad(() => api.getQuizResult(quizId), `result-${quizId}`);
  if (needsServerUpdate(detail.state)) return <UpdateNeeded />;
  return (
    <Loaded state={detail.state} reload={detail.reload} label={copy.detailLoading}>
      {(value) =>
        value.calibrating ? (
          <p className="m-0 text-sm text-fg-muted">
            {copy.calibratingHint(value.attempts, value.minAttempts)}
          </p>
        ) : value.questions.length === 0 ? (
          <p className="m-0 text-sm text-fg-muted">{copy.detailEmpty}</p>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="m-0 text-sm text-fg-muted">{copy.detailHint}</p>
            {/* Con su propia rejilla. En el teléfono la pregunta va a todo lo ancho, con su barra debajo. Los papeles van
                escritos porque el navegador los quita cuando una tabla deja de pintarse como tabla */}
            <table
              role="table"
              aria-label={copy.detailLabel(title)}
              className="block text-left text-sm"
            >
              <thead role="rowgroup" className="hidden @2xl:block">
                <tr role="row" className={cn(QUESTION_GRID, 'py-2 text-fg-muted')}>
                  {[copy.colQuestion, copy.colCorrect, copy.colAnswers].map((column) => (
                    <th key={column} role="columnheader" scope="col" className="font-semibold">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody role="rowgroup" className="block">
                {mostMissedFirst(value.questions).map((question) => (
                  <tr
                    key={question.id}
                    role="row"
                    className={cn(QUESTION_GRID, 'border-t border-line py-2.5')}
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
    </Loaded>
  );
}
