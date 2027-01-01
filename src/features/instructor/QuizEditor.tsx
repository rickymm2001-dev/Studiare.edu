// La pestaña Preguntas de un cuestionario (D1). A la izquierda la lista, con su menú para subir, bajar y borrar, y a la derecha la
// pregunta elegida. Las respuestas correctas las ve aquí el dueño de la materia porque la función de la base lo comprueba. Con
// intentos de alumnos la base no deja cambiar el tipo de una pregunta. Cuál está abierta lo lleva la pantalla (QuizEditorScreen)
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type Ref } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { InstructorResult, QuizDetail } from '@/data/instructor/instructorApi';
import { afterMenu } from '@/features/admin/prices/afterMenu';
import { MoreButton } from '@/features/admin/prices/MoreButton';
import { cn } from '@/ui/cn';
import { ConfirmDialog } from '@/ui/components/dialog';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { keepFocus, screenName, touchScreen } from './course/courseActions';
import { QuestionForm, type SaveQuestion } from './QuestionForm';
import { failureOf, failureText, moved, text } from './instructorState';
import type { ScreenSaid } from './lesson/ScreenNote';
import { UnsavedScope } from './unsavedChanges';

const copy = text.quizzes;
const words = text.quizScreen;

/** La pregunta abierta. key cambia solo cuando el formulario empieza de cero, así guardar una nueva no lo vuelve a montar */
export interface OpenQuestion {
  key: number;
  /** null es una nueva */
  id: string | null;
}

