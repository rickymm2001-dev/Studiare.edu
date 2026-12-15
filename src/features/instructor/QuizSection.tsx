// Cuestionarios de un curso, una unidad o una clase (D1). La lista, crear uno nuevo y abrir su editor. En pregrado
// el instructor los publica sin cola de revisión, y la base pide al menos una pregunta para publicar
import { useState, type SyntheticEvent } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { QuizScope } from '@/data/instructor/instructorApi';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { ActionNote, Loaded, StatusBadge } from './InstructorShared';
import { QuizEditor } from './QuizEditor';
import { report, text, useActionNote, useInstructorLoad } from './instructorState';

const copy = text.quizzes;

export function QuizSection({
  api,
  scope,
  scopeId,
  onChanged,
}: {
  api: InstructorApi;
  scope: QuizScope;
  scopeId: string;
  /** La clase cuenta sus cuestionarios en su renglón */
  onChanged?: () => void;
}) {
  const list = useInstructorLoad(
    () => api.listQuizzes(scope, scopeId),
    `quizzes-${scope}-${scopeId}`,
  );
  const { note, setNote } = useActionNote();
  const [openId, setOpenId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async (event: SyntheticEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await api.createQuiz(scope, scopeId, title.trim(), null);
    setBusy(false);
    if (report(setNote, result, copy.created) && result.ok) {
      setTitle('');
      setOpenId(result.value);
      list.reload();
      onChanged?.();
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
                      <StatusBadge status={quiz.status} masculine />
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-expanded={openId === quiz.id}
                        aria-label={
                          openId === quiz.id ? copy.closeFor(quiz.title) : copy.open(quiz.title)
                        }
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
                      onChanged={list.reload}
                      onGone={() => {
                        setOpenId(null);
                        setNote({ kind: 'ok', text: text.deleted });
                        list.reload();
                        onChanged?.();
                      }}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void create(event)}>
        <TextField
          className="min-w-0 flex-1 basis-56 sm:max-w-md"
          label={copy.createTitle}
          value={title}
          maxLength={120}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <Button type="submit" variant="secondary" disabled={busy || title.trim() === ''}>
          {copy.createButton}
        </Button>
      </form>
    </div>
  );
}
