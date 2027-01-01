// La página de un curso del instructor. Arriba su nombre y lo que se hace con él entero, y debajo tres pestañas. Contenido, con
// sus unidades y sus clases (course/ContentTab), Datos del curso y Cuestionarios del curso. La pestaña va en la dirección
// (?vista=) y la clase abierta después de #, para poder guardarlas y volver. Aquí viven las acciones, que avisan y vuelven a
// leer el curso, y lo demás las usa. Un curso ajeno o que no existe contesta como no encontrado. El precio no se toca aquí, lo
// pone el administrador. Lo que nunca se ha aprobado espera al administrador, se puede retirar mientras espera, y todo lo que
// sigue en borrador se envía de una vez desde arriba
import { ArrowLeft, ArrowUpDown, Check, ChevronDown, Eye, Move, Plus, X } from 'lucide-react';
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { ViewBarSlotContext } from '@/app/layout/viewBarSlot';
import { usePreferences } from '@/app/preferences';
import { isFeatureEnabled } from '@/config/featureFlags';
import { courseDeletionApi } from '@/data/courses/deletion/api';
import type { CourseDeletionApi } from '@/data/courses/deletion/types';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import {
  SERVER_UPDATE_NEEDED,
  type InstructorResult,
  type SubjectTree,
} from '@/data/instructor/instructorApi';
import { afterMenu } from '@/features/admin/prices/afterMenu';
import { subjectLook } from '@/features/catalog/next/subjectLook';
import { deletionFailureText, useDeletions } from '@/features/courseDeletion/useDeletions';
import { coursePath } from '@/features/store/paths';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { Menu, MenuItem } from '@/ui/components/menu';
import { SubjectTile } from '@/ui/components/subject-tile';
import { Tabs } from '@/ui/components/tabs';
import { ADD_UNIT_ID, ContentTab } from './course/ContentTab';
import {
  afterDialog,
  focusLost,
  focusOf,
  freeToMove,
  keepFocus,
  screenName,
  type Act,
  type Attempt,
  type CourseActions,
  type Mode,
} from './course/courseActions';
import { CourseDataTab } from './course/CourseDataTab';
import { CourseDeletionNotice, CourseMenu } from './course/CourseMenu';
import { lacksMaterial } from './course/courseProgress';
import { HeldButton } from './course/HeldButton';
import { useCourseExtras } from './course/useCourseExtras';
import { lessonInHash } from './course/lessonReturn';
import { courseOriginFor, courseOriginSearch } from './courseOrigin';
import { ActionNote, Loaded, StatusBadge } from './InstructorShared';
import type { MoveUnit } from './MovePanel';
import { QuizSection } from './QuizSection';
import { submitDrafts, type DraftStep } from './submitDrafts';
import { statusSaid } from './course/statusSaid';
import {
  failureOf,
  failureText,
  report,
  text,
  useActionNote,
  useInstructorLoad,
  type Failure,
} from './instructorState';

const copy = text.subject;
const NOTE_MS = 8000;

/** La pestaña en la dirección. No se llama tab porque esa es la de los apartados del panel, y cambiarla pregunta al salir */
const VIEW_PARAM = 'vista';
type View = 'contenido' | 'datos' | 'cuestionarios';
const viewOf = (search: string): View => {
  const asked = new URLSearchParams(search).get(VIEW_PARAM);
  return asked === 'datos' || asked === 'cuestionarios' ? asked : 'contenido';
};

