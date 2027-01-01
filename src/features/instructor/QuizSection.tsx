// Cuestionarios de un curso, una unidad o una clase. La lista, que lleva a la pantalla de cada uno, y crear uno nuevo, que lleva a
// la suya para escribir sus preguntas. En pregrado el instructor los publica sin cola de revisión, y la base pide al menos una
// pregunta para publicar
import { ChevronRight, ListChecks } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import type { InstructorApi } from '@/data/instructor/api';
import type { QuizScope } from '@/data/instructor/instructorApi';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { ActionNote, Loaded, StatusBadge } from './InstructorShared';
import { report, text, useActionNote, useInstructorLoad } from './instructorState';

const copy = text.quizzes;

export function QuizSection({
  api,
  scope,
  scopeId,
  subjectId,
  onChanged,
}: {
  api: InstructorApi;
  scope: QuizScope;
  scopeId: string;
  /** El curso, para la dirección de cada cuestionario. Sin él vale el de la dirección de la página */
  subjectId?: string;
  /** La clase cuenta sus cuestionarios en su renglón */
  onChanged?: () => void;
}) {
  const navigate = useNavigate();
  const navState: unknown = useLocation().state;
  const params = useParams();
  const course = subjectId ?? (scope === 'subject' ? scopeId : (params.subjectId ?? ''));
  const pathOf = (quizId: string) => text.quizScreenPath(course, quizId, scope, scopeId);
  const list = useInstructorLoad(
    () => api.listQuizzes(scope, scopeId),
    `quizzes-${scope}-${scopeId}`,
  );
  const { note, setNote } = useActionNote();
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async (event: SyntheticEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await api.createQuiz(scope, scopeId, title.trim(), null);
    setBusy(false);
    if (report(setNote, result, copy.created) && result.ok) {
      setTitle('');
      list.reload();
      onChanged?.();
      // Lo que sigue es escribir sus preguntas. Si hay algo sin guardar aquí, el panel pregunta antes y el nuevo ya quedó en la
      // lista
      void navigate(pathOf(result.value), { state: navState });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <ActionNote note={note} />
      <Loaded state={list.state} reload={list.reload} label={copy.loadingListLabel}>
        {(quizzes) =>
          quizzes.length === 0 ? (
            <p className="m-0 text-sm text-fg-muted">{copy.empty}</p>
          ) : (
            <ul
              aria-label={copy.listLabel}
              className="m-0 flex list-none flex-col divide-y divide-line p-0"
            >
              {quizzes.map((quiz) => (
                <li
                  key={quiz.id}
                  className="relative -mx-2 flex min-h-touch items-center gap-3 rounded-md px-2 py-2 transition-colors duration-(--enarm-t-fast) hover:bg-muted"
                >
                  <ListChecks aria-hidden className="size-4.5 shrink-0 text-fg-muted" />
                  <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <div className="flex min-w-0 flex-col">
                      {/* El enlace cubre el renglón entero */}
                      <Link
                        to={pathOf(quiz.id)}
                        state={navState}
                        className="font-semibold break-words text-fg outline-none after:absolute after:inset-0 after:rounded-md after:outline-offset-1 after:outline-focus focus-visible:after:outline-2"
                      >
                        {quiz.title}
                      </Link>
                      <span className="text-sm text-fg-muted tabular-nums">
                        {copy.questions(quiz.questionCount)}
                        {' · '}
                        {quiz.timeLimitSeconds === null
                          ? copy.noLimit
                          : copy.limit(Math.round(quiz.timeLimitSeconds / 60))}
                      </span>
                    </div>
                    <StatusBadge status={quiz.status} masculine />
                  </div>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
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
