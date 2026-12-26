// Subir varias clases de una vez en una unidad. Se eligen los videos, se revisa el nombre que se propone para cada clase y
// al empezar se crea cada una en borrador y se sube su video, de una en una y en orden (runBulkUpload). Lo que no se puede
// subir por su tamaño o su tipo se marca antes y se salta sin detener a los demás. Mientras sube, salir de la pantalla
// pregunta, y si se sale de todos modos la subida en curso queda cortada para seguirla desde el editor de esa clase
import { useEffect, useId, useRef, useState } from 'react';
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
  LESSON_TITLE_MAX,
  sortByFileName,
  type FileProblem,
} from './bulkLessons';
import { runBulkUpload, tallyOf, type BulkEnd, type BulkRowState } from './bulkUpload';
import { ActionNote } from './InstructorShared';
import { failureText, text } from './instructorState';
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
  if (end === 'no_session' || end === 'not_instructor' || end === 'not_found')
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

export function BulkLessonUpload({
  api,
  blockId,
  blockTitle,
  onSettled,
  onRunning,
  onOpenLesson,
  readDuration = readVideoDuration,
}: {
  api: InstructorApi;
  blockId: string;
  blockTitle: string;
  /** Una clase quedó creada, o terminó la tanda. El curso se vuelve a leer */
  onSettled: () => void;
  /** true mientras la tanda corre */
  onRunning: (running: boolean) => void;
  /** Abre en la página la clase que quedó sin video */
  onOpenLesson: (lessonId: string) => void;
  /** Solo cambia en pruebas */
  readDuration?: ReadVideoDuration;
}) {
  const id = useId();
  const [rows, setRows] = useState<readonly Row[]>([]);
  const [states, setStates] = useState<ReadonlyMap<string, BulkRowState>>(new Map());
  const [phase, setPhase] = useState<Phase>('review');
  const [end, setEnd] = useState<BulkEnd | null>(null);
  const [cancelling, setCancelling] = useState(false);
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

  // Salir con la lista armada o a media subida pregunta antes. Si se sale igual, la subida en curso se corta como al
  // cerrar el editor de una clase, para seguirla después con el mismo archivo
  useUnsavedChanges(phase === 'running' || (phase === 'review' && rows.length > 0));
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

  const problemOf = (file: File) => fileProblemOf(file, limits.value);
  const ready = rows.filter((row) => problemOf(row.file) === null);
  const rejected = rows.length - ready.length;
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
    setStates(
      new Map(items.map((item): [string, BulkRowState] => [item.key, { kind: 'waiting' }])),
    );
    setEnd(null);
    setCancelling(false);
    setPhase('running');
    const result = await runBulkUpload({
      api,
      blockId,
      items,
      readDuration,
      signal: controller.signal,
      onState: (key, state) => {
        if (alive.current) setStates((before) => new Map(before).set(key, state));
      },
      onSettled: () => {
        if (alive.current) onSettled();
      },
    });
    abort.current = null;
    if (!alive.current) return;
    // No es algo que se arregle reintentando. Desde aquí ninguna clase de la página invita a subir video
    if (result === 'not_configured') markVideoUploadUnavailable();
    setEnd(result);
    setPhase('finished');
    onSettled();
  };

  const reset = () => {
    setRows([]);
    setStates(new Map());
    setEnd(null);
    setPhase('review');
  };

  const total = states.size;
  const order = [...states.keys()];
  const currentKey = [...states].find(
    ([, state]) => state.kind === 'creating' || state.kind === 'uploading',
  )?.[0];
  const current = currentKey === undefined ? null : order.indexOf(currentKey) + 1;
  const note = phase === 'finished' && end !== null ? endNote(end, states.values()) : null;

  return (
    <section
      aria-labelledby={`${id}-titulo`}
      className="flex flex-col gap-3 rounded-lg bg-muted p-3"
    >
      <div>
        <h4 id={`${id}-titulo`} className="text-lg font-bold text-heading">
          {copy.title}
        </h4>
        <p className="text-sm text-fg-muted">{copy.intro}</p>
      </div>
      <ActionNote note={note} />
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
            id={`${id}-videos-archivo`}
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
            const problem = problemOf(row.file);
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
                      value={row.title}
                      maxLength={LESSON_TITLE_MAX}
                      disabled={problem !== null}
                      error={
                        problem === null && row.title.trim() === '' ? copy.titleMissing : undefined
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
                      aria-label={copy.removeFor(row.file.name)}
                      onClick={() => {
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
                {problem !== null && limits.value ? (
                  <p className="text-sm text-danger">
                    {copy.rejected(problemText(problem, row.file, limits.value))}
                  </p>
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
      {phase === 'review' && rejected > 0 ? (
        <p className="text-sm">{copy.rejectedCount(rejected)}</p>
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
          <p role="status" className="text-sm font-semibold">
            {current === null ? null : copy.running(current, total)}
          </p>
          <p className="text-sm text-fg-muted">{copy.keepOpen}</p>
          <div>
            <Button
              variant="secondary"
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
      {phase === 'finished' ? (
        <div>
          <Button variant="ghost" onClick={reset}>
            {copy.again}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
