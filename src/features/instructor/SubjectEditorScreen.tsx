// La página de un curso (D1). Primero su contenido, las unidades con sus clases, y cada clase se abre ahí mismo con su
// video, sus archivos y su cuestionario, sin otra pantalla. Al final, plegados, los datos del curso y los cuestionarios
// de todo el curso. La clase abierta queda en la dirección después de #, para poder guardarla y volver a ella. Un curso
// ajeno o que no existe contesta como no encontrado. El precio no se toca aquí, lo pone el admin. Una clase o una unidad
// se lleva a cualquier posición de una vez, y una clase que nunca se ha publicado se pasa a otra unidad del curso
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { usePreferences } from '@/app/preferences';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import {
  SERVER_UPDATE_NEEDED,
  type InstructorResult,
  type SubjectTree,
  type TreeBlock,
  type TreeLesson,
} from '@/data/instructor/instructorApi';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { TextAreaField, TextField } from '@/ui/components/field';
import { ActionNote, Loaded, MoveButtons, StatusActions, StatusBadge } from './InstructorShared';
import { LessonEditor } from './LessonEditor';
import { MovePanel, type MoveUnit } from './MovePanel';
import { QuizSection } from './QuizSection';
import { UnsavedScope } from './unsavedChanges';
import { useUnsavedChanges } from './useUnsavedChanges';
import {
  failureText,
  moved,
  movedTo,
  report,
  text,
  useActionNote,
  useInstructorLoad,
  type Failure,
} from './instructorState';

const copy = text.subject;
const LESSON_HASH = /^#clase-(.+)$/;
const NOTE_MS = 8000;

export function SubjectEditorScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const { subjectId = '' } = useParams();
  const tree = useInstructorLoad(() => api.getSubject(subjectId), `subject-${subjectId}`);
  // El admin llega desde su panel de cursos y regresa ahí. El instructor, a sus cursos
  const role = usePreferences((state) => state.role);
  const admin = role === 'admin' || role === 'owner';
  const home = admin ? panelsNav.paths.adminCourses : panelsNav.paths.instructorCourses;
  const ready = tree.state.status === 'ready' ? tree.state.value : null;
  return (
    <>
      <Button asChild variant="link" size="sm" className="self-start px-0">
        <Link to={home}>{admin ? copy.backToAdmin : copy.back}</Link>
      </Button>
      <ScreenHeader
        title={ready?.title ?? copy.loadingTitle}
        badges={ready ? <StatusBadge status={ready.status} masculine /> : undefined}
      />
      <Loaded state={tree.state} reload={tree.reload} label={copy.loadingLabel}>
        {(value) => (
          <SubjectBody
            key={value.id}
            api={api}
            tree={value}
            home={home}
            needsApproval={!admin}
            reload={tree.reload}
          />
        )}
      </Loaded>
    </>
  );
}

type Act = <T>(
  run: () => Promise<InstructorResult<T>>,
  okText: string | ((value: T) => string),
) => Promise<boolean>;
type Kind = 'subject' | 'block' | 'lesson';
type DeleteKind = (kind: Kind, id: string) => Promise<string | null>;
type SetStatus = (kind: Kind, id: string, status: 'published' | 'hidden') => void;
type MoveLesson = (lessonId: string, unitId: string) => Promise<boolean>;

/** Lo que conserva el foco cuando se va el botón que lo tenía */
function focusOf(kind: Kind, id: string): HTMLElement | null {
  if (kind === 'lesson') return document.querySelector(`button[aria-controls="clase-${id}"]`);
  return document.getElementById(kind === 'block' ? `unidad-${id}` : 'curso-contenido');
}

/** La clase abierta, según la dirección. Las que ya se abrieron se quedan puestas, para no cortar un video que sube */
function useOpenLesson() {
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  const open = LESSON_HASH.exec(hash)?.[1] ?? null;
  const [visited, setVisited] = useState<readonly string[]>(open ? [open] : []);
  if (open && !visited.includes(open)) setVisited([...visited, open]);
  const toggle = (id: string) => {
    void navigate(
      { hash: open === id ? '' : `#clase-${id}`, search },
      { replace: true, preventScrollReset: true },
    );
  };
  return { open, visited, toggle };
}

