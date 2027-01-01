// La pantalla de un cuestionario (D1), en su propia dirección. Sus preguntas, con la lista a un lado y la elegida al otro, y sus
// resultados. La pestaña va en la dirección (?vista=) y de dónde se llegó también (?clase= o ?unidad=, y sin ninguno es de todo el
// curso), para que Volver regrese ahí. Cambiar de pestaña no pierde una pregunta a medias. Salir o cambiar de pregunta sí avisa antes
import { Clock, EyeOff, PencilLine, Settings2, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import type { InstructorResult, QuizDetail } from '@/data/instructor/instructorApi';
import { afterMenu } from '@/features/admin/prices/afterMenu';
import { MoreButton } from '@/features/admin/prices/MoreButton';
import { UnsavedChangesAlert } from '@/features/shared/UnsavedChangesAlert';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { TextField } from '@/ui/components/field';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { SideDrawer } from '@/ui/components/side-drawer';
import { Tabs } from '@/ui/components/tabs';
import { LoadingState } from '@/ui/states/states';
import { afterDialog } from './course/courseActions';
import { HeldButton } from './course/HeldButton';
import { Loaded, StatusBadge } from './InstructorShared';
import {
  failureOf,
  failureText,
  minutesToSeconds,
  secondsToMinutes,
  text,
  useInstructorLoad,
} from './instructorState';
import { BackLink } from './lesson/BackLink';
import { PublishAsk } from './lesson/PublishAsk';
import { ScreenNote, type ScreenSaid } from './lesson/ScreenNote';
import type { SaveQuestion } from './QuestionForm';
import { QuizEditor, type OpenQuestion } from './QuizEditor';
import { QuizResultsTab } from './QuizResultsTab';
import { UnsavedScope } from './unsavedChanges';
import { useUnsavedChanges } from './useUnsavedChanges';

const copy = text.quizScreen;
const words = text.quizzes;

const VIEW_PARAM = 'vista';
const UNIT_PARAM = 'unidad';
type View = 'preguntas' | 'resultados';
/** El tiempo límite más largo que acepta la base, en minutos */
const MAX_MINUTES = 240;

/**
 * A dónde regresa, que es donde se abrió. Uno de una clase, a la pestaña Cuestionarios de su clase. Uno de una unidad, a la página
 * del curso con esa unidad en la dirección. Uno de todo el curso, a la pestaña Cuestionarios del curso
 */
function backOf(subjectId: string, search: string): { to: string; label: string } {
  const from = new URLSearchParams(search);
  const lessonId = from.get('clase');
  if (lessonId)
    return {
      to: `${text.lessonScreenPath(subjectId, lessonId)}?${VIEW_PARAM}=cuestionarios`,
      label: copy.backToLesson,
    };
  const unitId = from.get(UNIT_PARAM);
  const where = unitId
    ? new URLSearchParams({ [UNIT_PARAM]: unitId })
    : new URLSearchParams({ [VIEW_PARAM]: 'cuestionarios' });
  return { to: `${text.subjectPath(subjectId)}?${where.toString()}`, label: copy.backToCourse };
}

export function QuizEditorScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const { quizId = '' } = useParams();
  return <QuizScreen key={quizId} api={api} quizId={quizId} />;
}

function QuizScreen({ api, quizId }: { api: InstructorApi; quizId: string }) {
  const { subjectId = '' } = useParams();
  const { search } = useLocation();
  const back = backOf(subjectId, search);
  const quiz = useInstructorLoad(() => api.getQuiz(quizId), `quiz-${quizId}`);
  const ready = quiz.state.status === 'ready' ? quiz.state.value : null;
  // Publicar y el menú van junto al nombre. Los pone QuizParts, que es quien los sabe hacer
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ScreenHeader
        title={ready?.title ?? copy.loadingTitle}
        badges={
          <>
            <BackLink to={back.to}>{back.label}</BackLink>
            {ready ? <StatusBadge status={ready.status} masculine /> : null}
          </>
        }
        actions={<div ref={setActionsSlot} className="flex min-w-0 flex-wrap items-center gap-2" />}
      />
      <Loaded state={quiz.state} reload={quiz.reload} label={words.loadingLabel}>
        {(value) => (
          <QuizParts
            api={api}
            subjectId={subjectId}
            quiz={value}
            reload={quiz.reload}
            actionsSlot={actionsSlot}
          />
        )}
      </Loaded>
    </div>
  );
}

