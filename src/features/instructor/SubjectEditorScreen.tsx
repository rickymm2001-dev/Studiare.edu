// La página de un curso (D1). Primero su contenido, las unidades con sus clases, y cada clase se abre ahí mismo con su
// video, sus archivos y su cuestionario, sin otra pantalla. Al final, plegados, los datos del curso y los cuestionarios
// de todo el curso. La clase abierta queda en la dirección después de #, para poder guardarla y volver a ella. Un curso
// ajeno o que no existe contesta como no encontrado. El precio no se toca aquí, lo pone el admin. Una clase o una unidad
// se lleva a cualquier posición de una vez, y una clase que nunca se ha publicado se pasa a otra unidad del curso, sola o
// junto con otras que se eligen con sus casillas. Una unidad crea de una vez una clase por cada video que se elige y sube
// sus videos (BulkLessonUpload). Mientras sube, el renglón de esa clase no deja abrirla, moverla ni enviarla, y después dice
// que su video se está procesando o que quedó a medias, en vez de que está vacía. El administrador confirma antes de pasar
// a otra unidad algo que ya ven los alumnos. Lo enviado a aprobación se puede retirar, y todo lo que sigue en borrador se
// envía de una vez desde arriba
import { ChevronDown, FileVideo, ListChecks, Move } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { usePreferences } from '@/app/preferences';
import { isFeatureEnabled } from '@/config/featureFlags';
import { courseDeletionApi } from '@/data/courses/deletion/api';
import type { CourseDeletionApi } from '@/data/courses/deletion/types';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import {
  SERVER_UPDATE_NEEDED,
  type InstructorResult,
  type SubjectTree,
  type TreeBlock,
  type TreeLesson,
} from '@/data/instructor/instructorApi';
import { readKeptUpload } from '@/data/video/uploadMemory';
import { afterMenu } from '@/features/admin/prices/afterMenu';
import { MoreButton } from '@/features/admin/prices/MoreButton';
import { CourseDeletionSection } from '@/features/courseDeletion/InstructorDeletions';
import { useDeletions } from '@/features/courseDeletion/useDeletions';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { TextAreaField, TextField } from '@/ui/components/field';
import { Menu, MenuItem } from '@/ui/components/menu';
import { BulkLessonUpload } from './BulkLessonUpload';
import { courseOriginFor, courseOriginSearch } from './courseOrigin';
import {
  ActionNote,
  ConfirmPanel,
  Loaded,
  MoveButtons,
  StatusActions,
  StatusBadge,
} from './InstructorShared';
import { LessonEditor } from './LessonEditor';
import { LESSON_TITLE_MAX } from './lessonLimits';
import { MoveManyPanel, MovePanel, type MoveConfirm, type MoveUnit } from './MovePanel';
import { QuizSection } from './QuizSection';
import { submitDrafts, type DraftStep } from './submitDrafts';
import { UnsavedScope } from './unsavedChanges';
import { useUnsavedChanges } from './useUnsavedChanges';
import {
  failureOf,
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
/** El tope que la base le pone a la descripción de una unidad (instr_create_block e instr_update_block) */
const BLOCK_DESCRIPTION_MAX = 4000;

export function SubjectEditorScreen({
  api = instructorApi,
  deletion = courseDeletionApi,
  deletionEnabled = isFeatureEnabled('courseDeletion'),
}: {
  api?: InstructorApi;
  deletion?: CourseDeletionApi;
  /** Por omisión manda la bandera courseDeletion. Apagada no sale el botón ni se pide nada */
  deletionEnabled?: boolean;
}) {
  const { subjectId = '' } = useParams();
  const tree = useInstructorLoad(() => api.getSubject(subjectId), `subject-${subjectId}`);
  // Se regresa al panel de donde se llegó. El admin que da clases y entra desde Mis cursos vuelve ahí, y desde su
  // panel de cursos vuelve a Cursos, a la misma parte de la cola si venía de ella. Sin origen, el admin regresa a su panel
  // y el instructor a sus cursos
  const role = usePreferences((state) => state.role);
  const admin = role === 'admin' || role === 'owner';
  const navState: unknown = useLocation().state;
  const toAdmin = courseOriginFor(admin, navState) === 'admin';
  // Solo la cola Por aprobar manda su lugar
  const queue = toAdmin ? courseOriginSearch(navState) : '';
  const home = toAdmin
    ? `${panelsNav.paths.adminCourses}${queue}`
    : panelsNav.paths.instructorCourses;
  const back = toAdmin ? (queue === '' ? copy.backToAdmin : copy.backToApprovals) : copy.back;
  const ready = tree.state.status === 'ready' ? tree.state.value : null;
  // Lo que se hace con el curso entero va en el renglón de volver. Lo pone SubjectBody, que es quien lo sabe hacer
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Button asChild variant="link" size="sm" className="px-0">
          <Link to={home}>{back}</Link>
        </Button>
        <div ref={setActionsSlot} className="flex min-w-0 flex-wrap items-center gap-3" />
      </div>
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
            actionsSlot={actionsSlot}
            home={home}
            needsApproval={!admin}
            reload={tree.reload}
            deletion={deletion}
            deletionEnabled={deletionEnabled}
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
type Withdraw = (kind: Kind, id: string) => void;
type MoveLesson = (lessonId: string, unitId: string) => Promise<boolean>;
/**
 * Pasa varias clases a otra unidad. Devuelve cuántas pasaron y el aviso que se dio. onProgress dice cuántas ya se
 * intentaron
 */
type MoveLessons = (
  lessons: readonly { id: string; title: string }[],
  unitId: string,
  onProgress?: (done: number) => void,
) => Promise<{ moved: number; said: string }>;
/** Avisa qué clase de una unidad está subiendo su video desde Subir varias clases, o null */
type BulkActive = (blockId: string, lessonId: string | null) => void;

/** Lo que ya ven los alumnos. El administrador lo cambia de unidad, y eso cambia lo que ve quien compró cada unidad */
const seenByStudents = (lesson: { status: TreeLesson['status'] }) =>
  lesson.status !== 'draft' && lesson.status !== 'pending';

/** Lo que conserva el foco cuando se va el botón que lo tenía */
function focusOf(kind: Kind, id: string): HTMLElement | null {
  if (kind === 'lesson') return document.querySelector(`button[aria-controls="clase-${id}"]`);
  return document.getElementById(kind === 'block' ? `unidad-${id}` : 'curso-contenido');
}

/**
 * Lo que sigue en borrador, en el orden en que se puede enviar. Primero las clases de una unidad, luego la unidad, y al
 * final el curso, porque la base pide que una unidad tenga una clase enviada y un curso una unidad enviada. Lo pendiente,
 * lo publicado y lo escondido no entra, ni la clase cuyo video todavía sube desde Subir varias clases
 */
function draftsOf(tree: SubjectTree, uploading: ReadonlySet<string>): DraftStep[] {
  const steps: DraftStep[] = [];
  for (const block of tree.blocks) {
    for (const lesson of block.lessons) {
      if (lesson.status === 'draft' && !uploading.has(lesson.id))
        steps.push({
          kind: 'lesson',
          id: lesson.id,
          what: text.submitAll.lesson(lesson.title),
          unitId: block.id,
        });
    }
    if (block.status === 'draft')
      steps.push({ kind: 'block', id: block.id, what: text.submitAll.unit(block.title) });
  }
  if (tree.status === 'draft')
    steps.push({ kind: 'subject', id: tree.id, what: text.submitAll.course(tree.title) });
  return steps;
}

/** La clase abierta, según la dirección. Las que ya se abrieron se quedan puestas, para no cortar un video que sube */
function useOpenLesson() {
  const location = useLocation();
  const { hash, search } = location;
  const state: unknown = location.state;
  const navigate = useNavigate();
  const open = LESSON_HASH.exec(hash)?.[1] ?? null;
  const [visited, setVisited] = useState<readonly string[]>(open ? [open] : []);
  if (open && !visited.includes(open)) setVisited([...visited, open]);
  const toggle = (id: string) => {
    // El state guarda de qué panel se llegó (courseOrigin). Abrir una clase no lo pierde
    void navigate(
      { hash: open === id ? '' : `#clase-${id}`, search },
      { replace: true, preventScrollReset: true, state },
    );
  };
  return { open, visited, toggle };
}

function SubjectBody({
  api,
  tree,
  actionsSlot,
  home,
  needsApproval,
  reload,
  deletion,
  deletionEnabled,
}: {
  api: InstructorApi;
  tree: SubjectTree;
  /** El lugar de arriba, junto a volver, donde van las acciones del curso. null mientras se monta */
  actionsSlot: HTMLElement | null;
  /** A dónde regresar si se borra el curso */
  home: string;
  /** Lo que publica un instructor y nunca se ha aprobado espera al administrador */
  needsApproval: boolean;
  reload: () => void;
  deletion: CourseDeletionApi;
  deletionEnabled: boolean;
}) {
  // Solo el instructor lo solicita. El administrador elimina desde Cursos y precios
  const deletions = useDeletions(deletionEnabled && needsApproval, () => deletion.mine());
  const removed =
    deletions.state.status === 'ready' &&
    deletions.state.value.removed.some((course) => course.subjectId === tree.id);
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

  /**
   * Regresa a borrador lo que espera aprobación. Una unidad o un curso se llevan lo que tenían dentro en espera,
   * y el aviso lo dice. Si el servidor todavía no lo permite, lo dice claro
   */
  const withdraw: Withdraw = (kind, id) => {
    void (async () => {
      setBusy(true);
      const result = await api.withdrawFromApproval(kind, id);
      setBusy(false);
      if (!result.ok && result.hint === SERVER_UPDATE_NEEDED) {
        setNote({ kind: 'error', text: text.withdrawUpdateNeeded });
        return;
      }
      const done = kind === 'lesson' ? text.withdrawn : text.withdrawnWithin;
      if (report(setNote, result, done)) reload();
    })();
  };

  // La clase de cada unidad que está subiendo su video desde Subir varias clases. Puede haber una por unidad
  const [bulkActive, setBulkActive] = useState<Readonly<Record<string, string>>>({});
  const markBulkActive = useCallback<BulkActive>((blockId, lessonId) => {
    setBulkActive((before) => {
      if ((before[blockId] ?? null) === lessonId) return before;
      const rest = Object.entries(before).filter(([key]) => key !== blockId);
      return Object.fromEntries(lessonId === null ? rest : [...rest, [blockId, lessonId]]);
    });
  }, []);
  const uploading = new Set(Object.values(bulkActive));
  // Las clases cuyo video subió completo desde Subir varias clases en esta visita. La base las cuenta hasta que el video
  // se procesa, así que mientras tanto su renglón dice que se está procesando y no que está vacía
  const [uploaded, setUploaded] = useState<ReadonlySet<string>>(new Set());
  const markUploaded = useCallback((lessonId: string) => {
    setUploaded((before) => (before.has(lessonId) ? before : new Set(before).add(lessonId)));
  }, []);

  // Enviar de una vez todo lo que sigue en borrador. Solo el instructor, porque el administrador publica directo
  const drafts = needsApproval ? draftsOf(tree, uploading) : [];
  const [askingAll, setAskingAll] = useState(false);
  const [sendingAll, setSendingAll] = useState(false);
  const submitAll = async () => {
    setAskingAll(false);
    setSendingAll(true);
    setBusy(true);
    // Un rechazo no detiene lo demás. Se salta solo lo que depende de lo rechazado, y al final sale un solo aviso
    const outcome = await submitDrafts(drafts, async (step) => {
      const result = await api.setStatus(step.kind, step.id, 'published');
      return result.ok ? null : failureText(failureOf(result));
    });
    setSendingAll(false);
    setBusy(false);
    setNote(
      outcome.failed.length === 0
        ? { kind: 'ok', text: text.submitAll.done(outcome.sent) }
        : {
            kind: 'error',
            text: text.submitAll.partial(outcome.sent, outcome.failed, outcome.skipped),
          },
    );
    // El botón puede irse al no quedar borradores, y el foco se quedaría en nada
    focusOf('subject', tree.id)?.focus({ preventScroll: true });
    // Se vuelve a leer aunque algo no se haya enviado, porque lo demás sí cambió
    reload();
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
  const units: MoveUnit[] = tree.blocks.map((b) => ({
    id: b.id,
    title: b.title,
    status: b.status,
  }));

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

  /**
   * Pasa varias clases a otra unidad, de una en una y en el orden en que estaban, así llegan al final en ese orden. Una
   * que la base rechaza no detiene a las demás. Al final sale un solo aviso con las que pasaron y, por cada motivo, las
   * que no. Si el servidor todavía no trae la función, lo dice claro y no sigue, porque con las demás pasaría lo mismo
   */
  const moveLessons: MoveLessons = async (items, unitId, onProgress) => {
    setBusy(true);
    const moved: string[] = [];
    const failed: { title: string; why: string }[] = [];
    for (const [index, item] of items.entries()) {
      const result = await api.moveLesson(item.id, unitId);
      onProgress?.(index + 1);
      if (result.ok) {
        moved.push(item.title);
        continue;
      }
      if (result.hint === SERVER_UPDATE_NEEDED) {
        setBusy(false);
        setNote({ kind: 'error', text: text.move.updateNeeded });
        if (moved.length > 0) reload();
        return { moved: moved.length, said: text.move.updateNeeded };
      }
      failed.push({ title: item.title, why: failureText(failureOf(result)) });
    }
    setBusy(false);
    const unit = units.find((item) => item.id === unitId)?.title ?? '';
    const said =
      failed.length === 0
        ? text.moveMany.done(unit, moved)
        : text.moveMany.partial(unit, moved, failed);
    setNote({ kind: failed.length === 0 ? 'ok' : 'error', text: said });
    if (moved.length > 0) reload();
    return { moved: moved.length, said };
  };

  const courseActions = (
    <>
      {/* Eliminado, su estado solo cambia cuando un administrador lo restaura */}
      {removed ? null : (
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
          onWithdraw={() => {
            withdraw('subject', tree.id);
          }}
        />
      )}
      {/* Con un solo borrador ya está su propio botón. Esto es para no ir uno por uno */}
      {drafts.length > 1 ? (
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          aria-expanded={askingAll}
          onClick={() => {
            setAskingAll(true);
          }}
        >
          {sendingAll ? text.submitAll.working : text.submitAll.button}
        </Button>
      ) : null}
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      {actionsSlot ? createPortal(courseActions, actionsSlot) : null}
      {askingAll && drafts.length > 1 ? (
        <ConfirmPanel
          tone="primary"
          title={text.submitAll.title}
          body={text.submitAll.body(
            drafts.filter((step) => step.kind === 'lesson').length,
            drafts.filter((step) => step.kind === 'block').length,
            drafts.some((step) => step.kind === 'subject'),
          )}
          confirmLabel={text.submitAll.confirm}
          busy={busy}
          onCancel={() => {
            setAskingAll(false);
          }}
          onConfirm={() => void submitAll()}
        />
      ) : null}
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
              subjectId={tree.id}
              courseOnSale={tree.status === 'published'}
              block={block}
              index={index}
              count={tree.blocks.length}
              busy={busy}
              needsApproval={needsApproval}
              act={act}
              setStatus={setStatus}
              withdraw={withdraw}
              deleteKind={deleteKind}
              lessons={lessons}
              reload={reload}
              units={units}
              moveLesson={moveLesson}
              moveLessons={moveLessons}
              uploading={uploading}
              uploaded={uploaded}
              onBulkActive={markBulkActive}
              onUploaded={markUploaded}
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
          description={{
            label: copy.newBlockDescription,
            hint: copy.blockDescriptionHint,
          }}
          onAdd={(title, description) =>
            act(() => api.createBlock(tree.id, title, description), copy.blockAdded)
          }
        />
      </section>
      <Disclosure title={copy.dataTitle} summary={copy.dataHint}>
        <SubjectData api={api} tree={tree} busy={busy} act={act} deleteKind={deleteKind} />
      </Disclosure>
      <Disclosure lazy title={copy.quizzesTitle} summary={copy.quizzesHint}>
        <QuizSection api={api} scope="subject" scopeId={tree.id} />
      </Disclosure>
      <CourseDeletionSection
        api={deletion}
        state={deletions.state}
        reload={deletions.reload}
        subjectId={tree.id}
        title={tree.title}
        status={tree.status}
      />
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
  subjectId,
  courseOnSale,
  block,
  index,
  count,
  busy,
  needsApproval,
  act,
  setStatus,
  withdraw,
  deleteKind,
  lessons,
  reload,
  units,
  moveLesson,
  moveLessons,
  uploading,
  uploaded,
  onBulkActive,
  onUploaded,
  onMove,
  onMoveTo,
}: {
  api: InstructorApi;
  subjectId: string;
  /** El curso está publicado, así que sus unidades publicadas se venden */
  courseOnSale: boolean;
  block: TreeBlock;
  index: number;
  count: number;
  busy: boolean;
  needsApproval: boolean;
  act: Act;
  setStatus: SetStatus;
  withdraw: Withdraw;
  deleteKind: DeleteKind;
  lessons: ReturnType<typeof useOpenLesson>;
  reload: () => void;
  /** Las unidades del curso, para pasar una clase a otra */
  units: readonly MoveUnit[];
  moveLesson: MoveLesson;
  moveLessons: MoveLessons;
  /** Las clases cuyo video está subiendo desde Subir varias clases */
  uploading: ReadonlySet<string>;
  /** Las clases cuyo video subió completo desde Subir varias clases y falta que se procese */
  uploaded: ReadonlySet<string>;
  onBulkActive: BulkActive;
  onUploaded: (lessonId: string) => void;
  onMove: (by: -1 | 1) => void;
  /** Lleva la unidad a cualquier posición del curso. true si quedó guardado */
  onMoveTo: (to: number) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(block.title);
  const [description, setDescription] = useState(block.description);
  useUnsavedChanges(
    editing && (title.trim() !== block.title || description.trim() !== block.description),
  );
  const [quizzes, setQuizzes] = useState<'unseen' | 'open' | 'closed'>('unseen');
  const lessonIds = block.lessons.map((l) => l.id);

  // Subir varias clases. Ya abierto se queda puesto, para no perder la lista ni cortar la subida
  const bulkId = useId();
  const [bulk, setBulk] = useState<'unseen' | 'open' | 'closed'>('unseen');
  const [bulkRunning, setBulkRunning] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const openLesson = (lessonId: string) => {
    if (lessons.open !== lessonId) lessons.toggle(lessonId);
    // Su renglón sube a la vista con el foco, porque la lista de la subida puede estar muy abajo
    requestAnimationFrame(() => {
      const row = list.current?.querySelector<HTMLElement>(`[data-lesson="${lessonId}"]`);
      row?.querySelector<HTMLElement>('button[aria-controls]')?.focus({ preventScroll: true });
      if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'start' });
    });
  };

  // Mover varias clases. Cada renglón lleva su casilla, y aquí se sabe cuáles están marcadas y cuáles no se pueden elegir
  const moveId = useId();
  const others = units.filter((unit) => unit.id !== block.id);
  // El instructor cambia de unidad lo que nunca se ha publicado, igual que con una sola clase
  const unitFree = (lesson: TreeLesson) =>
    !needsApproval || lesson.status === 'draft' || lesson.status === 'pending';
  // Sin ninguna clase que se pueda cambiar de unidad no se ofrece, porque abriría con todas las casillas apagadas
  const canMoveMany = others.length > 0 && block.lessons.some(unitFree);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<readonly string[]>([]);
  // Lo que pasó al mover la última vez, para decirlo en el estado del panel
  const [moveResult, setMoveResult] = useState<string | null>(null);
  // Las clases abiertas con algo sin guardar o un video subiendo. Pasarlas a otra unidad volvería a montar su editor
  const [busyLessons, setBusyLessons] = useState<ReadonlySet<string>>(new Set());
  const markBusy = useCallback((lessonId: string, lessonBusy: boolean) => {
    setBusyLessons((before) => {
      if (before.has(lessonId) === lessonBusy) return before;
      const next = new Set(before);
      if (lessonBusy) next.add(lessonId);
      else next.delete(lessonId);
      return next;
    });
  }, []);
  const choosable = (lesson: TreeLesson) =>
    unitFree(lesson) && !busyLessons.has(lesson.id) && !uploading.has(lesson.id);
  const choosableIds = block.lessons.filter(choosable).map((lesson) => lesson.id);
  const chosen = block.lessons.filter((lesson) => picked.includes(lesson.id) && choosable(lesson));
  const allChosen = choosableIds.every((lessonId) => picked.includes(lessonId));
  const moveNotes = [
    ...(block.lessons.some((lesson) => !unitFree(lesson)) ? [text.move.publishedNote] : []),
    ...(block.lessons.some((lesson) => unitFree(lesson) && busyLessons.has(lesson.id))
      ? [text.moveMany.busyNote]
      : []),
    ...(block.lessons.some((lesson) => uploading.has(lesson.id)) ? [text.moveMany.bulkNote] : []),
  ];
  const toggleQuizzes = () => {
    setQuizzes(quizzes === 'open' ? 'closed' : 'open');
  };
  const toggleBulk = () => {
    setBulk(bulk === 'open' ? 'closed' : 'open');
  };
  const stopSelecting = () => {
    setSelecting(false);
    setPicked([]);
    setMoveResult(null);
  };
  // Sin clases que mover, o sin otra unidad a dónde, el panel se va y la elección se cierra con él. Si no, volvería a
  // salir abierto solo, por ejemplo al llegar la primera clase de Subir varias clases a una unidad que se vació
  if (selecting && !canMoveMany) stopSelecting();
  // Cuando el panel se va con el foco adentro, como al tocar Cancelar o al quedar vacía la unidad después de mover, el
  // foco pasa al botón que lo abre o, si ya no está, al título de la unidad. Así no cae al inicio de la página
  const panelShown = selecting && canMoveMany;
  const wasShown = useRef(false);
  useEffect(() => {
    const was = wasShown.current;
    wasShown.current = panelShown;
    if (!was || panelShown) return;
    const now = document.activeElement;
    if (now && now !== document.body && now.isConnected) return;
    // En el teléfono ese botón no se ve, porque la acción está en el menú, y el foco pasa al título de la unidad
    const button = document.getElementById(`${moveId}-boton`);
    button?.focus();
    if (!button || document.activeElement !== button)
      document.getElementById(`unidad-${block.id}`)?.focus();
  }, [panelShown, moveId, block.id]);
  // Al abrir, el foco pasa a la primera casilla que se puede marcar, que vive en el renglón de su clase. Sin ninguna, al
  // estado del panel. Así quien usa teclado no se queda en el botón sin saber dónde empezó a elegir
  const focusPick = useRef(false);
  const toggleSelecting = () => {
    if (selecting) stopSelecting();
    else {
      focusPick.current = true;
      setSelecting(true);
    }
  };
  useEffect(() => {
    if (!selecting || !focusPick.current) return;
    focusPick.current = false;
    const box = list.current?.querySelector<HTMLElement>('input[type="checkbox"]:not(:disabled)');
    (box ?? document.getElementById(`${moveId}-estado`))?.focus();
  }, [selecting, moveId]);
  // Para el administrador, lo elegido que ya ven los alumnos pide confirmar antes de moverlo. La confirmación dice si
  // la unidad de destino no está publicada, porque entonces nadie las ve, y si la de origen se queda sin clases que vean
  // los alumnos. Si se sigue vendiendo lo dice así, y solo se vende si el curso también está publicado. Si no, quien la
  // compró la ve vacía, igual que una escondida
  const confirmFor = (moving: readonly TreeLesson[]) => {
    const seen = moving.filter(seenByStudents).length;
    if (seen === 0) return null;
    const staying = block.lessons.filter((lesson) => !moving.includes(lesson));
    const emptied =
      (block.status === 'published' || block.status === 'hidden') && !staying.some(seenByStudents)
        ? block.status === 'published' && courseOnSale
          ? 'published'
          : 'hidden'
        : null;
    return (to: MoveUnit): MoveConfirm =>
      text.move.publishedConfirm(seen, block.title, to.title, {
        toUnseen: to.status === 'draft' || to.status === 'pending',
        emptied,
      });
  };
  const confirmMove = confirmFor(chosen);
  // En cuál va mientras se mueven. Hasta que termina no se cierra el panel, porque cerrarlo no detendría las demás
  const [movingMany, setMovingMany] = useState<{ done: number; total: number } | null>(null);
  // Las que dijo la confirmación, si había una. De ellas solo las que todavía se pueden elegir
  const moveChosen = (unitId: string, lessonIds: readonly string[]) => {
    const going = chosen
      .filter((lesson) => lessonIds.includes(lesson.id))
      .map((lesson) => ({ id: lesson.id, title: lesson.title }));
    const total = going.length;
    setMovingMany({ done: 0, total });
    void moveLessons(going, unitId, (done) => {
      setMovingMany({ done, total });
    }).then(({ moved: count, said }) => {
      setMovingMany(null);
      if (count === 0) return;
      // Se queda abierto para seguir con la siguiente tanda. Lo que se movió ya no está, y lo que no se movió se desmarca
      setPicked([]);
      setMoveResult(said);
      // Mover a esa unidad queda sin nada elegido. El foco pasa al estado del panel, que dice lo que pasó, o al título de la
      // unidad si el panel ya se fue. Si el panel se va después, cuando el curso vuelve a leerse con la unidad vacía, el
      // foco lo lleva el efecto de panelShown. Si mientras tanto se fue a otra parte de la página, no se le quita
      requestAnimationFrame(() => {
        const now = document.activeElement;
        const panel = document.getElementById(moveId);
        if (now && now !== document.body && now.isConnected && !panel?.contains(now)) return;
        (
          document.getElementById(`${moveId}-estado`) ??
          document.getElementById(`unidad-${block.id}`)
        )?.focus();
      });
    });
  };

  const saveBlock = (event: SyntheticEvent) => {
    event.preventDefault();
    void act(() => api.updateBlock(block.id, title.trim(), description.trim()), text.saved).then(
      (good) => {
        if (good) setEditing(false);
      },
    );
  };

  return (
    <li className="relative flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 sm:px-5">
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
            confirmHide={{
              title: text.hideBlockConfirmTitle,
              body: text.hideBlockConfirmBody(block.title),
            }}
            onSetStatus={(status) => {
              setStatus('block', block.id, status);
            }}
            onWithdraw={() => {
              withdraw('block', block.id);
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
                setDescription(block.description);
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
          <form className="flex flex-col gap-3" onSubmit={saveBlock}>
            <TextField
              label={copy.blockTitle}
              value={title}
              maxLength={120}
              onChange={(event) => {
                setTitle(event.target.value);
              }}
            />
            <TextAreaField
              label={copy.blockDescription}
              hint={copy.blockDescriptionHint}
              value={description}
              rows={3}
              maxLength={BLOCK_DESCRIPTION_MAX}
              onChange={(event) => {
                setDescription(event.target.value);
              }}
            />
            <div>
              <Button type="submit" size="sm" disabled={busy || title.trim() === ''}>
                {text.save}
              </Button>
            </div>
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
            // A media subida de varias clases no se borra la unidad donde se están creando
            busy={busy || bulkRunning}
            onDelete={() => deleteKind('block', block.id)}
          />
        </div>
      ) : null}
      {courseOnSale &&
      block.status === 'published' &&
      !block.lessons.some((l) => l.status === 'published') ? (
        <p className="text-sm text-danger">{copy.unitOnSaleEmpty}</p>
      ) : null}
      {block.lessons.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.lessonsEmpty}</p>
      ) : (
        <ul
          ref={list}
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
              confirmUnit={needsApproval ? undefined : (confirmFor([lesson]) ?? undefined)}
              bulkUploading={uploading.has(lesson.id)}
              videoUploaded={uploaded.has(lesson.id)}
              selecting={selecting && canMoveMany}
              selected={picked.includes(lesson.id)}
              selectable={choosable(lesson)}
              onSelect={(checked) => {
                setMoveResult(null);
                setPicked((before) =>
                  checked
                    ? before.includes(lesson.id)
                      ? before
                      : [...before, lesson.id]
                    : before.filter((lessonId) => lessonId !== lesson.id),
                );
              }}
              onBusyChange={markBusy}
              onSetStatus={(status) => {
                setStatus('lesson', lesson.id, status);
              }}
              onWithdraw={() => {
                withdraw('lesson', lesson.id);
              }}
              onDelete={() => deleteKind('lesson', lesson.id)}
              onChanged={reload}
            />
          ))}
        </ul>
      )}
      {selecting && canMoveMany ? (
        <MoveManyPanel
          id={moveId}
          label={text.moveMany.group(block.title)}
          chosen={chosen.map((lesson) => lesson.id)}
          allChosen={allChosen}
          canChoose={choosableIds.length > 0}
          units={others}
          notes={moveNotes}
          busy={busy}
          progress={movingMany}
          result={moveResult}
          confirmMove={confirmMove}
          onToggleAll={() => {
            setMoveResult(null);
            setPicked(allChosen ? [] : choosableIds);
          }}
          onMove={moveChosen}
          onClose={stopSelecting}
        />
      ) : null}
      <AddForm
        label={copy.newLessonTitle}
        accessibleLabel={copy.newLessonLabel(block.title)}
        button={copy.newLessonButton}
        accessibleButton={copy.newLessonFor(block.title)}
        startOpen={block.lessons.length === 0}
        busy={busy}
        maxLength={LESSON_TITLE_MAX}
        onAdd={(value) => act(() => api.createLesson(block.id, value, '', null), copy.lessonAdded)}
      >
        {/* En el teléfono, lo que no es agregar una clase va en un menú. Apilado gastaba tres renglones por unidad */}
        <span className="ml-auto sm:hidden">
          <Menu trigger={<MoreButton label={copy.blockMenuFor(block.title)} busy={false} />}>
            <MenuItem onSelect={toggleQuizzes}>
              <ListChecks aria-hidden />
              {copy.blockQuizzes}
            </MenuItem>
            <MenuItem disabled={bulkRunning} onSelect={toggleBulk}>
              <FileVideo aria-hidden />
              {text.bulkUpload.button}
            </MenuItem>
            {canMoveMany ? (
              <MenuItem
                disabled={movingMany !== null}
                onSelect={() => {
                  afterMenu(toggleSelecting);
                }}
              >
                <Move aria-hidden />
                {text.moveMany.button}
              </MenuItem>
            ) : null}
          </Menu>
        </span>
        {/* Vive dentro del formulario de la clase nueva. Sin su tipo, tocarlo mandaría el formulario y crearía una clase */}
        <Button
          type="button"
          variant="ghost"
          className="max-sm:hidden"
          aria-expanded={quizzes === 'open'}
          aria-label={copy.blockQuizzesFor(block.title)}
          onClick={toggleQuizzes}
        >
          {copy.blockQuizzes}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="max-sm:hidden"
          aria-expanded={bulk === 'open'}
          aria-controls={bulk === 'unseen' ? undefined : bulkId}
          aria-label={text.bulkUpload.buttonFor(block.title)}
          // A media subida no se cierra, para no esconder en qué va
          disabled={bulkRunning}
          onClick={toggleBulk}
        >
          {text.bulkUpload.button}
        </Button>
        {canMoveMany ? (
          <Button
            type="button"
            variant="ghost"
            className="max-sm:hidden"
            id={`${moveId}-boton`}
            aria-expanded={selecting}
            aria-controls={selecting ? moveId : undefined}
            aria-label={text.moveMany.buttonFor(block.title)}
            // Mientras se mueven no se cierra, porque cerrarlo no detendría las que faltan
            disabled={movingMany !== null}
            onClick={toggleSelecting}
          >
            {text.moveMany.button}
          </Button>
        ) : null}
      </AddForm>
      {bulk === 'unseen' ? null : (
        <div id={bulkId} hidden={bulk === 'closed'}>
          <BulkLessonUpload
            api={api}
            subjectId={subjectId}
            blockId={block.id}
            blockTitle={block.title}
            existing={block.lessons}
            onSettled={reload}
            onRunning={setBulkRunning}
            onActive={(lessonId) => {
              onBulkActive(block.id, lessonId);
            }}
            onUploaded={onUploaded}
            onOpenLesson={openLesson}
          />
        </div>
      )}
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
  confirmUnit,
  bulkUploading,
  videoUploaded,
  selecting,
  selected,
  selectable,
  onSelect,
  onBusyChange,
  onSetStatus,
  onWithdraw,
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
  /** Pasarla a otra unidad se confirma antes, con lo que dice esto según la unidad de destino */
  confirmUnit: ((unit: MoveUnit) => MoveConfirm) | undefined;
  /**
   * Su video se está subiendo desde Subir varias clases. Mientras tanto no se abre su editor, que ofrecería seguir esa
   * misma subida, ni se mueve, se envía o se borra
   */
  bulkUploading: boolean;
  /** Su video subió completo desde Subir varias clases en esta visita y falta que se procese */
  videoUploaded: boolean;
  /** Se están eligiendo varias clases para moverlas. El renglón muestra su casilla */
  selecting: boolean;
  selected: boolean;
  /** Se puede marcar. Una publicada para el instructor o una con su editor a medias no */
  selectable: boolean;
  onSelect: (checked: boolean) => void;
  /** Avisa si su editor tiene algo sin guardar o un video subiendo */
  onBusyChange: (lessonId: string, busy: boolean) => void;
  onSetStatus: (status: 'published' | 'hidden') => void;
  onWithdraw: () => void;
  onDelete: () => Promise<string | null>;
  onChanged: () => void;
}) {
  const bodyId = `clase-${lesson.id}`;
  const [moving, setMoving] = useState(false);
  // Pasarla a otra unidad vuelve a montar su editor, y eso cortaría un video que sube o perdería algo sin guardar
  const [editorBusy, setEditorBusy] = useState(false);
  const lessonId = lesson.id;
  const reportBusy = useCallback(
    (now: boolean) => {
      setEditorBusy(now);
      onBusyChange(lessonId, now);
    },
    [lessonId, onBusyChange],
  );
  // Un renglón que se va (se borró o pasó a otra unidad) ya no cuenta como ocupado aquí
  useEffect(
    () => () => {
      onBusyChange(lessonId, false);
    },
    [lessonId, onBusyChange],
  );
  // El instructor cambia de unidad lo que nunca se ha publicado. Lo demás lo mueve el administrador, y la base lo revisa
  const unitFree = !needsApproval || lesson.status === 'draft' || lesson.status === 'pending';
  const canMove = count > 1 || units.length > 1;
  return (
    <li data-lesson={lesson.id} className="flex scroll-mt-20 flex-col gap-3 py-3 lg:scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {selecting ? (
          <label className="flex min-h-touch shrink-0 items-center px-1">
            <input
              type="checkbox"
              checked={selected && selectable}
              disabled={!selectable}
              aria-label={text.moveMany.pick(lesson.title)}
              onChange={(event) => {
                onSelect(event.target.checked);
              }}
              className="size-5 accent-[var(--color-indicator)] disabled:opacity-50"
            />
          </label>
        ) : null}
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
              {lessonMetaOf(lesson, bulkUploading, videoUploaded, editorBusy)}
            </span>
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={lesson.status} />
          <StatusActions
            only="status"
            what={lesson.title}
            status={lesson.status}
            busy={busy || bulkUploading}
            needsApproval={needsApproval}
            confirmHide={{
              title: text.hideLessonConfirmTitle,
              body: text.hideLessonConfirmBody(lesson.title),
            }}
            onSetStatus={onSetStatus}
            onWithdraw={onWithdraw}
          />
          <MoveButtons
            what={lesson.title}
            index={index}
            count={count}
            busy={busy || bulkUploading}
            onMove={onMove}
          />
          {canMove ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={bulkUploading}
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
      {moving && !bulkUploading ? (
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
          confirmUnit={confirmUnit}
          onPosition={onMoveTo}
          onUnit={onMoveUnit}
          onClose={() => {
            setMoving(false);
          }}
        />
      ) : null}
      <div id={bodyId} hidden={!open}>
        {bulkUploading ? (
          <p className="text-sm text-fg-muted">{text.bulkUpload.rowBusyBody}</p>
        ) : visited ? (
          <UnsavedScope onChange={reportBusy}>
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
 * Lo que dice el renglón de una clase debajo de su nombre. La base cuenta un video hasta que se procesa, así que una clase
 * cuyo video ya subió, o quedó a medias en este navegador, no se presenta como vacía. editorBusy es que su editor tiene
 * algo a medias, como un video que sube desde ahí. Esa subida también se guarda para seguirla, y no es que haya quedado a
 * medias
 */
function lessonMetaOf(
  lesson: TreeLesson,
  bulkUploading: boolean,
  videoUploaded: boolean,
  editorBusy: boolean,
): string {
  if (bulkUploading) return text.bulkUpload.rowBusy;
  if (lesson.assetCount === 0 && videoUploaded) return text.bulkUpload.rowProcessing;
  if (lesson.assetCount === 0 && !editorBusy && readKeptUpload(lesson.id, 1) !== null)
    return text.bulkUpload.rowKept;
  return copy.lessonMeta(lesson.assetCount, lesson.quizCount);
}

/**
 * Un botón que al tocarlo pide el nombre. Lo usan las unidades y las clases nuevas. Donde todavía no hay ninguna el nombre
 * ya sale pedido. Después de agregar se queda abierto, para seguir con la siguiente. Con description pide también un
 * texto opcional, que es la descripción de una unidad nueva
 */
function AddForm({
  label,
  accessibleLabel,
  button,
  accessibleButton,
  startOpen,
  busy,
  maxLength = 120,
  description,
  onAdd,
  children,
}: {
  label: string;
  accessibleLabel?: string;
  button: string;
  accessibleButton?: string;
  startOpen: boolean;
  busy: boolean;
  /** El tope del nombre que pone la base. 120 para una unidad y LESSON_TITLE_MAX para una clase */
  maxLength?: number;
  /** El campo de descripción, opcional de llenar. Sin esto solo se pide el nombre */
  description?: { label: string; hint: string };
  /** details llega vacío donde no se pide descripción */
  onAdd: (title: string, details: string) => Promise<boolean>;
  /** Lo que va junto al botón */
  children?: ReactNode;
}) {
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [open, setOpen] = useState(startOpen);
  const [asked, setAsked] = useState(false);
  // Una descripción a medio escribir es lo que duele perder. El nombre solo, como siempre, no pregunta al salir
  useUnsavedChanges(details.trim() !== '');
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (title.trim() === '') return;
    void onAdd(title.trim(), details.trim()).then((good) => {
      if (good) {
        setTitle('');
        setDetails('');
      }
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
  const name = (
    <TextField
      className={description ? 'sm:max-w-md' : 'min-w-0 flex-1 basis-56 sm:max-w-md'}
      label={label}
      aria-label={accessibleLabel}
      autoFocus={asked}
      value={title}
      maxLength={maxLength}
      onChange={(event) => {
        setTitle(event.target.value);
      }}
    />
  );
  const add = (
    <Button type="submit" variant="secondary" disabled={busy || title.trim() === ''}>
      {button}
    </Button>
  );
  if (description) {
    return (
      <form className="flex flex-col gap-3" onSubmit={submit}>
        {name}
        <TextAreaField
          className="sm:max-w-2xl"
          label={description.label}
          hint={description.hint}
          value={details}
          rows={3}
          maxLength={BLOCK_DESCRIPTION_MAX}
          onChange={(event) => {
            setDetails(event.target.value);
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          {add}
          {children}
        </div>
      </form>
    );
  }
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
      {name}
      {add}
      {children}
    </form>
  );
}