function SubjectBody({
  api,
  tree,
  home,
  needsApproval,
  reload,
}: {
  api: InstructorApi;
  tree: SubjectTree;
  /** A dónde regresar si se borra el curso */
  home: string;
  /** Lo que publica un instructor y nunca se ha aprobado espera al administrador */
  needsApproval: boolean;
  reload: () => void;
}) {
  const { note, setNote } = useActionNote();
  // El aviso va pegado arriba, así que lo que salió bien se quita solo para no tapar. Una falla se queda
  useEffect(() => {
    if (note?.kind !== 'ok') return;
    const timer = setTimeout(() => {
      setNote(null);
    }, NOTE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [note, setNote]);
  const [busy, setBusy] = useState(false);
  const lessons = useOpenLesson();
  const navigate = useNavigate();

  // Al llegar por el enlace de una clase, su renglón sube a la vista. Solo al llegar, no en cada clic
  const list = useRef<HTMLUListElement>(null);
  const [arrival] = useState(lessons.open);
  useEffect(() => {
    if (!arrival) return;
    const frame = requestAnimationFrame(() => {
      const row = list.current?.querySelector<HTMLElement>(
        `[data-lesson="${CSS.escape(arrival)}"]`,
      );
      row?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
      if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'start' });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [arrival]);

  /** Corre una acción con la nota, y recarga si salió bien */
  const act: Act = async (run, okText) => {
    setBusy(true);
    const result = await run();
    setBusy(false);
    const said = typeof okText === 'string' ? okText : result.ok ? okText(result.value) : '';
    const good = report(setNote, result, said);
    if (good) reload();
    return good;
  };

  const setStatus: SetStatus = (kind, id, status) => {
    void act(
      async () => {
        const result = await api.setStatus(kind, id, status);
        // Lo que espera aprobación ya no tiene botón de publicar, y el foco se quedaría en nada
        if (needsApproval && result.ok && result.value === 'pending')
          focusOf(kind, id)?.focus({ preventScroll: true });
        return result;
      },
      (now) =>
        now === 'pending' ? text.submitted : now === 'hidden' ? text.hidden : text.published,
    );
  };

  const deleteKind: DeleteKind = async (kind, id) => {
    const result = await api.deleteItem(kind, id);
    if (!result.ok)
      return failureText({ reason: result.reason, hint: result.hint } satisfies Failure);
    // Los archivos de lo borrado salen del cubo. Si falla, quedan pendientes y salen en el próximo
    void api.sweepLessonFiles();
    if (kind === 'subject') {
      void navigate(home);
      return null;
    }
    setNote({ kind: 'ok', text: text.deleted });
    if (lessons.open === id) lessons.toggle(id);
    // Lo borrado se lleva el foco, así que pasa al título de su unidad o al del contenido
    const unit = kind === 'lesson' && tree.blocks.find((b) => b.lessons.some((l) => l.id === id));
    document.getElementById(unit ? `unidad-${unit.id}` : 'curso-contenido')?.focus();
    reload();
    return null;
  };

  const blockIds = tree.blocks.map((b) => b.id);
  const units: MoveUnit[] = tree.blocks.map((b) => ({ id: b.id, title: b.title }));

  /** Pasa una clase a otra unidad. Si el servidor todavía no trae la función, lo dice claro y no cambia nada */
  const moveLesson: MoveLesson = async (lessonId, unitId) => {
    setBusy(true);
    const result = await api.moveLesson(lessonId, unitId);
    setBusy(false);
    if (!result.ok && result.hint === SERVER_UPDATE_NEEDED) {
      setNote({ kind: 'error', text: text.move.updateNeeded });
      return false;
    }
    const unit = units.find((item) => item.id === unitId);
    const good = report(setNote, result, text.move.lessonMoved(unit?.title ?? ''));
    if (good) reload();
    return good;
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <StatusActions
          only="status"
          noun={copy.noun}
          what={tree.title}
          status={tree.status}
          busy={busy}
          needsApproval={needsApproval}
          confirmHide={{ title: text.hideConfirmTitle, body: text.hideConfirmBody(tree.title) }}
          onSetStatus={(status) => {
            setStatus('subject', tree.id, status);
          }}
        />
      </div>
      {/* Pegado arriba, porque lo que se publica o se mueve puede estar muy abajo */}
      <div className={note ? 'sticky top-20 z-10 self-start shadow-md lg:top-28' : 'contents'}>
        <ActionNote note={note} />
      </div>
      <section aria-labelledby="curso-contenido" className="flex flex-col gap-4">
        <h2
          id="curso-contenido"
          tabIndex={-1}
          className="scroll-mt-24 outline-none text-2xl font-extrabold tracking-tight text-heading"
        >
          {copy.structureTitle}
        </h2>
        {tree.blocks.length === 0 ? <p className="text-fg-muted">{copy.structureEmpty}</p> : null}
        <ul ref={list} className="m-0 flex list-none flex-col gap-5 p-0">
          {tree.blocks.map((block, index) => (
            <BlockItem
              key={block.id}
              api={api}
              block={block}
              index={index}
              count={tree.blocks.length}
              busy={busy}
              needsApproval={needsApproval}
              act={act}
              setStatus={setStatus}
              deleteKind={deleteKind}
              lessons={lessons}
              reload={reload}
              units={units}
              moveLesson={moveLesson}
              onMove={(by) => {
                const next = moved(blockIds, index, by);
                if (next) void act(() => api.reorder('block', tree.id, next), text.moved);
              }}
              onMoveTo={(to) => {
                const next = movedTo(blockIds, index, to);
                return next
                  ? act(() => api.reorder('block', tree.id, next), text.moved)
                  : Promise.resolve(false);
              }}
            />
          ))}
        </ul>
        <AddForm
          label={copy.newBlockTitle}
          button={copy.newBlockButton}
          startOpen={tree.blocks.length === 0}
          busy={busy}
          onAdd={(title) => act(() => api.createBlock(tree.id, title, ''), copy.blockAdded)}
        />
      </section>
      <Disclosure title={copy.dataTitle} summary={copy.dataHint}>
        <SubjectData api={api} tree={tree} busy={busy} act={act} deleteKind={deleteKind} />
      </Disclosure>
      <Disclosure lazy title={copy.quizzesTitle} summary={copy.quizzesHint}>
        <QuizSection api={api} scope="subject" scopeId={tree.id} />
      </Disclosure>
    </div>
  );
}

function SubjectData({
  api,
  tree,
  busy,
  act,
  deleteKind,
}: {
  api: InstructorApi;
  tree: SubjectTree;
  busy: boolean;
  act: Act;
  deleteKind: DeleteKind;
}) {
  const [title, setTitle] = useState(tree.title);
  const [description, setDescription] = useState(tree.description);
  // Al borrar el curso se sale de la página, y ahí ya no hay nada que perder
  const [leaving, setLeaving] = useState(false);
  useUnsavedChanges(
    !leaving && (title.trim() !== tree.title || description.trim() !== tree.description),
  );
  const save = (event: SyntheticEvent) => {
    event.preventDefault();
    void act(() => api.updateSubject(tree.id, title.trim(), description.trim()), text.saved);
  };
  return (
    <>
      <form className="flex flex-col gap-3" onSubmit={save}>
        <TextField
          label={copy.titleLabel}
          value={title}
          maxLength={120}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <TextAreaField
          label={text.descriptionLabel}
          value={description}
          maxLength={2000}
          onChange={(event) => {
            setDescription(event.target.value);
          }}
        />
        <div>
          <Button type="submit" disabled={busy || title.trim() === ''}>
            {busy ? text.saving : text.save}
          </Button>
        </div>
      </form>
      <StatusActions
        only="delete"
        noun={copy.noun}
        what={tree.title}
        status={tree.status}
        busy={busy}
        onDelete={async () => {
          setLeaving(true);
          const message = await deleteKind('subject', tree.id);
          if (message !== null) setLeaving(false);
          return message;
        }}
      />
    </>
  );
}

function BlockItem({
  api,
  block,
  index,
  count,
  busy,
  needsApproval,
  act,
  setStatus,
  deleteKind,
  lessons,
  reload,
  units,
  moveLesson,
  onMove,
  onMoveTo,
}: {
  api: InstructorApi;
  block: TreeBlock;
  index: number;
  count: number;
  busy: boolean;
  needsApproval: boolean;
  act: Act;
  setStatus: SetStatus;
  deleteKind: DeleteKind;
  lessons: ReturnType<typeof useOpenLesson>;
  reload: () => void;
  /** Las unidades del curso, para pasar una clase a otra */
  units: readonly MoveUnit[];
  moveLesson: MoveLesson;
  onMove: (by: -1 | 1) => void;
  /** Lleva la unidad a cualquier posición del curso. true si quedó guardado */
  onMoveTo: (to: number) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(block.title);
  useUnsavedChanges(editing && title.trim() !== block.title);
  const [quizzes, setQuizzes] = useState<'unseen' | 'open' | 'closed'>('unseen');
  const lessonIds = block.lessons.map((l) => l.id);

  const saveBlock = (event: SyntheticEvent) => {
    event.preventDefault();
    void act(() => api.updateBlock(block.id, title.trim(), block.description), text.saved).then(
      (good) => {
        if (good) setEditing(false);
      },
    );
  };

  return (
    <li className="relative flex flex-col gap-3 rounded-b-[1.3rem] border border-line bg-surface px-4 pt-6 pb-4 before:absolute before:-inset-x-px before:-top-px before:h-1.5 before:bg-primary before:content-[''] sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          id={`unidad-${block.id}`}
          tabIndex={-1}
          className="min-w-0 scroll-mt-24 outline-none text-xl font-extrabold tracking-tight text-heading"
        >
          {block.title}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={block.status} />
          <StatusActions
            only="status"
            what={block.title}
            status={block.status}
            busy={busy}
            needsApproval={needsApproval}
            onSetStatus={(status) => {
              setStatus('block', block.id, status);
            }}
          />
          {/* Juntos, para que en el teléfono las flechas no bajen solas a otro renglón */}
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={editing}
              aria-label={copy.blockEdit(block.title)}
              onClick={() => {
                setEditing(!editing);
                setTitle(block.title);
              }}
            >
              {editing ? text.cancel : text.edit}
            </Button>
            <MoveButtons
              what={block.title}
              index={index}
              count={count}
              busy={busy}
              onMove={onMove}
            />
          </div>
        </div>
      </div>
      {editing ? (
        <div className="flex flex-col gap-3 rounded-lg bg-muted p-3">
          <form className="flex flex-wrap items-end gap-2" onSubmit={saveBlock}>
            <TextField
              className="min-w-0 flex-1 basis-56"
              label={copy.blockTitle}
              value={title}
              maxLength={120}
              onChange={(event) => {
                setTitle(event.target.value);
              }}
            />
            <Button type="submit" size="sm" disabled={busy || title.trim() === ''}>
              {text.save}
            </Button>
          </form>
          {count > 1 ? (
            <MovePanel
              // Al cambiar de lugar vuelve a empezar con su posición nueva
              key={index}
              label={text.move.blockGroup(block.title)}
              positionLabel={text.move.blockPosition}
              index={index}
              count={count}
              busy={busy}
              onPosition={onMoveTo}
              onClose={() => {
                setEditing(false);
              }}
            />
          ) : null}
          <StatusActions
            only="delete"
            noun={copy.blockNoun}
            what={block.title}
            status={block.status}
            busy={busy}
            onDelete={() => deleteKind('block', block.id)}
          />
        </div>
      ) : null}
      {block.lessons.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.lessonsEmpty}</p>
      ) : (
        <ul
          aria-label={copy.lessonsLabel(block.title)}
          className="m-0 flex list-none flex-col divide-y divide-line border-y border-line p-0"
        >
          {block.lessons.map((lesson, lessonIndex) => (
            <LessonRow
              key={lesson.id}
              api={api}
              lesson={lesson}
              index={lessonIndex}
              count={block.lessons.length}
              busy={busy}
              needsApproval={needsApproval}
              open={lessons.open === lesson.id}
              visited={lessons.visited.includes(lesson.id)}
              onToggle={() => {
                lessons.toggle(lesson.id);
              }}
              onMove={(by) => {
                const next = moved(lessonIds, lessonIndex, by);
                if (next) void act(() => api.reorder('lesson', block.id, next), text.moved);
              }}
              onMoveTo={(to) => {
                const next = movedTo(lessonIds, lessonIndex, to);
                return next
                  ? act(() => api.reorder('lesson', block.id, next), text.moved)
                  : Promise.resolve(false);
              }}
              units={units}
              unitId={block.id}
              onMoveUnit={(unitId) => moveLesson(lesson.id, unitId)}
              onSetStatus={(status) => {
                setStatus('lesson', lesson.id, status);
              }}
              onDelete={() => deleteKind('lesson', lesson.id)}
              onChanged={reload}
            />
          ))}
        </ul>
      )}
      <AddForm
        label={copy.newLessonTitle}
        accessibleLabel={copy.newLessonLabel(block.title)}
        button={copy.newLessonButton}
        accessibleButton={copy.newLessonFor(block.title)}
        startOpen={block.lessons.length === 0}
        busy={busy}
        onAdd={(value) => act(() => api.createLesson(block.id, value, '', null), copy.lessonAdded)}
      >
        <Button
          variant="ghost"
          aria-expanded={quizzes === 'open'}
          aria-label={copy.blockQuizzesFor(block.title)}
          onClick={() => {
            setQuizzes(quizzes === 'open' ? 'closed' : 'open');
          }}
        >
          {copy.blockQuizzes}
        </Button>
      </AddForm>
      {/* Ya abiertos se quedan puestos, para no perder una pregunta a medias */}
      {quizzes === 'unseen' ? null : (
        <div
          role="group"
          aria-label={copy.blockQuizzesFor(block.title)}
          hidden={quizzes === 'closed'}
        >
          <QuizSection api={api} scope="block" scopeId={block.id} />
        </div>
      )}
    </li>
  );
}

function LessonRow({
  api,
  lesson,
  index,
  count,
  busy,
  needsApproval,
  open,
  visited,
  onToggle,
  onMove,
  onMoveTo,
  units,
  unitId,
  onMoveUnit,
  onSetStatus,
  onDelete,
  onChanged,
}: {
  api: InstructorApi;
  lesson: TreeLesson;
  index: number;
  count: number;
  busy: boolean;
  needsApproval: boolean;
  open: boolean;
  visited: boolean;
  onToggle: () => void;
  onMove: (by: -1 | 1) => void;
  onMoveTo: (to: number) => Promise<boolean>;
  units: readonly MoveUnit[];
  unitId: string;
  onMoveUnit: (unitId: string) => Promise<boolean>;
  onSetStatus: (status: 'published' | 'hidden') => void;
  onDelete: () => Promise<string | null>;
  onChanged: () => void;
}) {
  const bodyId = `clase-${lesson.id}`;
  const [moving, setMoving] = useState(false);
  // Pasarla a otra unidad vuelve a montar su editor, y eso cortaría un video que sube o perdería algo sin guardar
  const [editorBusy, setEditorBusy] = useState(false);
  // El instructor cambia de unidad lo que nunca se ha publicado. Lo demás lo mueve el administrador, y la base lo revisa
  const unitFree = !needsApproval || lesson.status === 'draft' || lesson.status === 'pending';
  const canMove = count > 1 || units.length > 1;
  return (
    <li data-lesson={lesson.id} className="flex scroll-mt-20 flex-col gap-3 py-3 lg:scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          className="flex min-h-touch min-w-0 flex-1 basis-56 items-center gap-3 rounded-lg text-left hover:bg-muted"
        >
          <ChevronDown
            aria-hidden
            className={cn(
              'size-5 shrink-0 text-fg-muted transition-transform',
              open ? 'rotate-180' : '',
            )}
          />
          <span className="flex min-w-0 flex-col">
            <span className="font-bold text-fg">{lesson.title}</span>
            <span className="text-sm text-fg-muted">
              {copy.lessonMeta(lesson.assetCount, lesson.quizCount)}
            </span>
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={lesson.status} />
          <StatusActions
            only="status"
            what={lesson.title}
            status={lesson.status}
            busy={busy}
            needsApproval={needsApproval}
            onSetStatus={onSetStatus}
          />
          <MoveButtons
            what={lesson.title}
            index={index}
            count={count}
            busy={busy}
            onMove={onMove}
          />
          {canMove ? (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={moving}
              aria-label={text.move.lessonFor(lesson.title)}
              onClick={() => {
                setMoving(!moving);
              }}
            >
              {text.move.button}
            </Button>
          ) : null}
        </div>
      </div>
      {moving ? (
        <MovePanel
          key={`${unitId}-${String(index)}`}
          label={text.move.lessonGroup(lesson.title)}
          positionLabel={text.move.lessonPosition}
          index={index}
          count={count}
          units={unitFree && !editorBusy ? units : undefined}
          unitId={unitId}
          unitNote={
            units.length < 2
              ? undefined
              : !unitFree
                ? text.move.publishedNote
                : editorBusy
                  ? text.move.busyNote
                  : undefined
          }
          busy={busy}
          onPosition={onMoveTo}
          onUnit={onMoveUnit}
          onClose={() => {
            setMoving(false);
          }}
        />
      ) : null}
      <div id={bodyId} hidden={!open}>
        {visited ? (
          <UnsavedScope onChange={setEditorBusy}>
            <LessonEditor
              api={api}
              lessonId={lesson.id}
              status={lesson.status}
              onChanged={onChanged}
              onDelete={onDelete}
              open={open}
            />
          </UnsavedScope>
        ) : null}
      </div>
    </li>
  );
}

/**
 * Un botón que al tocarlo pide el nombre. Lo usan las unidades y las clases nuevas. Donde todavía no hay ninguna el nombre
 * ya sale pedido. Después de agregar se queda abierto, para seguir con la siguiente
 */
function AddForm({
  label,
  accessibleLabel,
  button,
  accessibleButton,
  startOpen,
  busy,
  onAdd,
  children,
}: {
  label: string;
  accessibleLabel?: string;
  button: string;
  accessibleButton?: string;
  startOpen: boolean;
  busy: boolean;
  onAdd: (title: string) => Promise<boolean>;
  /** Lo que va junto al botón */
  children?: ReactNode;
}) {
  const [title, setTitle] = useState('');
  const [open, setOpen] = useState(startOpen);
  const [asked, setAsked] = useState(false);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (title.trim() === '') return;
    void onAdd(title.trim()).then((good) => {
      if (good) setTitle('');
    });
  };
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          aria-label={accessibleButton}
          onClick={() => {
            setOpen(true);
            setAsked(true);
          }}
        >
          {button}
        </Button>
        {children}
      </div>
    );
  }
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
      <TextField
        className="min-w-0 flex-1 basis-56 sm:max-w-md"
        label={label}
        aria-label={accessibleLabel}
        autoFocus={asked}
        value={title}
        maxLength={120}
        onChange={(event) => {
          setTitle(event.target.value);
        }}
      />
      <Button type="submit" variant="secondary" disabled={busy || title.trim() === ''}>
        {button}
      </Button>
      {children}
    </form>
  );
}
