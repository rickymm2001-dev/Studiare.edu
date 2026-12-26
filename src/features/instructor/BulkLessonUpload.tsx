// Subir varias clases de una vez en una unidad. Se eligen los videos, se revisa el nombre que se propone para cada clase y
// al empezar se crea cada una en borrador y se sube su video, de una en una y en orden (runBulkUpload). Lo que no se puede
// subir por su tamaño o su tipo se marca antes y se salta sin detener a los demás. Tampoco se repite lo que ya se subió:
// un video que ya se volvió clase desde esta lista, o un nombre que ya tiene una clase de la unidad, se salta. Al terminar,
// lo que no se creó se puede reintentar con los mismos archivos. Mientras sube, salir de la pantalla pregunta con su propio
// aviso, y si se sale de todos modos la subida en curso queda cortada para seguirla desde el editor de esa clase
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import { KEEP_UPLOAD } from '@/data/video/uploadMemory';
import { acceptOf, sizeLabel, typesLabel, type VideoLimits } from '@/data/video/videoLimits';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { FileChooser } from '@/ui/components/file-chooser';
import { ProgressBar } from '@/ui/components/progress-bar';
import {
  fileKey,
  fileProblemOf,
  lessonTitleOf,
  sortByFileName,
  titleKey,
  type FileProblem,
} from './bulkLessons';
import {
  createdLesson,
  retryable,
  runBulkUpload,
  tallyOf,
  type BulkEnd,
  type BulkRowState,
  type WaitToRetry,
} from './bulkUpload';
import { ActionNote } from './InstructorShared';
import { failureText, text } from './instructorState';
import { LESSON_TITLE_MAX } from './lessonLimits';
import { useUnsavedChanges } from './useUnsavedChanges';
import { readVideoDuration, type ReadVideoDuration } from './videoFileDuration';
import { markVideoUploadUnavailable, useVideoUploadUnavailable } from './videoUploadAvailability';

const copy = text.bulkUpload;
const lessonCopy = text.lesson;

interface Row {
  key: string;
  file: File;
  title: string;
}

type Phase = 'review' | 'running' | 'finished';

/**
 * Por qué un renglón no se va a subir. problem es el tamaño o el tipo, already que ese mismo archivo ya se volvió clase
 * desde esta lista y taken que la unidad ya tiene una clase con ese nombre
 */
type Skip = { kind: 'problem'; problem: FileProblem } | { kind: 'already' } | { kind: 'taken' };

/** A dónde va el foco después de que se va el botón que lo tenía */
type FocusTarget = { kind: 'remove'; index: number } | { kind: 'chooser' | 'cancel' | 'note' };

/** Lo que dice el renglón de un video que no se puede subir */
function problemText(problem: FileProblem, file: File, limits: VideoLimits): string {
  return problem === 'type'
    ? lessonCopy.videoWrongType(typesLabel(limits))
    : lessonCopy.videoTooLarge(sizeLabel(file.size), sizeLabel(limits.maxBytes));
}

/** Lo que dice el renglón de un video según en qué va */
function stateText(state: BulkRowState): string {
  const states = copy.states;
  switch (state.kind) {
    case 'waiting':
      return states.waiting;
    case 'creating':
      return states.creating;
    case 'offline':
      return states.offline;
    case 'uploading':
      return states.uploading(state.percent);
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
      return states.skipped;
  }
}

/** Por qué se detuvo la tanda, con las palabras de cada falla */
function stopText(end: Exclude<BulkEnd, 'done' | 'cancelled'>): string {
  if (end === 'no_session' || end === 'not_instructor' || end === 'not_found' || end === 'network')
    return failureText({ reason: end });
  return lessonCopy.videoFailed[end];
}

/** El aviso del final. Es de error si algo quedó sin video, no se creó o la tanda se detuvo por una falla */
function endNote(end: BulkEnd, states: Iterable<BulkRowState>) {
  const tally = tallyOf(states);
  const parts = [
    ...(tally.done > 0 ? [copy.summary.done(tally.done), copy.summary.processing] : []),
    ...(tally.withoutVideo > 0 ? [copy.summary.withoutVideo(tally.withoutVideo)] : []),
    ...(tally.notCreated > 0 ? [copy.summary.notCreated(tally.notCreated)] : []),
    ...(end === 'cancelled'
      ? [copy.summary.cancelled]
      : end === 'done'
        ? []
        : [copy.summary.stopped(stopText(end))]),
  ];
  const clean =
    tally.withoutVideo === 0 && tally.notCreated === 0 && (end === 'done' || end === 'cancelled');
  return { kind: clean ? ('ok' as const) : ('error' as const), text: parts.join(' ') };
}

/** La clase que dejó el renglón, si alcanzó a crearse y le falta su video */
function lessonToOpen(state: BulkRowState | undefined): string | null {
  if (state?.kind === 'uploadFailed') return state.lessonId;
  if (state?.kind === 'cancelled') return state.lessonId;
  return null;
}

