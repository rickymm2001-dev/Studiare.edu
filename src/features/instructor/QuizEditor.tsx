// Editor de un cuestionario (D1). Sus datos, publicar o esconder, y sus preguntas con orden, edición y borrado. Las
// respuestas correctas las ve aquí el dueño de la materia porque la función de la base lo comprueba. Con intentos
// de alumnos la base no deja cambiar el tipo de una pregunta ni borrar el cuestionario
import { useState, type SyntheticEvent } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { QuizDetail, QuizQuestion } from '@/data/instructor/instructorApi';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { TextField } from '@/ui/components/field';
import { ActionNote, ConfirmPanel, Loaded, MoveButtons, StatusActions } from './InstructorShared';
import { QuestionForm } from './QuestionForm';
import {
  failureText,
  minutesToSeconds,
  moved,
  report,
  secondsToMinutes,
  text,
  useActionNote,
  useInstructorLoad,
} from './instructorState';
import { useUnsavedChanges } from './useUnsavedChanges';

const copy = text.quizzes;
const NEW = '__nueva__';

export function QuizEditor({
  api,
  quizId,
  onChanged,
  onGone,
}: {
  api: InstructorApi;
  quizId: string;
  onChanged: () => void;
  onGone: () => void;
}) {
  const quiz = useInstructorLoad(() => api.getQuiz(quizId), `quiz-${quizId}`);
  return (
    <Loaded state={quiz.state} reload={quiz.reload} label={copy.loadingLabel}>
      {(value) => (
        <QuizBody
          api={api}
          quiz={value}
          reload={() => {
            quiz.reload();
            onChanged();
          }}
          onGone={onGone}
        />
      )}
    </Loaded>
  );
}

