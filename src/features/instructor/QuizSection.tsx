// Cuestionarios de una materia, un bloque o una clase (D1). La lista, crear uno nuevo y abrir su editor. En pregrado
// el instructor los publica sin cola de revisión, y la base pide al menos una pregunta para publicar
import { useState, type SyntheticEvent } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { QuizScope } from '@/data/instructor/instructorApi';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { ActionNote, Loaded, StatusBadge } from './InstructorShared';
import { QuizEditor } from './QuizEditor';
import { minutesToSeconds, report, text, useActionNote, useInstructorLoad } from './instructorState';

const copy = text.quizzes;

export function QuizSection({
  api,
  scope,
  scopeId,
}: {
  api: InstructorApi;
  scope: QuizScope;
  scopeId: string;
}) {
  const list = useInstructorLoad(() => api.listQuizzes(scope, scopeId), `quizzes-${scope}-${scopeId}`);
  const { note, setNote } = useActionNote();
  const [openId, setOpenId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [limit, setLimit] = useState('');
  const [limitError, setLimitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async (event: SyntheticEvent) => {
    event.preventDefault();
    const seconds = minutesToSeconds(limit, 240);
    if (seconds === null) {
      setLimitError(text.hints.invalid_time ?? '');
      return;
    }
    setLimitError(null);
    setBusy(true);
    const result = await api.createQuiz(scope, scopeId, title.trim(), seconds === 'empty' ? null : seconds);
    setBusy(false);
    if (report(setNote, result, copy.created) && result.ok) {
      setTitle('');
      setLimit('');
      setOpenId(result.value);
      list.refresh();
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <ActionNote note={note} />
      <Loaded state={list.state} reload={list.reload} label={copy.loadingLabel}>
        {(quizzes) =>
          quizzes.length === 0 ? (
            <p className="text-sm text-fg-muted">{copy.empty}</p>
          ) : (
            <ul aria-label={copy.listLabel} className="flex flex-col gap-2">
              {quizzes.map((quiz) => (
                <li key={quiz.id} className="flex flex-col gap-2 rounded-lg border border-line p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col">
                      <span className="font-semibold">{quiz.title}</span>
                      <span className="text-sm text-fg-muted">
                        {copy.questions(quiz.questionCount)}
                        {' · '}
                        {quiz.timeLimitSeconds === null
                          ? copy.noLimit
                          : copy.limit(Math.round(quiz.timeLimitSeconds / 60))}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={quiz.status} />
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={copy.open(quiz.title)}
                        onClick={() => {
                          setOpenId(openId === quiz.id ? null : quiz.id);
                        }}
                      >
                        {openId === quiz.id ? copy.close : text.edit}
                      </Button>
                    </div>
                  </div>
                  {openId === quiz.id ? (
                    <QuizEditor
                      api={api}
                      quizId={quiz.id}
                      onChanged={list.refresh}
                      onGone={() => {
                        setOpenId(null);
                        list.refresh();
                      }}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      <form className="flex flex-col gap-3 border-t border-line pt-3" onSubmit={(event) => void create(event)}>
        <h3 className="text-base font-bold">{copy.createTitle}</h3>
        <TextField
          label={copy.titleLabel}
          value={title}
          maxLength={120}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <TextField
          label={copy.limitLabel}
          hint={copy.limitHint}
          inputMode="numeric"
          value={limit}
          error={limitError ?? undefined}
          onChange={(event) => {
            setLimit(event.target.value);
          }}
        />
        <div>
          <Button type="submit" variant="secondary" disabled={busy || title.trim() === ''}>
            {copy.createButton}
          </Button>
        </div>
      </form>
    </div>
  );
}
