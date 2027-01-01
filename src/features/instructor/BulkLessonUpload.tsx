// Subir varias clases de una vez en una unidad. Se eligen los videos, se revisa el nombre que se propone para cada clase y
// al empezar se crea cada una en borrador y se sube su video, de una en una y en orden (runBulkUpload). Lo que no se puede
// subir por su tamaño o su tipo se marca antes y se salta sin detener a los demás. Tampoco se repite lo que ya se subió:
// un video que ya se volvió clase desde esta lista, o un nombre que ya tiene una clase de la unidad, se salta. Al terminar,
// lo que no se creó se puede reintentar con los mismos archivos, y la clase que quedó sin video porque se cortó la red
// sigue su video en esa misma clase, si sigue en la unidad y este navegador todavía guarda esa subida. Mientras sube,
// salir de la pantalla pregunta con su propio aviso, y si se sale de todos modos la subida en curso queda cortada para
// seguirla desde el editor de esa clase. Si se corta la conexión a media subida lo dice, para que no parezca trabada. Una
// copia de otro archivo, dos que empiezan con el mismo número o dos con el mismo nombre de clase se señalan en su renglón,
// sin saltarlos. Volver a elegir un video cuya clase ya existe y quedó con la subida a medias en este navegador sigue esa
// subida en esa clase, en vez de saltarlo por el nombre. Los avisos de cada renglón describen su nombre y su botón de
// quitar, y al elegir videos se anuncia cuántos quedaron y cuántos se van a saltar. Va en su propia pantalla
// (BulkUploadScreen)
import { Film, TriangleAlert, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import { KEEP_UPLOAD } from '@/data/video/uploadMemory';
import { acceptOf, sizeLabel, typesLabel, type VideoLimits } from '@/data/video/videoLimits';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { TextField } from '@/ui/components/field';
import { FileChooser } from '@/ui/components/file-chooser';
import { ProgressBar } from '@/ui/components/progress-bar';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { useOnlineStatus } from '@/ui/hooks/use-online-status';
import {
  fileKey,
  fileProblemOf,
  leadingNumber,
  lessonTitleOf,
  looksLikeCopy,
  repeatedNumbers,
  sortByFileName,
  titleKey,
  type FileProblem,
} from './bulkLessons';
import {
  createdLesson,
  resumable,
  retryable,
  runBulkUpload,
  tallyOf,
  type BulkEnd,
  type BulkRowState,
  type LessonsNow,
  type WaitToRetry,
} from './bulkUpload';
import { afterDialog } from './course/courseActions';
import { TOUCH_QUERY } from './touch';
import { failureText, text } from './instructorState';
import { LESSON_TITLE_MAX } from './lessonLimits';
import { useUnsavedChanges } from './useUnsavedChanges';
import { readVideoDuration, type ReadVideoDuration } from './videoFileDuration';
import { markVideoUploadUnavailable, useVideoUploadUnavailable } from './videoUploadAvailability';

const copy = text.bulkUpload;
const lessonCopy = text.lesson;

/** Para un botón que dice cuántas clases son. En un teléfono angosto baja a dos renglones en lugar de salirse de su tarjeta */
export const WRAPS = 'max-w-full py-2 text-center whitespace-normal';

interface Row {
  key: string;
  file: File;
  title: string;
  /** La clase que ya se creó y quedó sin video porque se cortó la red. Al reintentar solo se sube su video */
  lessonId?: string | undefined;
}

type Phase = 'review' | 'running' | 'finished';

/**
 * Por qué un renglón no se va a subir. problem es el tamaño o el tipo, already que ese mismo archivo ya se volvió clase
 * desde esta lista y taken que la unidad ya tiene una clase con ese nombre. Al reintentar en la clase que ya estaba, gone
 * es que esa clase ya no está en la unidad y notKept que este navegador ya no guarda su subida cortada
 */
type Skip =
  | { kind: 'problem'; problem: FileProblem }
  | { kind: 'already' }
  | { kind: 'taken' }
  | { kind: 'gone' }
  | { kind: 'notKept' };

/** A dónde va el foco después de que se va el botón que lo tenía */
type FocusTarget = { kind: 'remove'; index: number } | { kind: 'chooser' | 'cancel' | 'note' };

/** Lo que dice el renglón de un video que no se puede subir. null si sin los límites no se sabe qué decir */
function problemText(problem: FileProblem, file: File, limits: VideoLimits | null): string | null {
  if (problem === 'empty') return copy.emptyFile;
  if (limits === null) return null;
  return problem === 'type'
    ? lessonCopy.videoWrongType(typesLabel(limits))
    : lessonCopy.videoTooLarge(sizeLabel(file.size), sizeLabel(limits.maxBytes));
}

/** Un aviso del renglón. danger es un archivo que no se puede subir, y warning algo que hay que revisar */
interface RowNote {
  key: string;
  text: string;
  tone: 'danger' | 'warning' | 'plain';
}

const NOTE_TONES = {
  danger: 'text-danger',
  warning: 'text-warning',
  plain: 'text-fg-muted',
} as const;

/** Lo que dice el renglón de un video según en qué va. online es si el navegador cree que hay red */
function stateText(state: BulkRowState, online: boolean): string {
  const states = copy.states;
  switch (state.kind) {
    case 'waiting':
      return states.waiting;
    case 'creating':
      return states.creating;
    case 'offline':
      return states.offline;
    case 'uploading':
      if (state.retryIn !== undefined) return states.reconnecting(state.percent, state.retryIn);
      // Sin red el avance no se mueve hasta que regrese. Se dice antes de que la subida note el corte
      return online ? states.uploading(state.percent) : states.uploadOffline(state.percent);
    case 'done':
      return states.done;
    case 'createFailed':
      return states.createFailed(failureText({ reason: state.reason, hint: state.hint }));
    case 'uploadFailed':
      return `${states.uploadFailed(lessonCopy.videoFailed[state.reason])} ${state.kept ? states.kept : states.again}`;
    case 'cancelled':
      return state.lessonId === null
        ? states.cancelled
        : `${states.cancelledCreated} ${state.kept ? states.kept : states.again}`;
    case 'skipped':
      return state.lessonId === undefined
        ? states.skipped
        : `${states.skippedCreated} ${state.kept ? states.kept : states.again}`;
    case 'notResumed':
      return state.why === 'gone' ? states.notResumedGone : states.notResumedKept;
  }
}

/** La insignia del renglón. Adorna lo que ya dice su texto, así que el lector de pantalla no la repite */
function badgeOf(state: BulkRowState, online: boolean) {
  const names = copy.badges;
  switch (state.kind) {
    case 'waiting':
      return { variant: 'neutral', name: names.waiting } as const;
    case 'creating':
      return { variant: 'info', name: names.creating } as const;
    case 'offline':
      return { variant: 'warning', name: names.paused } as const;
    case 'uploading':
      return online && state.retryIn === undefined
        ? ({ variant: 'info', name: names.uploading } as const)
        : ({ variant: 'warning', name: names.paused } as const);
    case 'done':
      // Igual que en la lista de la unidad, porque es la misma clase
      return { variant: 'neutral', name: names.done } as const;
    case 'createFailed':
      return { variant: 'danger', name: names.notCreated } as const;
    case 'uploadFailed':
      return { variant: 'danger', name: names.failed } as const;
    case 'cancelled':
      return { variant: 'neutral', name: names.cancelled } as const;
    case 'skipped':
    case 'notResumed':
      return { variant: 'neutral', name: names.skipped } as const;
  }
}

/** La insignia y la barra ya lo dicen todo, así que su texto queda solo para el lector de pantalla */
const saidByBadge = (state: BulkRowState, online: boolean): boolean =>
  state.kind === 'waiting' ||
  state.kind === 'creating' ||
  (state.kind === 'uploading' && online && state.retryIn === undefined);

/** Por qué se detuvo la tanda, con las palabras de cada falla */
function stopText(end: Exclude<BulkEnd, 'done' | 'cancelled'>): string {
  if (end === 'no_session' || end === 'not_instructor' || end === 'not_found' || end === 'network')
    return failureText({ reason: end });
  return lessonCopy.videoFailed[end];
}

/** El aviso del final, con un renglón por cada cosa para que se vea qué falta hacer */
interface EndNote {
  tone: 'ok' | 'neutral' | 'error';
  lines: readonly string[];
}

/**
 * Es de error si algo no se creó, quedó sin video por una falla o la tanda se detuvo por una falla. Si se canceló es
 * neutro, porque lo pidió quien sube, aunque la clase en curso quede sin video
 */
function endNote(end: BulkEnd, states: readonly BulkRowState[]): EndNote {
  const tally = tallyOf(states);
  const lines = [
    ...(end === 'cancelled' ? [copy.summary.cancelled] : []),
    ...(end === 'done' || end === 'cancelled' ? [] : [copy.summary.stopped(stopText(end))]),
    ...(tally.done > 0 ? [copy.summary.done(tally.done), copy.summary.processing] : []),
    ...(tally.withoutVideo > 0 ? [copy.summary.withoutVideo(tally.withoutVideo)] : []),
    ...(tally.notCreated > 0 ? [copy.summary.notCreated(tally.notCreated)] : []),
    ...(tally.notResumed > 0 ? [copy.summary.notResumed(tally.notResumed)] : []),
  ];
  const failed =
    (end !== 'done' && end !== 'cancelled') ||
    states.some((state) => state.kind === 'createFailed' || state.kind === 'uploadFailed');
  // La que ya no se siguió no es una falla, pero hay que verla
  const tone = failed ? 'error' : end === 'cancelled' || tally.notResumed > 0 ? 'neutral' : 'ok';
  return { tone, lines };
}

/** Pinta el aviso del final. Vacío deja el lugar listo para que el lector de pantalla lo anuncie al llegar */
function EndNoteView({ note }: { note: EndNote | null }) {
  if (!note) return <p role="status" className="sr-only" />;
  return (
    <div
      role={note.tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex flex-col gap-1 rounded-lg p-3 text-sm',
        note.tone === 'ok'
          ? 'bg-success-soft text-success'
          : note.tone === 'error'
            ? 'bg-danger-soft text-danger'
            : 'bg-muted text-fg',
      )}
    >
      {note.lines.map((line) => (
        <p key={line} className="m-0">
          {line}
        </p>
      ))}
    </div>
  );
}