/** Lo que espera una respuesta antes de seguir */
type Asking =
  | { what: 'switch'; id: string | null }
  | { what: 'publish' }
  | { what: 'hide' }
  | { what: 'delete' };

function QuizParts({
  api,
  subjectId,
  quiz,
  reload,
  actionsSlot,
}: {
  api: InstructorApi;
  subjectId: string;
  quiz: QuizDetail;
  reload: () => void;
  actionsSlot: HTMLElement | null;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const view: View =
    new URLSearchParams(location.search).get(VIEW_PARAM) === 'resultados'
      ? 'resultados'
      : 'preguntas';
  const setView = (next: View) => {
    const search = new URLSearchParams(location.search);
    if (next === 'preguntas') search.delete(VIEW_PARAM);
    else search.set(VIEW_PARAM, next);
    void navigate(
      { search: search.toString(), hash: location.hash },
      { replace: true, preventScrollReset: true, state: location.state as unknown },
    );
  };
  const [note, setNote] = useState<ScreenSaid | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [gone, setGone] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState<OpenQuestion>({ key: 0, id: quiz.questions[0]?.id ?? null });
  const emptyId = useId();
  /** Guarda la pregunta abierta, para publicar con ella ya guardada */
  const saveQuestion = useRef<SaveQuestion>(null);

  const show = (id: string | null) => {
    setOpen((before) => ({ key: before.key + 1, id }));
  };
  const openQuestion = (id: string | null, force = false) => {
    if (dirty && !force && id !== open.id) setAsking({ what: 'switch', id });
    else show(id);
  };

  const setStatus = async (status: 'published' | 'hidden'): Promise<string | null> => {
    setBusy(true);
    const result: InstructorResult<unknown> = await api.setQuizStatus(quiz.id, status);
    setBusy(false);
    if (!result.ok) return failureText(failureOf(result));
    setNote({ kind: 'ok', text: status === 'published' ? copy.published : words.hidden });
    reload();
    return null;
  };
  const publish = async () => {
    setAsking(null);
    const failed = await setStatus('published');
    if (failed !== null) setNote({ kind: 'error', text: failed });
  };
  const saveAndPublish = async () => {
    setAsking(null);
    if (await saveQuestion.current?.()) {
      await publish();
      return;
    }
    // Lo que le falta se dice en la pregunta, que puede estar en la otra pestaña
    setNote({ kind: 'error', text: copy.publishAsk.stopped });
    if (view !== 'preguntas') setView('preguntas');
  };
  // El botón de publicar se va al publicar. El foco pasa al nombre, para no volver al inicio de la página
  const shownStatus = useRef(quiz.status);
  useEffect(() => {
    if (shownStatus.current === quiz.status) return;
    shownStatus.current = quiz.status;
    afterDialog(() => {
      const now = document.activeElement;
      if (now && now !== document.body && now.isConnected) return;
      document.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    });
  }, [quiz.status]);

  const confirm = async (run: () => Promise<string | null>) => {
    const failed = await run();
    setProblem(failed);
    if (failed === null) setAsking(null);
  };
  const remove = async (): Promise<string | null> => {
    setBusy(true);
    const result = await api.deleteQuiz(quiz.id);
    setBusy(false);
    if (!result.ok) return failureText(failureOf(result));
    // Primero se va lo de adentro, para que no pregunte por cambios de un cuestionario que ya no existe
    setGone(true);
    const back = backOf(subjectId, location.search);
    afterDialog(() => {
      void navigate(back.to, { state: location.state as unknown });
    });
    return null;
  };

  const empty = quiz.questions.length === 0;
  const publishes = quiz.status !== 'published';
  // La base solo borra un borrador que nadie ha contestado
  const deletable = quiz.status === 'draft' && !quiz.hasAttempts;
  // Un solo botón lleno. Con una pregunta a medias el lleno es guardarla
  const writing = view === 'preguntas' && (dirty || open.id === null);

  if (gone) return <LoadingState label={text.deleted} />;
  return (
    <>
      {actionsSlot
        ? createPortal(
            <>
              {publishes ? (
                <>
                  {empty ? (
                    <p
                      id={emptyId}
                      className="m-0 max-w-56 text-sm text-fg-muted max-sm:min-w-36 max-sm:flex-1"
                    >
                      {copy.noQuestions}
                    </p>
                  ) : null}
                  {/* Mientras publica no suelta el foco, para regresar a él si el servidor no lo acepta */}
                  <HeldButton
                    variant={writing ? 'secondary' : 'primary'}
                    held={busy}
                    disabled={empty}
                    aria-label={text.publishFor(quiz.title)}
                    aria-describedby={empty ? emptyId : undefined}
                    onClick={() => {
                      // Se publica lo guardado. Con una pregunta a medias primero se pregunta
                      if (dirty) setAsking({ what: 'publish' });
                      else void publish();
                    }}
                  >
                    {text.publish}
                  </HeldButton>
                </>
              ) : null}
              <Menu
                trigger={
                  <MoreButton
                    label={copy.menuFor(quiz.title)}
                    busy={busy}
                    className="border border-line bg-surface sm:size-10 pointer-coarse:size-touch"
                  />
                }
              >
                <MenuItem
                  onSelect={() => {
                    afterMenu(() => {
                      setSettings(true);
                    });
                  }}
                >
                  <PencilLine aria-hidden />
                  {words.dataTitle}
                </MenuItem>
                {publishes ? null : (
                  <MenuItem
                    onSelect={() => {
                      afterMenu(() => {
                        setProblem(null);
                        setAsking({ what: 'hide' });
                      });
                    }}
                  >
                    <EyeOff aria-hidden />
                    {text.hide}
                  </MenuItem>
                )}
                {deletable ? (
                  <>
                    <MenuSeparator />
                    <MenuItem
                      danger
                      onSelect={() => {
                        afterMenu(() => {
                          setProblem(null);
                          setAsking({ what: 'delete' });
                        });
                      }}
                    >
                      <Trash2 aria-hidden />
                      {copy.deleteItem}
                    </MenuItem>
                  </>
                ) : null}
              </Menu>
            </>,
            actionsSlot,
          )
        : null}
      <ScreenNote
        note={note}
        onClose={() => {
          setNote(null);
        }}
      />
      <Tabs<View>
        label={copy.tabsLabel}
        value={view}
        onChange={setView}
        keepVisited
        aside={
          <p className="m-0 flex items-center gap-1.5 text-sm text-fg-muted tabular-nums">
            <Clock aria-hidden className="size-4" />
            {quiz.timeLimitSeconds === null
              ? words.noLimit
              : copy.limit(Math.round(quiz.timeLimitSeconds / 60))}
          </p>
        }
        tabs={[
          {
            id: 'preguntas',
            label: copy.questions,
            ...(empty ? {} : { count: quiz.questions.length }),
            panel: (
              <div className="flex flex-col gap-4">
                {quiz.hasAttempts ? (
                  <p className="m-0 rounded-lg bg-primary-soft p-3 text-sm">{words.attemptsNote}</p>
                ) : null}
                <QuizEditor
                  api={api}
                  quiz={quiz}
                  open={open}
                  reload={reload}
                  onOpen={openQuestion}
                  onKept={(id) => {
                    setOpen((before) => ({ ...before, id }));
                  }}
                  onDirty={setDirty}
                  onSaid={setNote}
                  saveRef={saveQuestion}
                />
              </div>
            ),
          },
          {
            id: 'resultados',
            label: copy.results,
            panel: (
              <QuizResultsTab
                api={api}
                subjectId={subjectId}
                quiz={quiz}
                onEdit={(id) => {
                  setView('preguntas');
                  if (id !== open.id) openQuestion(id);
                }}
              />
            ),
          },
        ]}
      />
      <QuizSettings
        api={api}
        quiz={quiz}
        open={settings}
        onClose={() => {
          setSettings(false);
        }}
        onSaved={() => {
          setSettings(false);
          setNote({ kind: 'ok', text: text.saved });
          reload();
        }}
      />
      <UnsavedChangesAlert
        open={asking?.what === 'switch'}
        text={{ ...text.unsaved, body: copy.switchBody, leave: copy.switchLeave }}
        onStay={() => {
          setAsking(null);
        }}
        onLeave={() => {
          setAsking(null);
          if (asking?.what === 'switch') show(asking.id);
        }}
      />
      <PublishAsk
        open={asking?.what === 'publish'}
        body={copy.publishAsk.body}
        keeps={copy.publishAsk.keeps}
        saveLabel={copy.publishAsk.save}
        skipLabel={copy.publishAsk.skip}
        onSave={() => void saveAndPublish()}
        onSkip={() => void publish()}
        onCancel={() => {
          setAsking(null);
        }}
      />
      <ConfirmDialog
        open={asking?.what === 'hide'}
        danger
        title={copy.hideTitle}
        body={copy.hideBody}
        confirmLabel={text.hideConfirm}
        cancelLabel={text.cancel}
        busy={busy}
        onCancel={() => {
          setAsking(null);
        }}
        onConfirm={() => void confirm(() => setStatus('hidden'))}
      >
        <Problem text={problem} />
      </ConfirmDialog>
      <ConfirmDialog
        open={asking?.what === 'delete'}
        danger
        title={text.deleteConfirmTitle}
        body={text.deleteConfirmBody(quiz.title)}
        confirmLabel={text.deleteConfirm}
        cancelLabel={text.cancel}
        busy={busy}
        onCancel={() => {
          setAsking(null);
        }}
        onConfirm={() => void confirm(remove)}
      >
        <Problem text={problem} />
      </ConfirmDialog>
    </>
  );
}

function Problem({ text: message }: { text: string | null }) {
  return message === null ? null : (
    <p role="alert" className="m-0 text-sm text-danger">
      {message}
    </p>
  );
}

/** El nombre y el tiempo límite, en un cajón. Cerrarlo con algo escrito pregunta antes */
function QuizSettings({
  api,
  quiz,
  open,
  onClose,
  onSaved,
}: {
  api: InstructorApi;
  quiz: QuizDetail;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      <SideDrawer
        open={open}
        onClose={() => {
          if (busy) return;
          if (dirty) setLeaving(true);
          else onClose();
        }}
        title={words.dataTitle}
        icon={Settings2}
        closeLabel={copy.dataClose}
        footer={
          <Button type="submit" form={formId} disabled={busy || !dirty}>
            {busy ? text.saving : copy.dataSave}
          </Button>
        }
      >
        <UnsavedScope onChange={setDirty}>
          <SettingsForm api={api} quiz={quiz} id={formId} onBusy={setBusy} onSaved={onSaved} />
        </UnsavedScope>
      </SideDrawer>
      <UnsavedChangesAlert
        open={leaving}
        text={text.unsaved}
        onStay={() => {
          setLeaving(false);
        }}
        onLeave={() => {
          setLeaving(false);
          onClose();
        }}
      />
    </>
  );
}

function SettingsForm({
  api,
  quiz,
  id,
  onBusy,
  onSaved,
}: {
  api: InstructorApi;
  quiz: QuizDetail;
  id: string;
  onBusy: (busy: boolean) => void;
  onSaved: () => void;
}) {
  const savedLimit = secondsToMinutes(quiz.timeLimitSeconds);
  const [title, setTitle] = useState(quiz.title);
  const [limit, setLimit] = useState(savedLimit);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [limitError, setLimitError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const untouched = limit.trim() === savedLimit;
  useUnsavedChanges(title.trim() !== quiz.title || !untouched);

  const save = async () => {
    const seconds = minutesToSeconds(limit, MAX_MINUTES);
    const badTitle = title.trim() === '' ? copy.titleNeeded : null;
    const badLimit = !untouched && seconds === null ? (text.hints.invalid_time ?? '') : null;
    setTitleError(badTitle);
    setLimitError(badLimit);
    setProblem(null);
    if (badTitle !== null || badLimit !== null) return;
    onBusy(true);
    const result = await api.updateQuiz(
      quiz.id,
      title.trim(),
      untouched ? quiz.timeLimitSeconds : seconds === 'empty' ? null : seconds,
    );
    onBusy(false);
    if (result.ok) onSaved();
    else setProblem(failureText(failureOf(result)));
  };

  return (
    <form
      id={id}
      className="flex flex-col gap-4"
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        void save();
      }}
    >
      <TextField
        label={words.titleLabel}
        value={title}
        maxLength={120}
        error={titleError ?? undefined}
        onChange={(event) => {
          setTitle(event.target.value);
        }}
      />
      <TextField
        label={words.timeLabel}
        hint={words.limitHint}
        inputMode="numeric"
        autoComplete="off"
        value={limit}
        error={limitError ?? undefined}
        onChange={(event) => {
          setLimit(event.target.value);
        }}
      />
      <Problem text={problem} />
    </form>
  );
}
