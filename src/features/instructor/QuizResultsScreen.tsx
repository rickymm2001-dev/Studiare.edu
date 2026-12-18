// Resultados de mis cuestionarios. Por cuestionario, cuántos intentos lleva, cuántos alumnos distintos, el promedio y
// las preguntas más falladas. Solo agregados que calcula el servidor. Nunca llega quién contestó qué, ni un alias. Con
// pocos intentos el cuestionario está calibrando y no da promedio ni preguntas. El umbral lo manda el servidor
import { useState } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { SERVER_UPDATE_NEEDED, type QuizResultRow } from '@/data/instructor/instructorApi';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { ProgressBar } from '@/ui/components/progress-bar';
import { Loaded, Panel } from './InstructorShared';
import { text, useInstructorLoad, type LoadState } from './instructorState';
import { mostMissedFirst } from './quizResults';

const copy = text.results;

/** La función todavía no está en el servidor. Se dice claro y sin botón de reintento, porque reintentar no la trae */
function needsServerUpdate(state: LoadState<unknown>): boolean {
  return state.status === 'failed' && state.failure.hint === SERVER_UPDATE_NEEDED;
}

function UpdateNeeded() {
  return (
    <p role="status" className="rounded-lg bg-muted p-3 text-sm">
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
    <Panel title={copy.title} description={copy.description}>
      {subjects.state.status === 'ready' && subjects.state.value.length > 1 ? (
        <SelectField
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
      ) : null}
      {needsServerUpdate(results.state) ? (
        <UpdateNeeded />
      ) : (
        <Loaded state={results.state} reload={results.reload} label={copy.loadingLabel}>
          {(value) =>
            value.quizzes.length === 0 ? (
              <p className="text-sm text-fg-muted">{copy.empty}</p>
            ) : (
              <ul aria-label={copy.listLabel} className="m-0 flex list-none flex-col gap-3 p-0">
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
            )
          }
        </Loaded>
      )}
    </Panel>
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
  const counts = [
    copy.attempts(quiz.attempts),
    copy.students(quiz.students),
    ...(quiz.lateAttempts > 0 ? [copy.late(quiz.lateAttempts)] : []),
  ];
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <span className="flex flex-wrap items-center gap-2 font-bold">
            {quiz.title}
            {quiz.status === 'hidden' ? <Badge variant="warning">{copy.hiddenBadge}</Badge> : null}
          </span>
          <span className="text-sm text-fg-muted">
            {showSubject ? `${quiz.subjectTitle} · ` : ''}
            {whereOf(quiz)}
          </span>
        </div>
        {quiz.calibrating || quiz.average === null ? (
          <Badge variant="neutral">{copy.calibrating}</Badge>
        ) : (
          <p className="m-0 flex flex-col items-end">
            <span className="text-sm text-fg-muted">{copy.averageLabel}</span>
            <span className="text-lg font-extrabold text-heading">
              {copy.average(quiz.average)}
            </span>
          </p>
        )}
      </div>
      <p className="m-0 text-sm">{counts.join(' · ')}</p>
      {quiz.calibrating || quiz.average === null ? (
        <p className="m-0 text-sm text-fg-muted">
          {quiz.attempts === 0 ? copy.noAttempts : copy.calibratingHint(onTime, minAttempts)}
        </p>
      ) : (
        <div>
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={open}
            aria-controls={bodyId}
            aria-label={open ? undefined : copy.openFor(quiz.title)}
            onClick={() => {
              setOpen(!open);
            }}
          >
            {open ? copy.close : copy.open}
          </Button>
        </div>
      )}
      <div id={bodyId} hidden={!open}>
        {open ? <QuestionResults api={api} quizId={quiz.id} title={quiz.title} /> : null}
      </div>
    </li>
  );
}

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
            <table aria-label={copy.detailLabel(title)} className="w-full text-left text-sm">
              <thead>
                <tr className="text-fg-muted">
                  <th scope="col" className="py-2 pr-3">
                    {copy.colQuestion}
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    {copy.colCorrect}
                  </th>
                  <th scope="col" className="py-2">
                    {copy.colAnswers}
                  </th>
                </tr>
              </thead>
              <tbody>
                {mostMissedFirst(value.questions).map((question) => (
                  <tr key={question.id} className="border-t border-line align-top">
                    <th scope="row" className="py-2 pr-3 font-normal">
                      <span className="font-semibold">
                        {copy.questionNumber(question.position)}
                      </span>{' '}
                      {question.prompt}
                    </th>
                    <td className="py-2 pr-3">
                      {question.correctPct === null ? (
                        <span className="text-fg-muted">
                          {question.open ? copy.questionOpen : copy.questionCalibrating}
                        </span>
                      ) : (
                        <div className="flex min-w-28 flex-col gap-1">
                          <span className="font-semibold">
                            {copy.correctPct(question.correctPct)}
                          </span>
                          <ProgressBar
                            value={question.correctPct}
                            max={100}
                            label={`${copy.questionNumber(question.position)}, ${copy.correctPct(question.correctPct)}`}
                          />
                        </div>
                      )}
                    </td>
                    <td className="py-2">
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