/** La clase que dejó el renglón, si alcanzó a crearse y le falta su video */
function lessonToOpen(state: BulkRowState | undefined): string | null {
  if (state?.kind === 'uploadFailed') return state.lessonId;
  if (state?.kind === 'cancelled') return state.lessonId;
  if (state?.kind === 'skipped') return state.lessonId ?? null;
  // Para revisar si su video ya está. La que ya no está no se abre
  if (state?.kind === 'notResumed') return state.why === 'gone' ? null : state.lessonId;
  return null;
}

/** La clase que todavía no se crea, para decir en el aviso al salir cuántas faltan */
const pending = (state: BulkRowState) =>
  state.kind === 'waiting' || state.kind === 'creating' || state.kind === 'offline';

export function BulkLessonUpload({
  api,
  subjectId,
  blockId,
  blockTitle,
  existing,
  onSettled,
  onActive,
  onOpenLesson,
  finalAction,
  readDuration = readVideoDuration,
  waitToRetry,
}: {
  api: InstructorApi;
  /** El curso de la unidad, para volver a leer sus clases si se corta la conexión al crear una */
  subjectId: string;
  blockId: string;
  blockTitle: string;
  /** Las clases que ya tiene la unidad, para no crear otra con el mismo nombre */
  existing: readonly { id: string; title: string }[];
  /** Una clase quedó creada, o terminó la tanda. El curso se vuelve a leer */
  onSettled: () => void;
  /** La clase cuyo video se está subiendo ahora, o null */
  onActive: (lessonId: string | null) => void;
  /** Abre en la página del curso la clase que quedó sin video */
  onOpenLesson: (lessonId: string) => void;
  /** Lo que sigue cuando ya no falta nada, como volver al curso */
  finalAction?: ReactNode;
  /** Solo cambia en pruebas */
  readDuration?: ReadVideoDuration;
  /** Solo cambia en pruebas */
  waitToRetry?: WaitToRetry;
}) {
  const id = useId();
  const chooserId = `${id}-videos-archivo`;
  const [rows, setRows] = useState<readonly Row[]>([]);
  const [states, setStates] = useState<ReadonlyMap<string, BulkRowState>>(new Map());
  const [phase, setPhase] = useState<Phase>('review');
  const [end, setEnd] = useState<BulkEnd | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [askingCancel, setAskingCancel] = useState(false);
  // Lo que se anuncia al elegir videos, porque el foco se queda en el botón de elegir
  const [announced, setAnnounced] = useState('');
  // Los archivos que ya se volvieron clase desde esta lista. Sobrevive a Subir otros videos, para no repetirlos
  const [createdKeys, setCreatedKeys] = useState<ReadonlySet<string>>(new Set());
  // El tope y los tipos permitidos. read es que ya se preguntó, y null en limits es que no se pudieron leer
  const [limits, setLimits] = useState<{ read: boolean; value: VideoLimits | null }>({
    read: false,
    value: null,
  });
  const unavailable = useVideoUploadUnavailable();
  const online = useOnlineStatus();
  const touch = useMediaQuery(TOUCH_QUERY);

  useEffect(() => {
    let alive = true;
    void api
      .lessonVideoLimits()
      .catch(() => null)
      .then((value) => {
        if (alive) setLimits({ read: true, value });
      });
    return () => {
      alive = false;
    };
  }, [api]);

  // Salir con la lista armada o a media subida pregunta antes. A media subida el aviso dice lo que de verdad se pierde. Si
  // se sale igual, la subida en curso se corta como al cerrar el editor de una clase, para seguirla con el mismo archivo
  const remaining = phase === 'running' ? [...states.values()].filter(pending).length : 0;
  const leaveText = useMemo(
    () => (phase === 'running' ? copy.leaveRunning(remaining) : undefined),
    [phase, remaining],
  );
  useUnsavedChanges(phase === 'running' || (phase === 'review' && rows.length > 0), leaveText);
  const abort = useRef<AbortController | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort(KEEP_UPLOAD);
    };
  }, []);

  // El foco no se pierde cuando se va el botón que lo tenía. Si está en otra parte de la página no se le quita
  const section = useRef<HTMLElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const focusNext = useRef<FocusTarget | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    const root = section.current;
    if (!target || !root) return;
    focusNext.current = null;
    // Terminó con la pregunta de cancelar abierta. Al cerrarse el diálogo, el foco pasa al aviso del final
    if (target.kind === 'note' && document.querySelector('[role="alertdialog"]')) {
      afterDialog(() => note.current?.focus());
      return;
    }
    const now = document.activeElement;
    if (now && now !== document.body && now.isConnected && !root.contains(now)) return;
    const buttons = root.querySelectorAll<HTMLElement>('[data-remove]');
    const element =
      target.kind === 'remove'
        ? (buttons[target.index] ?? buttons[target.index - 1] ?? document.getElementById(chooserId))
        : target.kind === 'chooser'
          ? document.getElementById(chooserId)
          : target.kind === 'cancel'
            ? root.querySelector<HTMLElement>('[data-cancel]')
            : note.current;
    element?.focus({ preventScroll: target.kind === 'note' });
    // El aviso del final puede quedar lejos de donde se estaba viendo
    if (target.kind === 'note' && element && typeof element.scrollIntoView === 'function')
      element.scrollIntoView({ block: 'nearest' });
  });

  const takenTitles = new Set(existing.map((lesson) => titleKey(lesson.title)));
  const skipOf = (row: Row): Skip | null => {
    const problem = fileProblemOf(row.file, limits.value);
    if (problem !== null) return { kind: 'problem', problem };
    // Ya es clase y su nombre ya está en la unidad. Lo que falta es su video, que solo se sigue si la clase sigue en la
    // unidad y este navegador todavía guarda su subida cortada. Si ya se terminó desde su editor, subirla otra vez
    // empezaría otra subida y cancelaría la que ya llegó
    if (row.lessonId !== undefined) {
      if (!existing.some((lesson) => lesson.id === row.lessonId)) return { kind: 'gone' };
      return resumable(row.lessonId, row.file) ? null : { kind: 'notKept' };
    }
    if (createdKeys.has(row.key)) return { kind: 'already' };
    const title = row.title.trim();
    return title !== '' && takenTitles.has(titleKey(title)) ? { kind: 'taken' } : null;
  };
  const ready = rows.filter((row) => skipOf(row) === null);
  const skipped = rows.length - ready.length;
  // El primer renglón que va a subir y no tiene nombre, desde 0. -1 si no falta ninguno
  const missingAt = rows.findIndex((row) => skipOf(row) === null && row.title.trim() === '');
  const missingTitle = missingAt !== -1;
  const repeated = repeatedNumbers(rows.map((row) => row.file.name));
  // Los nombres que se repiten entre los renglones que van a crear una clase. Saldrían dos clases iguales
  const newTitles = rows
    .filter((row) => row.lessonId === undefined && skipOf(row) === null && row.title.trim() !== '')
    .map((row) => titleKey(row.title.trim()));
  const repeatedTitles = new Set(newTitles.filter((key, at) => newTitles.indexOf(key) !== at));

  const add = (chosen: readonly File[]) => {
    // Elegir otra vez el mismo archivo no lo repite. Lo que ya se corrigió se queda
    const seen = new Set(rows.map((row) => row.key));
    const fresh = chosen
      .filter((file) => !seen.has(fileKey(file)))
      .map((file): Row => {
        // La clase que ya se creó con este mismo archivo y quedó con su video a medias en este navegador, por ejemplo
        // porque se salió a media subida. No se crea otra ni se salta por su nombre. Se sigue su video
        const half = existing.find((lesson) => resumable(lesson.id, file));
        return half
          ? { key: fileKey(file), file, title: half.title, lessonId: half.id }
          : { key: fileKey(file), file, title: lessonTitleOf(file.name) };
      });
    const next = sortByFileName([...rows, ...fresh], (row) => row.file.name);
    setRows(next);
    setAnnounced(copy.listReady(next.length, next.filter((row) => skipOf(row) !== null).length));
  };

  /** Las clases que tiene la unidad ahora, para no repetir una que se creó en una petición cortada */
  const lessonsNow: LessonsNow = async () => {
    const tree = await api.getSubject(subjectId);
    if (!tree.ok) return tree;
    return {
      ok: true,
      value: tree.value.blocks.find((block) => block.id === blockId)?.lessons ?? [],
    };
  };

  const start = async () => {
    // Con un nombre vacío no empieza. El foco va a ese nombre, que puede estar muy arriba en una lista larga
    if (phase === 'review' && missingTitle) {
      const field =
        section.current?.querySelectorAll<HTMLInputElement>('input[data-title]')[missingAt];
      field?.focus();
      if (field && typeof field.scrollIntoView === 'function')
        field.scrollIntoView({ block: 'center' });
      return;
    }
    if (phase !== 'review' || unavailable || !limits.read) return;
    const items = ready.map((row) => ({
      key: row.key,
      file: row.file,
      title: row.title.trim(),
      lessonId: row.lessonId,
    }));
    if (items.length === 0) return;
    const controller = new AbortController();
    abort.current = controller;
    // Solo quedan los que van a subir. Los que se saltaron ya dijeron por qué
    setRows(rows.filter((row) => items.some((item) => item.key === row.key)));
    setStates(
      new Map(items.map((item): [string, BulkRowState] => [item.key, { kind: 'waiting' }])),
    );
    setEnd(null);
    setCancelling(false);
    setAskingCancel(false);
    // El botón de empezar se va. El foco pasa a Cancelar todo, que es lo único que queda por hacer
    focusNext.current = { kind: 'cancel' };
    setPhase('running');
    const result = await runBulkUpload({
      api,
      blockId,
      items,
      knownLessons: existing.map((lesson) => lesson.id),
      lessonsNow,
      readDuration,
      signal: controller.signal,
      onState: (key, state) => {
        if (!alive.current) return;
        setStates((before) => new Map(before).set(key, state));
        if (createdLesson(state) !== null)
          setCreatedKeys((before) => (before.has(key) ? before : new Set(before).add(key)));
        // Va antes de volver a leer el curso, así la clase llega a la lista de la unidad diciendo que sube
        onActive(state.kind === 'uploading' ? state.lessonId : null);
      },
      onCreated: () => {
        if (alive.current) onSettled();
      },
      ...(waitToRetry ? { waitToRetry } : {}),
    });
    abort.current = null;
    if (!alive.current) return;
    // No es algo que se arregle reintentando. Desde aquí ninguna clase de la página invita a subir video
    if (result === 'not_configured') markVideoUploadUnavailable();
    setEnd(result);
    focusNext.current = { kind: 'note' };
    setPhase('finished');
    onSettled();
  };

  /** Vuelve a revisar con otra lista. Los archivos que ya se volvieron clase se siguen reconociendo */
  const reset = (keep: readonly Row[]) => {
    setRows(keep);
    setStates(new Map());
    setEnd(null);
    setAnnounced('');
    focusNext.current = { kind: 'chooser' };
    setPhase('review');
  };

  const total = states.size;
  const order = [...states.keys()];
  const currentKey = [...states].find(
    ([, state]) =>
      state.kind === 'creating' || state.kind === 'offline' || state.kind === 'uploading',
  )?.[0];
  const current = currentKey === undefined ? null : order.indexOf(currentKey) + 1;
  const endText = phase === 'finished' && end !== null ? endNote(end, [...states.values()]) : null;
  // La que ya es clase se reintenta en esa misma clase
  const toRetry =
    phase === 'finished'
      ? rows
          .filter((row) => retryable(states.get(row.key)))
          .map((row) => ({ ...row, lessonId: createdLesson(states.get(row.key)) ?? undefined }))
      : [];
  // Con alguna que ya es clase, empezar no es crear todas
  const resuming = ready.some((row) => row.lessonId !== undefined);

  return (
    <section
      ref={section}
      aria-label={copy.title}
      className="flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-surface p-4 sm:p-5"
    >
      {unavailable && phase === 'review' ? (
        <p role="status" className="m-0 rounded-md bg-muted p-3 text-sm text-fg">
          {lessonCopy.videoUnavailable}
        </p>
      ) : null}
      {phase === 'review' && !unavailable ? (
        <div className="flex flex-col gap-3">
          {rows.length > 0 ? (
            <div className="flex flex-col gap-0.5">
              <h2 className="m-0 text-lg font-bold text-heading">{copy.chosen(rows.length)}</h2>
              <p className="m-0 text-sm text-fg-muted">{copy.intro}</p>
            </div>
          ) : null}
          <span id={`${id}-videos`} className="sr-only">
            {copy.filesLabel}
          </span>
          {/* El mismo selector antes y después de elegir, para que el foco se quede en él */}
          <FileChooser
            id={chooserId}
            labelledBy={`${id}-videos`}
            {...(limits.value ? { describedBy: `${id}-limites` } : {})}
            accept={acceptOf(limits.value)}
            fileName={rows.length === 0 ? null : copy.chosen(rows.length)}
            chooseText={copy.choose}
            emptyText={copy.none}
            dropText={
              rows.length === 0
                ? touch
                  ? copy.dropTouch
                  : copy.drop
                : touch
                  ? copy.dropMoreTouch
                  : copy.dropMore
            }
            {...(rows.length === 0
              ? {
                  zoneIcon: <Film aria-hidden />,
                  zoneHint: (
                    <span className="max-w-md text-base text-fg-muted">{copy.dropHint}</span>
                  ),
                }
              : {})}
            onChooseMany={add}
          />
          {limits.value ? (
            <p id={`${id}-limites`} className="m-0 text-sm text-fg-muted">
              {lessonCopy.videoLimits(sizeLabel(limits.value.maxBytes), typesLabel(limits.value))}
            </p>
          ) : null}
        </div>
      ) : null}
      {phase === 'running' ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {/* Solo el cambio de clase se anuncia. El avance de cada una se ve en su renglón sin repetirse en voz alta */}
          <h2 className="m-0 text-lg font-bold text-heading">
            <span role="status">
              {current === null ? copy.title : copy.running(current, total)}
            </span>
          </h2>
          <Button
            variant="secondary"
            data-cancel=""
            disabled={cancelling}
            onClick={() => {
              setAskingCancel(true);
            }}
          >
            {cancelling ? copy.cancelling : copy.cancel}
          </Button>
          <p className="m-0 flex basis-full gap-2 rounded-md bg-warning-soft p-3 text-sm text-warning">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {copy.keepOpen}
          </p>
        </div>
      ) : null}
      {/* Al terminar recibe el foco y sube a la vista */}
      <div ref={note} tabIndex={-1} className={cn('outline-none', endText === null && 'sr-only')}>
        <EndNoteView note={endText} />
      </div>
      {rows.length > 0 ? (
        <ol
          aria-label={copy.listLabel(blockTitle)}
          className="@container m-0 flex list-none flex-col divide-y divide-line border-y border-line p-0"
        >
          {rows.map((row, index) => {
            const skip = phase === 'review' ? skipOf(row) : null;
            const state = states.get(row.key);
            const toOpen = phase === 'finished' ? lessonToOpen(state) : null;
            const fileLine = copy.rowFile(row.file.name, sizeLabel(row.file.size));
            // Los avisos del renglón, en el orden en que se ven. Describen su nombre y su botón de quitar, porque el nombre
            // de uno que se salta no se puede enfocar y con el teclado solo se llega a Quitar
            const notes: RowNote[] = [];
            const problem =
              skip?.kind === 'problem' ? problemText(skip.problem, row.file, limits.value) : null;
            if (problem !== null)
              notes.push({ key: 'problema', text: copy.rejected(problem), tone: 'danger' });
            if (skip?.kind === 'already')
              notes.push({ key: 'ya', text: copy.alreadyCreated, tone: 'warning' });
            if (skip?.kind === 'taken')
              notes.push({ key: 'nombre', text: copy.titleTaken, tone: 'warning' });
            if (skip?.kind === 'gone')
              notes.push({ key: 'no-esta', text: copy.resumeGone, tone: 'warning' });
            if (skip?.kind === 'notKept')
              notes.push({ key: 'no-guarda', text: copy.resumeNotKept, tone: 'warning' });
            if (phase === 'review' && skip === null) {
              if (row.lessonId !== undefined)
                notes.push({ key: 'sigue', text: copy.resumes, tone: 'plain' });
              if (looksLikeCopy(row.file.name))
                notes.push({ key: 'copia', text: copy.looksCopy, tone: 'warning' });
              const number = leadingNumber(row.file.name);
              if (number !== null && repeated.has(number))
                notes.push({ key: 'numero', text: copy.sameNumber(number), tone: 'warning' });
              if (row.lessonId === undefined && repeatedTitles.has(titleKey(row.title.trim())))
                notes.push({ key: 'repetido', text: copy.sameTitle, tone: 'warning' });
            }
            const noteId = (key: string) => `${id}-fila-${String(index)}-${key}`;
            const describedBy = notes.map((note) => noteId(note.key)).join(' ') || undefined;
            const fileId = noteId('archivo');
            const badge = state ? badgeOf(state, online) : null;
            return (
              <li key={row.key} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 py-3">
                <span
                  aria-hidden
                  className={cn(
                    'grid size-10 place-items-center rounded-md [&_svg]:size-5',
                    skip === null ? 'bg-primary-soft text-heading' : 'bg-muted text-fg-muted',
                  )}
                >
                  <Film />
                </span>
                <div className="flex min-w-0 flex-col gap-1.5">
                  {phase === 'review' ? (
                    // El archivo va a la derecha de su nombre. Donde le quitaría lugar al nombre va debajo
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-1 gap-y-1 @2xl:grid-cols-[minmax(0,1fr)_13rem_auto] @2xl:gap-x-3">
                      <TextField
                        className="min-w-0"
                        label={copy.rowLabel(index + 1)}
                        labelHidden
                        data-title=""
                        describedBy={[fileId, describedBy].filter(Boolean).join(' ')}
                        value={row.title}
                        maxLength={LESSON_TITLE_MAX}
                        // La que ya es clase se renombra desde su editor
                        disabled={
                          skip?.kind === 'problem' ||
                          skip?.kind === 'already' ||
                          row.lessonId !== undefined
                        }
                        error={
                          skip === null && row.title.trim() === '' ? copy.titleMissing : undefined
                        }
                        onChange={(event) => {
                          const title = event.target.value;
                          setRows(
                            rows.map((item) => (item.key === row.key ? { ...item, title } : item)),
                          );
                        }}
                      />
                      {/* Un nombre de archivo largo no se sale del renglón, y solo se parte si no cabe */}
                      <span
                        id={fileId}
                        className="text-sm wrap-anywhere text-fg-muted @max-2xl:col-span-2 @max-2xl:row-start-2 @2xl:flex @2xl:min-h-12 @2xl:items-center"
                      >
                        {fileLine}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="mt-0.5 shrink-0"
                        data-remove=""
                        title={copy.remove}
                        aria-label={copy.removeFor(row.file.name)}
                        aria-describedby={describedBy}
                        onClick={() => {
                          // El renglón se va con el botón. El foco pasa al Quitar que queda en su lugar
                          focusNext.current = { kind: 'remove', index };
                          setRows(rows.filter((item) => item.key !== row.key));
                        }}
                      >
                        <X aria-hidden />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <div className="flex min-w-0 flex-1 basis-48 flex-col">
                        <span className="text-base font-semibold break-words text-fg">
                          {row.title.trim()}
                        </span>
                        <span className="text-sm wrap-anywhere text-fg-muted">{fileLine}</span>
                      </div>
                      {badge ? (
                        <span aria-hidden className="shrink-0">
                          <Badge variant={badge.variant}>{badge.name}</Badge>
                        </span>
                      ) : null}
                    </div>
                  )}
                  {notes.map((note) => (
                    <p
                      key={note.key}
                      id={noteId(note.key)}
                      className={cn('m-0 flex gap-2 text-sm', NOTE_TONES[note.tone])}
                    >
                      {note.tone === 'plain' ? null : (
                        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                      )}
                      {note.text}
                    </p>
                  ))}
                  {state?.kind === 'uploading' ? (
                    <div className="flex items-center gap-3">
                      <ProgressBar
                        className="flex-1"
                        value={state.percent}
                        max={100}
                        label={copy.states.uploading(state.percent)}
                      />
                      <span aria-hidden className="shrink-0 text-sm text-fg-muted tabular-nums">
                        {copy.percent(state.percent)}
                      </span>
                    </div>
                  ) : null}
                  {state ? (
                    <p
                      className={cn(
                        'm-0 text-sm text-fg-muted',
                        saidByBadge(state, online) && 'sr-only',
                      )}
                    >
                      {stateText(state, online)}
                    </p>
                  ) : null}
                  {toOpen !== null ? (
                    <div>
                      <Button
                        type="button"
                        variant="tint"
                        size="sm"
                        className="pointer-coarse:min-h-touch"
                        aria-label={copy.openFor(row.title.trim())}
                        onClick={() => {
                          onOpenLesson(toOpen);
                        }}
                      >
                        {copy.open}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
      {phase === 'review' ? (
        <p role="status" className="sr-only">
          {announced}
        </p>
      ) : null}
      {phase === 'review' && !unavailable && rows.length > 0 ? (
        <div className="flex flex-col gap-2">
          {skipped > 0 ? (
            <p className="m-0 text-sm text-fg">{copy.rejectedCount(skipped)}</p>
          ) : null}
          {missingTitle ? (
            <p className="m-0 text-sm text-danger">{copy.missingTitleAt(missingAt + 1)}</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {ready.length > 0 ? (
              // Con un nombre vacío no se deshabilita, porque no diría por qué. Al tocarlo lleva a ese nombre
              <Button className={WRAPS} disabled={!limits.read} onClick={() => void start()}>
                {resuming ? copy.startResume(ready.length) : copy.start(ready.length)}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              onClick={() => {
                // Para volver a empezar si se eligió la carpeta equivocada. El foco pasa a elegir videos
                focusNext.current = { kind: 'chooser' };
                setRows([]);
              }}
            >
              {copy.removeAll}
            </Button>
          </div>
        </div>
      ) : null}
      {phase === 'finished' ? (
        <div className="flex flex-wrap items-center gap-2">
          {toRetry.length > 0 ? (
            <Button
              className={WRAPS}
              onClick={() => {
                reset(toRetry);
              }}
            >
              {copy.retry(toRetry.length)}
            </Button>
          ) : (
            finalAction
          )}
          <Button
            variant="secondary"
            onClick={() => {
              reset([]);
            }}
          >
            {copy.again}
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={askingCancel && phase === 'running'}
        danger
        title={copy.cancelAsk.title}
        body={copy.cancelAsk.body}
        confirmLabel={copy.cancelAsk.confirm}
        cancelLabel={copy.cancelAsk.keep}
        onCancel={() => {
          setAskingCancel(false);
        }}
        onConfirm={() => {
          setAskingCancel(false);
          setCancelling(true);
          abort.current?.abort(KEEP_UPLOAD);
        }}
      />
    </section>
  );
}