export function SubjectEditorScreen({
  api = instructorApi,
  deletion = courseDeletionApi,
  deletionEnabled = isFeatureEnabled('courseDeletion'),
}: {
  api?: InstructorApi;
  deletion?: CourseDeletionApi;
  /** Por omisión manda la bandera courseDeletion. Apagada no sale en el menú ni se pide nada */
  deletionEnabled?: boolean;
}) {
  const { subjectId = '' } = useParams();
  const tree = useInstructorLoad(() => api.getSubject(subjectId), `subject-${subjectId}`);
  // Se regresa al panel de donde se llegó. El admin que da clases y entra desde Mis cursos vuelve ahí, y desde su
  // panel de cursos vuelve a Cursos, a la misma parte de la cola si venía de ella. Sin origen, el admin regresa a su panel
  // y el instructor a sus cursos
  const role = usePreferences((state) => state.role);
  const admin = role === 'admin' || role === 'owner';
  const location = useLocation();
  const navState: unknown = location.state;
  const toAdmin = courseOriginFor(admin, navState) === 'admin';
  // Solo la cola Por aprobar manda su lugar
  const queue = toAdmin ? courseOriginSearch(navState) : '';
  const home = toAdmin
    ? `${panelsNav.paths.adminCourses}${queue}`
    : panelsNav.paths.instructorCourses;
  const back = toAdmin ? (queue === '' ? copy.backToAdmin : copy.backToApprovals) : copy.back;
  const ready = tree.state.status === 'ready' ? tree.state.value : null;
  // Lo que se hace con el curso entero va junto a su nombre. Lo pone SubjectBody, que es quien lo sabe hacer
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null);
  // Las direcciones de cuando la clase se abría aquí mismo llevan a su pantalla
  const lessonId = lessonInHash(location.hash);
  if (lessonId !== null)
    return <Navigate to={text.lessonScreenPath(subjectId, lessonId)} state={navState} replace />;
  return (
    <>
      <ScreenHeader
        title={ready?.title ?? copy.loadingTitle}
        badges={
          <>
            <Link
              to={home}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full pr-2 text-sm font-semibold text-primary-ink hover:underline pointer-coarse:min-h-touch"
            >
              <ArrowLeft aria-hidden className="size-4" />
              {back}
            </Link>
            {ready ? <StatusBadge status={ready.status} masculine /> : null}
          </>
        }
        actions={<div ref={setActionsSlot} className="flex min-w-0 flex-wrap items-center gap-2" />}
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
            fromInstructor={!toAdmin}
            reload={tree.reload}
            deletion={deletion}
            deletionEnabled={deletionEnabled}
          />
        )}
      </Loaded>
    </>
  );
}

/** Algo que sigue en borrador, con su nombre para el botón de arriba */
interface Draft extends DraftStep {
  title: string;
  /** Una clase sin un video listo ni archivos. Se avisa antes de enviarla */
  bare?: boolean;
}

/**
 * Lo que sigue en borrador, en el orden en que se puede enviar. Primero las clases de una unidad, luego la unidad, y al
 * final el curso, porque la base pide que una unidad tenga una clase enviada y un curso una unidad enviada. Lo pendiente,
 * lo publicado y lo escondido no entra
 */
function draftsOf(tree: SubjectTree): Draft[] {
  const steps: Draft[] = [];
  for (const block of tree.blocks) {
    for (const lesson of block.lessons) {
      if (lesson.status === 'draft')
        steps.push({
          kind: 'lesson',
          id: lesson.id,
          title: lesson.title,
          what: text.submitAll.lesson(lesson.title),
          unitId: block.id,
          bare: lacksMaterial(lesson),
        });
    }
    if (block.status === 'draft')
      steps.push({
        kind: 'block',
        id: block.id,
        title: block.title,
        what: text.submitAll.unit(block.title),
      });
  }
  if (tree.status === 'draft')
    steps.push({
      kind: 'subject',
      id: tree.id,
      title: tree.title,
      what: text.submitAll.course(tree.title),
    });
  return steps;
}