function QuizBody({
  api,
  quiz,
  reload,
  onGone,
}: {
  api: InstructorApi;
  quiz: QuizDetail;
  reload: () => void;
  onGone: () => void;
}) {
  const { note, setNote } = useActionNote();
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState(quiz.title);
  const [limit, setLimit] = useState(secondsToMinutes(quiz.timeLimitSeconds));
  const [limitError, setLimitError] = useState<string | null>(null);
  /** null es que no se edita nada, NEW una pregunta nueva y un id, esa pregunta */
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<QuizQuestion | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  useUnsavedChanges(
    title.trim() !== quiz.title || limit.trim() !== secondsToMinutes(quiz.timeLimitSeconds),
  );

  const act = async (
    run: () => Promise<Parameters<typeof report>[1]>,
    okText: string,
  ): Promise<boolean> => {
    setBusy(true);
    const result = await run();
    setBusy(false);
    const good = report(setNote, result, okText);
    if (good) reload();
    return good;
  };

  const saveData = (event: SyntheticEvent) => {
    event.preventDefault();
    const seconds = minutesToSeconds(limit, 240);
    if (seconds === null) {
      setLimitError(text.hints.invalid_time ?? '');
      return;
    }
    setLimitError(null);
    void act(
      () => api.updateQuiz(quiz.id, title.trim(), seconds === 'empty' ? null : seconds),
      text.saved,
    );
  };

  const ids = quiz.questions.map((q) => q.id);

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-muted p-3">
      <ActionNote note={note} />
      {quiz.hasAttempts ? <p className="text-sm text-fg-muted">{copy.attemptsNote}</p> : null}
      <p className="text-base font-bold">{copy.questionsTitle}</p>
      {quiz.questions.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.questionsEmpty}</p>
      ) : null}
      <ol aria-label={copy.questionsLabel} className="flex flex-col gap-2">
        {quiz.questions.map((question, index) => (
          <li key={question.id} className="flex flex-col gap-2 rounded-lg bg-surface p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex flex-col">
                <span className="font-semibold">
                  {index + 1}. {question.prompt}
                </span>
                <span className="text-sm text-fg-muted">
                  {copy.kinds[question.kind]}
                  {question.correct === null ? ` · ${copy.openQuestion}` : ''}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <MoveButtons
                  what={copy.questionWord(index + 1)}
                  index={index}
                  count={quiz.questions.length}
                  busy={busy}
                  onMove={(by) => {
                    const next = moved(ids, index, by);
                    if (next) void act(() => api.reorderQuestions(quiz.id, next), text.moved);
                  }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={copy.editQuestion(index + 1)}
                  onClick={() => {
                    setEditing(question.id);
                  }}
                >
                  {text.edit}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  aria-label={copy.deleteQuestion(index + 1)}
                  onClick={() => {
                    setDeleteError(null);
                    setDeleting(question);
                  }}
                >
                  {text.delete}
                </Button>
              </div>
            </div>
            {editing === question.id ? (
              <QuestionForm
                key={question.id}
                question={question}
                lockKind={quiz.hasAttempts}
                heading={copy.editingQuestion(index + 1)}
                onCancel={() => {
                  setEditing(null);
                }}
                onSave={async (input) => {
                  const result = await api.saveQuestion(quiz.id, { ...input, id: question.id });
                  if (!result.ok) return failureText({ reason: result.reason, hint: result.hint });
                  setNote({ kind: 'ok', text: copy.questionSaved });
                  setEditing(null);
                  reload();
                  return null;
                }}
              />
            ) : null}
          </li>
        ))}
      </ol>
      {deleting ? (
        <ConfirmPanel
          title={copy.questionDeleteTitle}
          body={copy.questionDeleteBody}
          confirmLabel={copy.questionDeleteConfirm}
          busy={busy}
          error={deleteError}
          onCancel={() => {
            setDeleting(null);
          }}
          onConfirm={() => {
            setBusy(true);
            void api.deleteQuestion(deleting.id).then((result) => {
              setBusy(false);
              if (result.ok) {
                setDeleting(null);
                setNote({ kind: 'ok', text: copy.questionDeleted });
                reload();
              } else {
                setDeleteError(failureText({ reason: result.reason, hint: result.hint }));
              }
            });
          }}
        />
      ) : null}
      {editing === NEW ? (
        <QuestionForm
          key="new"
          question={null}
          lockKind={false}
          heading={copy.newQuestion}
          onCancel={() => {
            setEditing(null);
          }}
          onSave={async (input) => {
            const result = await api.saveQuestion(quiz.id, input);
            if (!result.ok) return failureText({ reason: result.reason, hint: result.hint });
            setNote({ kind: 'ok', text: copy.questionSaved });
            setEditing(null);
            reload();
            return null;
          }}
        />
      ) : (
        <div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setEditing(NEW);
            }}
          >
            {copy.newQuestion}
          </Button>
        </div>
      )}
      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <p className="text-sm text-fg-muted">{copy.publishNote}</p>
        <StatusActions
          noun={copy.noun}
          what={quiz.title}
          status={quiz.status}
          busy={busy}
          onSetStatus={(status) => {
            void act(
              () => api.setQuizStatus(quiz.id, status),
              // Esconder un cuestionario se lo quita a los alumnos, así que no usa el aviso de cursos y clases
              status === 'published' ? text.published : copy.hidden,
            );
          }}
          onDelete={async () => {
            const result = await api.deleteQuiz(quiz.id);
            if (!result.ok) return failureText({ reason: result.reason, hint: result.hint });
            onGone();
            return null;
          }}
        />
      </div>
      <Disclosure title={copy.dataTitle} summary={copy.dataHint}>
        <form className="flex flex-col gap-3" onSubmit={saveData}>
          <TextField
            label={copy.titleLabel}
            value={title}
            maxLength={120}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
          <TextField
            label={copy.timeLabel}
            hint={copy.limitHint}
            inputMode="numeric"
            value={limit}
            error={limitError ?? undefined}
            onChange={(event) => {
              setLimit(event.target.value);
            }}
          />
          <div>
            <Button type="submit" size="sm" disabled={busy || title.trim() === ''}>
              {text.save}
            </Button>
          </div>
        </form>
      </Disclosure>
    </div>
  );
}