export function QuizEditor({
  api,
  quiz,
  open,
  reload,
  onOpen,
  onKept,
  onDirty,
  onSaid,
  saveRef,
}: {
  api: InstructorApi;
  quiz: QuizDetail;
  open: OpenQuestion;
  /** Vuelve a leer el cuestionario */
  reload: () => void;
  /** Abre otra, una nueva con null, o la misma desde lo guardado. force es que lo escrito ya no importa */
  onOpen: (id: string | null, force?: boolean) => void;
  /** La nueva ya quedó guardada con este id y sigue abierta */
  onKept: (id: string) => void;
  /** La pregunta abierta tiene algo sin guardar */
  onDirty: (dirty: boolean) => void;
  onSaid: (said: ScreenSaid) => void;
  /** Con esto la pantalla guarda la pregunta abierta antes de publicar */
  saveRef?: Ref<SaveQuestion>;
}) {
  const { questions } = quiz;
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const openAt = questions.findIndex((one) => one.id === open.id);
  const doomed = questions.findIndex((one) => one.id === deleting);
  const ids = questions.map((one) => one.id);
  const form = useRef<HTMLDivElement>(null);
  /** Lo primero que se escribe de la pregunta abierta */
  const promptField = () => form.current?.querySelector('textarea') ?? null;

  const act = async (run: () => Promise<InstructorResult<unknown>>, okText: string) => {
    setBusy(true);
    const result = await run();
    setBusy(false);
    onSaid(
      result.ok
        ? { kind: 'ok', text: okText }
        : { kind: 'error', text: failureText(failureOf(result)) },
    );
    if (result.ok) reload();
  };

  const remove = async () => {
    if (deleting === null) return;
    setBusy(true);
    const result = await api.deleteQuestion(deleting);
    setBusy(false);
    if (!result.ok) {
      setDeleteError(failureText(failureOf(result)));
      return;
    }
    setDeleting(null);
    onSaid({ kind: 'ok', text: copy.questionDeleted });
    // Su menú se fue con ella. El foco pasa a la pregunta que queda abierta, o con el dedo al nombre del cuestionario, para no
    // sacar el teclado encima del aviso
    keepFocus(null, touchScreen() ? screenName : promptField);
    // Si era la abierta, sigue la que toma su lugar, o una nueva si ya no queda ninguna
    if (deleting === open.id) onOpen(ids[doomed + 1] ?? ids[doomed - 1] ?? null, true);
    reload();
  };

  // Donde la lista va arriba, la pregunta elegida puede quedar fuera de la vista
  const shownKey = useRef(open.key);
  useEffect(() => {
    if (shownKey.current === open.key) return;
    shownKey.current = open.key;
    // El botón que la abrió puede irse, como Guardar y agregar otra o Descartar. Con el dedo el teclado solo sale para escribir una
    // nueva
    keepFocus(null, () =>
      touchScreen() && open.id !== null
        ? screenName()
        : (form.current?.querySelector('textarea') ?? null),
    );
    const box = form.current;
    if (!box || !('scrollIntoView' in box)) return;
    const { top } = box.getBoundingClientRect();
    if (top > window.innerHeight * 0.6 || top < 0) box.scrollIntoView({ block: 'start' });
  }, [open.key, open.id]);

  return (
    <div className="@container">
      <div className="grid items-start gap-4 @3xl:grid-cols-[minmax(17rem,22rem)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-surface p-2">
          {questions.length === 0 ? null : (
            <ol
              aria-label={copy.questionsLabel}
              className="m-0 flex list-none flex-col gap-0.5 p-0"
            >
              {questions.map((question, index) => {
                const chosen = question.id === open.id;
                return (
                  <li
                    key={question.id}
                    className={cn(
                      'relative flex items-start gap-1 rounded-md border py-2 pr-1 pl-3 transition-colors duration-(--enarm-t-fast)',
                      chosen
                        ? 'border-indicator bg-primary-soft'
                        : 'border-transparent hover:bg-muted',
                    )}
                  >
                    <span
                      aria-hidden
                      className="w-6 shrink-0 pt-0.5 text-sm font-semibold text-fg-muted tabular-nums"
                    >
                      {index + 1}
                    </span>
                    {/* El botón cubre el renglón. El menú va encima */}
                    <button
                      type="button"
                      aria-current={chosen ? 'true' : undefined}
                      onClick={() => {
                        if (!chosen) onOpen(question.id);
                      }}
                      className="flex min-w-0 flex-1 cursor-pointer flex-col py-0.5 text-left outline-none after:absolute after:inset-0 after:rounded-md after:outline-offset-1 after:outline-focus focus-visible:after:outline-2"
                    >
                      <span className="sr-only">{text.results.questionNumber(index + 1)}. </span>
                      <span className="line-clamp-2 leading-snug font-semibold break-words text-fg">
                        {question.prompt}
                      </span>
                      <span className="text-sm text-fg-muted">
                        {copy.kinds[question.kind]}
                        {question.correct === null ? ` · ${copy.openQuestion}` : ''}
                      </span>
                    </button>
                    <Menu
                      trigger={
                        <MoreButton
                          label={words.questionMenuFor(index + 1)}
                          busy={busy}
                          className="relative z-1 shrink-0 pointer-coarse:size-touch"
                        />
                      }
                    >
                      <MenuItem
                        disabled={index === 0}
                        onSelect={() => {
                          const next = moved(ids, index, -1);
                          if (next) void act(() => api.reorderQuestions(quiz.id, next), text.moved);
                        }}
                      >
                        <ArrowUp aria-hidden />
                        {words.moveUp}
                      </MenuItem>
                      <MenuItem
                        disabled={index === questions.length - 1}
                        onSelect={() => {
                          const next = moved(ids, index, 1);
                          if (next) void act(() => api.reorderQuestions(quiz.id, next), text.moved);
                        }}
                      >
                        <ArrowDown aria-hidden />
                        {words.moveDown}
                      </MenuItem>
                      <MenuSeparator />
                      <MenuItem
                        danger
                        onSelect={() => {
                          afterMenu(() => {
                            setDeleteError(null);
                            setDeleting(question.id);
                          });
                        }}
                      >
                        <Trash2 aria-hidden />
                        {words.deleteQuestion}
                      </MenuItem>
                    </Menu>
                  </li>
                );
              })}
            </ol>
          )}
          {open.id === null ? (
            <p
              aria-current="true"
              className="m-0 flex items-start gap-1 rounded-md border border-indicator bg-primary-soft py-2 pr-3 pl-3"
            >
              <span
                aria-hidden
                className="w-6 shrink-0 pt-0.5 text-sm font-semibold text-fg-muted tabular-nums"
              >
                {questions.length + 1}
              </span>
              <span className="flex flex-col py-0.5 leading-snug">
                <span className="font-semibold">{words.untitledQuestion}</span>
                <span className="text-sm text-fg-muted">{words.untitledHint}</span>
              </span>
            </p>
          ) : (
            <button
              type="button"
              onClick={() => {
                onOpen(null);
              }}
              className="press flex min-h-touch cursor-pointer items-center justify-center gap-2 rounded-md border-[1.5px] border-dashed border-line-strong px-3 text-sm font-semibold text-fg hover:border-indicator hover:bg-primary-soft"
            >
              <Plus aria-hidden className="size-4" />
              {copy.newQuestion}
            </button>
          )}
        </div>
        <div
          ref={form}
          className="flex min-w-0 scroll-mt-20 flex-col gap-4 rounded-lg border border-line bg-surface p-4 sm:p-5"
        >
          {questions.length === 0 ? (
            <p className="m-0 text-sm text-fg-muted">{copy.questionsEmpty}</p>
          ) : null}
          <UnsavedScope onChange={onDirty}>
            <QuestionForm
              key={open.key}
              saveRef={saveRef}
              question={questions[openAt] ?? null}
              lockKind={quiz.hasAttempts && open.id !== null}
              heading={
                open.id === null
                  ? words.untitledQuestion
                  : text.results.questionNumber((openAt < 0 ? questions.length : openAt) + 1)
              }
              onCancel={
                open.id === null && questions.length === 0
                  ? undefined
                  : () => {
                      onOpen(open.id ?? ids.at(-1) ?? null, true);
                    }
              }
              onSave={async (input, another) => {
                // El botón se apaga mientras se guarda y pierde el foco. Al terminar regresa a él, o pasa a la pregunta nueva
                const before = document.activeElement;
                const result = await api.saveQuestion(quiz.id, {
                  ...input,
                  ...(open.id === null ? {} : { id: open.id }),
                });
                keepFocus(before, promptField);
                if (!result.ok) return failureText(failureOf(result));
                onSaid({ kind: 'ok', text: copy.questionSaved });
                if (another) onOpen(null, true);
                else if (open.id === null) onKept(result.value);
                reload();
                return null;
              }}
            />
          </UnsavedScope>
        </div>
      </div>
      <ConfirmDialog
        open={doomed >= 0}
        danger
        title={copy.questionDeleteTitle}
        body={copy.questionDeleteBody}
        confirmLabel={copy.questionDeleteConfirm}
        cancelLabel={text.cancel}
        busy={busy}
        onCancel={() => {
          setDeleting(null);
        }}
        onConfirm={() => void remove()}
      >
        {deleteError ? (
          <p role="alert" className="m-0 text-sm text-danger">
            {deleteError}
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