/** La clase que todavía no se crea, para decir en el aviso al salir cuántas faltan */
const pending = (state: BulkRowState) =>
  state.kind === 'waiting' || state.kind === 'creating' || state.kind === 'offline';

export function BulkLessonUpload({
  api,
  blockId,
  blockTitle,
  existingTitles,
  onSettled,
  onRunning,
  onActive,
  onOpenLesson,
  readDuration = readVideoDuration,
  waitToRetry,
}: {
  api: InstructorApi;
  blockId: string;
  blockTitle: string;
  /** Los nombres de las clases que ya tiene la unidad, para no crear otra igual */
  existingTitles: readonly string[];
  /** Una clase quedó creada, o terminó la tanda. El curso se vuelve a leer */
  onSettled: () => void;
  /** true mientras la tanda corre */
  onRunning: (running: boolean) => void;
  /** La clase cuyo video se está subiendo ahora, o null. Su renglón no deja abrirla, moverla ni borrarla */
  onActive: (lessonId: string | null) => void;
  /** Abre en la página la clase que quedó sin video */
  onOpenLesson: (lessonId: string) => void;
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
  // Los archivos que ya se volvieron clase desde esta lista. Sobrevive a Subir otros videos, para no repetirlos
  const [createdKeys, setCreatedKeys] = useState<ReadonlySet<string>>(new Set());
  // El tope y los tipos permitidos. read es que ya se preguntó, y null en limits es que no se pudieron leer
  const [limits, setLimits] = useState<{ read: boolean; value: VideoLimits | null }>({
    read: false,
    value: null,
  });
  const unavailable = useVideoUploadUnavailable();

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
  useEffect(() => {
    onRunning(phase === 'running');
  }, [phase, onRunning]);

  // El foco no se pierde cuando se va el botón que lo tenía. Si está en otra parte de la página no se le quita
  const section = useRef<HTMLElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const focusNext = useRef<FocusTarget | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    const root = section.current;
    if (!target || !root) return;
    focusNext.current = null;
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

  const takenTitles = new Set(existingTitles.map(titleKey));
  const skipOf = (row: Row): Skip | null => {
    const problem = fileProblemOf(row.file, limits.value);
    if (problem !== null) return { kind: 'problem', problem };
    if (createdKeys.has(row.key)) return { kind: 'already' };
    const title = row.title.trim();
    return title !== '' && takenTitles.has(titleKey(title)) ? { kind: 'taken' } : null;
  };
  const ready = rows.filter((row) => skipOf(row) === null);
  const skipped = rows.length - ready.length;
  const missingTitle = ready.some((row) => row.title.trim() === '');

  const add = (chosen: readonly File[]) => {
    // Elegir otra vez el mismo archivo no lo repite. Lo que ya se corrigió se queda
    const seen = new Set(rows.map((row) => row.key));
    const fresh = chosen
      .filter((file) => !seen.has(fileKey(file)))
      .map((file) => ({ key: fileKey(file), file, title: lessonTitleOf(file.name) }));
    setRows(sortByFileName([...rows, ...fresh], (row) => row.file.name));
  };

  const start = async () => {
    if (phase !== 'review' || unavailable || !limits.read || missingTitle) return;
    const items = ready.map((row) => ({ key: row.key, file: row.file, title: row.title.trim() }));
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
    // El botón de empezar se va. El foco pasa a Cancelar todo, que es lo único que queda por hacer
    focusNext.current = { kind: 'cancel' };
    setPhase('running');
    const result = await runBulkUpload({
      api,
      blockId,
      items,
      readDuration,
      signal: controller.signal,
      onState: (key, state) => {
        if (!alive.current) return;
        setStates((before) => new Map(before).set(key, state));
        if (createdLesson(state) !== null)
          setCreatedKeys((before) => (before.has(key) ? before : new Set(before).add(key)));
        // Va antes de volver a leer el curso, así la clase llega a la unidad ya marcada como ocupada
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
  const currentRow = rows.find((row) => row.key === currentKey);
  const currentState = currentKey === undefined ? undefined : states.get(currentKey);
  const endText = phase === 'finished' && end !== null ? endNote(end, states.values()) : null;
  const toRetry = phase === 'finished' ? rows.filter((row) => retryable(states.get(row.key))) : [];

  return (
    <section
      ref={section}
      aria-labelledby={`${id}-titulo`}
      className="flex flex-col gap-3 rounded-lg bg-muted p-3"
    >
      <div>
        <h4 id={`${id}-titulo`} className="text-lg font-bold text-heading">
          {copy.title}
        </h4>
        <p className="text-sm text-fg-muted">{copy.intro}</p>
      </div>
      {unavailable && phase === 'review' ? (
        <p role="status" className="rounded-lg bg-surface p-3 text-sm">
          {lessonCopy.videoUnavailable}
        </p>
      ) : null}
      {phase === 'review' && !unavailable ? (
        <div className="flex flex-col gap-1">
          <span id={`${id}-videos`} className="font-semibold">
            {copy.filesLabel}
          </span>
          <FileChooser
            id={chooserId}
            labelledBy={`${id}-videos`}
            accept={acceptOf(limits.value)}
            fileName={rows.length === 0 ? null : copy.chosen(rows.length)}
            chooseText={copy.choose}
            emptyText={copy.none}
            onChooseMany={add}
          />
          {limits.value ? (
            <p className="text-sm text-fg-muted">
              {lessonCopy.videoLimits(sizeLabel(limits.value.maxBytes), typesLabel(limits.value))}
            </p>
          ) : null}
        </div>
      ) : null}
      {rows.length > 0 ? (
        <ol
          aria-label={copy.listLabel(blockTitle)}
          className="m-0 flex list-none flex-col gap-2 p-0"
        >
          {rows.map((row, index) => {
            const skip = phase === 'review' ? skipOf(row) : null;
            const state = states.get(row.key);
            const toOpen = phase === 'finished' ? lessonToOpen(state) : null;
            const fileLine = copy.rowFile(row.file.name, sizeLabel(row.file.size));
            return (
              <li key={row.key} className="flex flex-col gap-2 rounded-lg bg-surface p-3">
                {phase === 'review' ? (
                  <div className="flex flex-wrap items-start gap-2">
                    <TextField
                      className="min-w-0 flex-1 basis-56"
                      label={copy.rowLabel(index + 1)}
                      hint={fileLine}
                      // Un nombre de archivo sin espacios no se sale del renglón en el teléfono
                      hintClassName="break-all"
                      value={row.title}
                      maxLength={LESSON_TITLE_MAX}
                      disabled={skip?.kind === 'problem' || skip?.kind === 'already'}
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
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="sm:mt-[2.125rem]"
                      data-remove=""
                      aria-label={copy.removeFor(row.file.name)}
                      onClick={() => {
                        // El renglón se va con el botón. El foco pasa al Quitar que queda en su lugar
                        focusNext.current = { kind: 'remove', index };
                        setRows(rows.filter((item) => item.key !== row.key));
                      }}
                    >
                      {copy.remove}
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col">
                    <span className="font-bold text-fg">{row.title.trim()}</span>
                    <span className="text-sm break-all text-fg-muted">{fileLine}</span>
                  </div>
                )}
                {skip?.kind === 'problem' && limits.value ? (
                  <p className="text-sm text-danger">
                    {copy.rejected(problemText(skip.problem, row.file, limits.value))}
                  </p>
                ) : null}
                {skip?.kind === 'already' ? (
                  <p className="text-sm text-danger">{copy.alreadyCreated}</p>
                ) : null}
                {skip?.kind === 'taken' ? (
                  <p className="text-sm text-danger">{copy.titleTaken}</p>
                ) : null}
                {state ? <p className="text-sm">{stateText(state)}</p> : null}
                {state?.kind === 'uploading' ? (
                  <ProgressBar
                    value={state.percent}
                    max={100}
                    label={copy.states.uploading(state.percent)}
                  />
                ) : null}
                {toOpen !== null ? (
                  <div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label={copy.openFor(row.title.trim())}
                      onClick={() => {
                        onOpenLesson(toOpen);
                      }}
                    >
                      {copy.open}
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}
      {phase === 'review' && skipped > 0 ? (
        <p className="text-sm">{copy.rejectedCount(skipped)}</p>
      ) : null}
      {phase === 'review' && !unavailable && ready.length > 0 ? (
        <div>
          <Button disabled={!limits.read || missingTitle} onClick={() => void start()}>
            {copy.start(ready.length)}
          </Button>
        </div>
      ) : null}
      {phase === 'running' ? (
        <>
          {/* Solo el cambio de clase se anuncia. El avance de cada una se ve aquí sin repetirse en voz alta */}
          <p role="status" className="text-sm font-semibold">
            {current === null ? null : copy.running(current, total)}
          </p>
          {currentRow && currentState ? (
            <p className="text-sm wrap-anywhere">
              {copy.now(currentRow.title.trim(), stateText(currentState))}
            </p>
          ) : null}
          <p className="text-sm text-fg-muted">{copy.keepOpen}</p>
          <div>
            <Button
              variant="secondary"
              data-cancel=""
              disabled={cancelling}
              onClick={() => {
                setCancelling(true);
                abort.current?.abort(KEEP_UPLOAD);
              }}
            >
              {cancelling ? copy.cancelling : copy.cancel}
            </Button>
          </div>
        </>
      ) : null}
      {/* Al pie, junto a lo que sigue. Al terminar recibe el foco y sube a la vista */}
      <div ref={note} tabIndex={-1} className="outline-none">
        <ActionNote note={endText} />
      </div>
      {phase === 'finished' ? (
        <div className="flex flex-wrap items-center gap-2">
          {toRetry.length > 0 ? (
            <Button
              variant="secondary"
              onClick={() => {
                reset(toRetry);
              }}
            >
              {copy.retry(toRetry.length)}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            onClick={() => {
              reset([]);
            }}
          >
            {copy.again}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