function SubjectBody({
  api,
  tree,
  actionsSlot,
  home,
  needsApproval,
  fromInstructor,
  reload,
  deletion,
  deletionEnabled,
}: {
  api: InstructorApi;
  tree: SubjectTree;
  /** El lugar de arriba, junto al nombre, donde van las acciones del curso. null mientras se monta */
  actionsSlot: HTMLElement | null;
  /** A dónde regresar si se borra el curso */
  home: string;
  /** Lo que publica un instructor y nunca se ha aprobado espera al administrador */
  needsApproval: boolean;
  /** Se llegó desde el panel del instructor, que tiene su apartado de alumnos */
  fromInstructor: boolean;
  reload: () => void;
  deletion: CourseDeletionApi;
  deletionEnabled: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const inBar = useContext(ViewBarSlotContext) !== null;
  // Solo el instructor lo solicita. El administrador elimina desde Cursos y precios
  const deletions = useDeletions(deletionEnabled && needsApproval, () => deletion.mine());
  const mine = deletions.state.status === 'ready' ? deletions.state.value : null;
  const removed = mine?.removed.some((course) => course.subjectId === tree.id) ?? false;
  const extras = useCourseExtras(api, tree.id, fromInstructor, location.state);
  const { note, setNote } = useActionNote();
  // El aviso va pegado arriba, así que lo que salió bien se quita solo para no tapar. Una falla se queda hasta que se cierra
  useEffect(() => {
    if (note?.kind !== 'ok') return;
    const timer = setTimeout(() => {
      setNote(null);
    }, NOTE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [note, setNote]);
  // Al cerrarlo, el foco regresa a donde estaba antes de llegar a su botón
  const beforeClose = useRef<HTMLElement | null>(null);
  const closeNote = () => {
    const before = beforeClose.current;
    setNote(null);
    (before?.isConnected ? before : screenName())?.focus({ preventScroll: true });
  };
  const [busy, setBusy] = useState(false);
  // Al borrar el curso se sale de la página, y ahí ya no hay nada que perder
  const [leaving, setLeaving] = useState(false);

  // Lo que tenía el foco puede irse cuando el curso se vuelve a leer, como el renglón de una clase que pasó a otra unidad. Aquí
  // queda a dónde pasa, para que quien usa teclado no vuelva al inicio de la página
  const refocus = useRef<(() => HTMLElement | null) | null>(null);
  useEffect(() => {
    const next = refocus.current;
    refocus.current = null;
    if (!next) return;
    keepFocus(null, next);
  }, [tree]);

  const attemptWith = async <T,>(
    run: () => Promise<InstructorResult<T>>,
    okText: string | ((value: T) => string),
    explain: (failure: Failure) => string,
  ): Promise<string | null> => {
    const before = document.activeElement;
    setBusy(true);
    const result = await run();
    setBusy(false);
    if (!result.ok) {
      // Como no cambió nada, el foco regresa a donde estaba para intentarlo otra vez. Si era el botón de una pregunta que ya se
      // cerró, ella lo regresó a lo que la abrió, y si eso tampoco está, pasa al nombre del curso
      keepFocus(before, screenName);
      return explain(failureOf(result));
    }
    setNote({ kind: 'ok', text: typeof okText === 'string' ? okText : okText(result.value) });
    reload();
    return null;
  };
  const attempt: Attempt = (run, okText) => attemptWith(run, okText, failureText);
  const act: Act = async (run, okText) => {
    const message = await attempt(run, okText);
    if (message !== null) setNote({ kind: 'error', text: message });
    return message === null;
  };

  const setStatus: CourseActions['setStatus'] = (kind, id, status) =>
    act(
      async () => {
        const result = await api.setStatus(kind, id, status);
        // Lo que espera aprobación ya no tiene botón de publicar, y el foco se quedaría en nada
        if (result.ok) refocus.current = () => focusOf(kind, id);
        return result;
      },
      (now) => statusSaid(kind, now),
    );

  /**
   * Regresa a borrador lo que espera aprobación. Una unidad o un curso se llevan lo que tenían dentro en espera,
   * y el aviso lo dice. Si el servidor todavía no lo permite, lo dice claro
   */
  const withdraw: CourseActions['withdraw'] = (kind, id) => {
    void (async () => {
      setBusy(true);
      const result = await api.withdrawFromApproval(kind, id);
      setBusy(false);
      if (!result.ok && result.hint === SERVER_UPDATE_NEEDED) {
        setNote({ kind: 'error', text: text.withdrawUpdateNeeded });
        return;
      }
      if (report(setNote, result, text.statusSaid[kind].withdrawn)) reload();
    })();
  };

  // Enviar de una vez todo lo que sigue en borrador. Solo el instructor, porque el administrador publica directo
  const drafts = needsApproval ? draftsOf(tree) : [];
  const sendsAll = drafts.length > 1;
  // Con un solo borrador el botón de arriba dice cuál es. Si es una unidad o una clase, su nombre no está a la vista y se pregunta
  const only = drafts.length === 1 ? drafts[0] : undefined;
  const bare = drafts.filter((step) => step.bare).map((step) => step.title);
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

  const remove: CourseActions['remove'] = async (kind, id) => {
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
    // Lo borrado se lleva el foco, así que pasa al título de su unidad o al del contenido
    const unit = kind === 'lesson' && tree.blocks.find((b) => b.lessons.some((l) => l.id === id));
    afterDialog(() => {
      (unit ? focusOf('block', unit.id) : focusOf('subject', tree.id))?.focus();
    });
    reload();
    return null;
  };

  const units: MoveUnit[] = tree.blocks.map((b) => ({
    id: b.id,
    title: b.title,
    status: b.status,
  }));

  /** Pasa una clase a otra unidad. Si el servidor todavía no trae la función, lo dice claro y no cambia nada */
  const moveLesson: CourseActions['moveLesson'] = (lessonId, unitId) =>
    attemptWith(
      async () => {
        const result = await api.moveLesson(lessonId, unitId);
        if (result.ok) refocus.current = () => focusOf('block', unitId);
        return result;
      },
      text.move.lessonMoved(units.find((item) => item.id === unitId)?.title ?? ''),
      (failure) =>
        failure.hint === SERVER_UPDATE_NEEDED ? text.move.updateNeeded : failureText(failure),
    );

  /**
   * Pasa varias clases a otra unidad, de una en una y en el orden en que estaban, así llegan al final en ese orden. Una
   * que la base rechaza no detiene a las demás. Al final se dice una sola vez cuáles pasaron y, por cada motivo, cuáles
   * no. Si el servidor todavía no trae la función, lo dice claro y no sigue, porque con las demás pasaría lo mismo
   */
  const moveLessons: CourseActions['moveLessons'] = async (items, unitId, onProgress) => {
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
        if (moved.length > 0) reload();
        return { moved: moved.length, said: text.move.updateNeeded, good: false };
      }
      failed.push({ title: item.title, why: failureText(failureOf(result)) });
    }
    setBusy(false);
    if (moved.length > 0) reload();
    const unit = units.find((item) => item.id === unitId)?.title ?? '';
    return failed.length === 0
      ? { moved: moved.length, said: text.moveMany.done(unit, moved), good: true }
      : { moved: moved.length, said: text.moveMany.partial(unit, moved, failed), good: false };
  };

  const course: CourseActions = {
    busy,
    needsApproval,
    act,
    attempt,
    setStatus,
    withdraw,
    remove,
    moveLesson,
    moveLessons,
    reload,
  };

  // La pestaña va en la dirección. El state guarda de qué panel se llegó, y el ancla la clase abierta
  const view = viewOf(location.search);
  const setView = (next: View) => {
    const search = new URLSearchParams(location.search);
    if (next === 'contenido') search.delete(VIEW_PARAM);
    else search.set(VIEW_PARAM, next);
    void navigate(
      { search: search.toString(), hash: location.hash },
      { replace: true, preventScrollReset: true, state: location.state as unknown },
    );
    setMode('');
  };

  // Ordenar y mover varias cambian los renglones mientras duran. Si ya no hay qué ordenar o a dónde mover, se acaban solos
  const [asked, setMode] = useState<Mode>('');
  const [adding, setAdding] = useState(false);
  // Un aviso de antes ya no viene al caso y taparía la barra de mover varias
  const startMode = (next: Mode) => {
    afterMenu(() => {
      setNote(null);
      setMode(next);
    });
  };
  const canSort = tree.blocks.length > 1 || tree.blocks.some((block) => block.lessons.length > 1);
  const canMoveMany =
    units.length > 1 &&
    tree.blocks.some((block) => block.lessons.some((lesson) => freeToMove(lesson, needsApproval)));
  const mode = (asked === 'order' && !canSort) || (asked === 'move' && !canMoveMany) ? '' : asked;
  // Al terminar, el foco vuelve al botón que lo empezó o, si ya no está, al título del contenido
  const wasMode = useRef<Mode>('');
  useEffect(() => {
    const was = wasMode.current;
    wasMode.current = mode;
    if (was === '' || mode !== '') return;
    if (!focusLost()) return;
    (document.getElementById('curso-organizar') ?? focusOf('subject', ''))?.focus({
      preventScroll: true,
    });
  }, [mode]);

  // Lo que no es enviar todo. El administrador publica el curso, y el instructor envía lo único que le queda
  const publishes = !needsApproval && (tree.status === 'draft' || tree.status === 'pending');
  const words = publishes
    ? { full: text.sendOne.subject.publish, short: text.sendOne.subject.publish, title: tree.title }
    : only
      ? {
          full: text.sendOne[only.kind].send,
          short: text.sendOne[only.kind].short,
          title: only.title,
        }
      : null;
  // Sin ninguna clase no hay qué enviar. Lo principal es agregar la primera unidad, y el resumen dice por qué
  const noLessons = tree.blocks.every((block) => block.lessons.length === 0);
  const headerActions = (
    <>
      {tree.status === 'published' && !removed && extras.slug !== null ? (
        <Button asChild variant="secondary">
          <Link to={coursePath(extras.slug)}>
            <Eye aria-hidden />
            {copy.viewAsStudent}
          </Link>
        </Button>
      ) : null}
      {/* Un solo botón lleno, que dice qué se manda. Lo demás va en los menús */}
      {noLessons ? null : sendsAll ? (
        <HeldButton
          held={busy}
          onClick={() => {
            setAskingAll(true);
          }}
        >
          {sendingAll ? text.submitAll.working : text.submitAll.button}
        </HeldButton>
      ) : words && !removed ? (
        <HeldButton
          held={busy}
          aria-label={text.sendOne.named(words.full, words.title)}
          onClick={() => {
            if (only && only.kind !== 'subject') setAskingAll(true);
            else void setStatus('subject', tree.id, 'published');
          }}
        >
          <span className="sm:hidden">{words.short}</span>
          <span className="max-sm:hidden">{words.full}</span>
        </HeldButton>
      ) : null}
      <CourseMenu
        tree={tree}
        course={course}
        deletion={deletion}
        deletions={mine}
        sendsAll={sendsAll && !noLessons}
        onDeleting={setLeaving}
        onSaid={(said) => {
          setNote({ kind: 'ok', text: said });
        }}
        onDeletionChanged={deletions.reload}
      />
    </>
  );

  const withdrawDeletion = async (requestId: string) => {
    setBusy(true);
    const result = await deletion.cancel(requestId);
    setBusy(false);
    setNote(
      result.ok
        ? { kind: 'ok', text: courseDeletionText.instructor.withdrawn }
        : { kind: 'error', text: deletionFailureText(result) },
    );
    if (!result.ok) return;
    // El aviso se va con su botón
    screenName()?.focus({ preventScroll: true });
    deletions.reload();
  };

  const tools: ReactNode =
    view !== 'contenido' || mode === 'move' ? null : mode === 'order' ? (
      // Con su propia key, para que Listo sea un botón nuevo y reciba el foco
      <div key="ordenar" className="flex flex-wrap items-center gap-3 lg:justify-end">
        <p className="m-0 min-w-0 text-sm text-fg-muted">
          <span className="max-sm:hidden">{copy.sortHint}</span>
          <span className="sm:hidden">{copy.sortHintPhone}</span>
        </p>
        <Button
          variant="tint"
          autoFocus
          onClick={() => {
            setMode('');
          }}
        >
          <Check aria-hidden />
          {copy.sortDone}
        </Button>
      </div>
    ) : (
      <div key="normal" className="flex flex-wrap items-center gap-2 lg:justify-end">
        {canSort || canMoveMany ? (
          <Menu
            align="end"
            trigger={
              <Button id="curso-organizar" variant="light" disabled={busy}>
                {copy.organize}
                <ChevronDown aria-hidden />
              </Button>
            }
          >
            {canSort ? (
              <MenuItem
                onSelect={() => {
                  startMode('order');
                }}
              >
                <ArrowUpDown aria-hidden />
                {copy.sort}
              </MenuItem>
            ) : null}
            {canMoveMany ? (
              <MenuItem
                onSelect={() => {
                  startMode('move');
                }}
              >
                <Move aria-hidden />
                {text.moveMany.button}
              </MenuItem>
            ) : null}
          </Menu>
        ) : null}
        {/* Sin ninguna unidad su formulario ya sale abierto */}
        {adding || tree.blocks.length === 0 ? null : (
          <Button
            id={ADD_UNIT_ID}
            variant="tint"
            onClick={() => {
              setAdding(true);
            }}
          >
            <Plus aria-hidden />
            {copy.newBlockButton}
          </Button>
        )}
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      {actionsSlot ? createPortal(headerActions, actionsSlot) : null}
      <ConfirmDialog
        open={askingAll && drafts.length > 0}
        title={only ? text.sendOne[only.kind].send : text.submitAll.title}
        body={
          only
            ? text.sendOne.onlyOne(only.what)
            : text.submitAll.body(
                drafts.filter((step) => step.kind === 'lesson').length,
                drafts.filter((step) => step.kind === 'block').length,
                drafts.some((step) => step.kind === 'subject'),
              )
        }
        confirmLabel={only ? text.sendOne[only.kind].short : text.submitAll.confirm}
        cancelLabel={text.cancel}
        onCancel={() => {
          setAskingAll(false);
        }}
        onConfirm={() => {
          if (only) {
            setAskingAll(false);
            void setStatus(only.kind, only.id, 'published');
          } else void submitAll();
        }}
      >
        {bare.length > 0 ? (
          <p className="m-0 rounded-md bg-warning-soft p-3 text-sm text-fg">
            {text.submitAll.bare(bare)}
          </p>
        ) : null}
      </ConfirmDialog>
      {/* Pegado arriba, porque lo que se publica o se mueve puede estar muy abajo. Al mover varias ese lugar es de su barra, que
          ya dice lo que pasa, y el aviso se queda donde va. En un teléfono acostado las barras de arriba se van al bajar */}
      <div
        className={
          note
            ? cn(
                'relative z-20 max-w-full self-start rounded-lg shadow-md [&>p]:pr-13',
                mode === 'move' ? '' : cn('sticky', inBar ? 'top-4' : 'top-30 short:top-4'),
              )
            : 'contents'
        }
      >
        <ActionNote note={note} />
        {note ? (
          <button
            type="button"
            aria-label={copy.closeNote}
            onFocus={(event) => {
              beforeClose.current =
                event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
            }}
            onClick={closeNote}
            className={cn(
              'absolute top-1 right-1 grid size-9 cursor-pointer place-items-center rounded-full hover:bg-surface/60 pointer-coarse:top-0 pointer-coarse:right-0 pointer-coarse:size-touch',
              note.kind === 'ok' ? 'text-success' : 'text-danger',
            )}
          >
            <X aria-hidden className="size-4" />
          </button>
        ) : null}
      </div>
      <CourseDeletionNotice
        state={deletions.state}
        subjectId={tree.id}
        busy={busy}
        onWithdraw={(requestId) => void withdrawDeletion(requestId)}
        onRetry={deletions.reload}
      />
      {/* La portada tiene su lugar desde el principio, para que las pestañas no se muevan cuando llega el slug. Sin él, el libro */}
      <div className="min-w-0 xl:grid xl:grid-cols-[auto_minmax(0,1fr)] xl:items-center xl:gap-4">
        <SubjectTile {...subjectLook(extras.slug ?? '')} size="cover" className="max-xl:hidden" />
        <Tabs<View>
          label={copy.tabsLabel}
          value={view}
          onChange={setView}
          keepVisited
          aside={tools}
          className="xl:contents"
          panelClassName="xl:col-span-2"
          tabs={[
            {
              id: 'contenido',
              label: copy.tabs.content,
              panel: (
                <ContentTab
                  api={api}
                  tree={tree}
                  units={units}
                  course={course}
                  mode={mode}
                  adding={adding}
                  students={extras.students}
                  studentsPath={`${panelsNav.paths.instructor}/${panelsNav.instructorPanels.students}`}
                  onMode={setMode}
                  onAdding={setAdding}
                />
              ),
            },
            {
              id: 'datos',
              label: copy.tabs.data,
              phoneOmits: copy.tabs.phoneOmits,
              panel: (
                <CourseDataTab
                  api={api}
                  tree={tree}
                  course={course}
                  slug={extras.slug}
                  leaving={leaving}
                />
              ),
            },
            {
              id: 'cuestionarios',
              label: copy.tabs.quizzes,
              phoneOmits: copy.tabs.phoneOmits,
              panel: (
                <section
                  aria-labelledby="curso-cuestionarios"
                  className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5"
                >
                  <div className="flex flex-col gap-0.5">
                    <h2 id="curso-cuestionarios" className="m-0 text-lg font-bold text-heading">
                      {copy.quizzesTitle}
                    </h2>
                    <p className="m-0 text-sm text-fg-muted">{copy.quizzesHint}</p>
                  </div>
                  <QuizSection api={api} scope="subject" scopeId={tree.id} />
                </section>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
