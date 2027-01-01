// El video de una clase. Los que ya tiene, los que van en camino y el lugar para subir uno. La subida vive en videoUploads.ts, así
// que salir de la clase no la corta y al volver se ve en qué va. El navegador nunca ve el id del video. El instructor ve cada
// uno con el mismo reproductor del alumno (LessonPlayer), que pide la dirección al servidor igual que en la clase
import { Play, Plus, RefreshCw, TriangleAlert, Video, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { LessonDetail } from '@/data/instructor/instructorApi';
import { forgetUpload, isSameFile, readKeptUpload } from '@/data/video/uploadMemory';
import {
  acceptOf,
  sizeLabel,
  typesLabel,
  videoFileProblem,
  type VideoLimits,
} from '@/data/video/videoLimits';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { FileChooser } from '@/ui/components/file-chooser';
import { ProgressBar } from '@/ui/components/progress-bar';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { useOnlineStatus } from '@/ui/hooks/use-online-status';
import { LoadingState } from '@/ui/states/states';
import { focusLost } from '../course/courseActions';
import { ActionNote } from '../InstructorShared';
import { text, useActionNote } from '../instructorState';
import { useVideoSwap, type SwapAction } from '../useVideoSwap';
import { TOUCH_QUERY } from '../touch';
import { readVideoDuration } from '../videoFileDuration';
import { useVideoUploadUnavailable } from '../videoUploadAvailability';
import { VideoSwapClosed, VideoSwapList } from '../VideoSwapList';
import { FirstVideoStatus } from './FirstVideoStatus';
import { LessonSection } from './LessonSection';
import { durationNoteAfterUpload, saidOf, type VideoTools } from './lessonVideo';
import {
  cancelVideoUpload,
  dismissVideoUpload,
  startVideoUpload,
  useArrivedParts,
  useVideoUpload,
  watchVideoUpload,
} from './videoUploads';

const copy = text.lesson;

// El reproductor se baja hasta que alguien pide ver un video
const LessonPlayer = lazy(() =>
  import('@/features/video/LessonPlayer').then((module) => ({ default: module.LessonPlayer })),
);

/** El lugar para elegir el video o, si no está, lo que dice en qué va. Ahí pasa el foco cuando se va lo que lo tenía */
const videoSpot = (labelId: string): HTMLElement | null =>
  document.getElementById(`${labelId}-video`) ?? document.getElementById(`${labelId}-camino`);

/** La vista del instructor no manda avance. El servidor tampoco lo contaría, aquí ni siquiera sale el aviso */
const noProgress = () => Promise.resolve(false);

export function VideoPanel({
  api,
  lesson,
  videoPending,
  reload,
  open: editorOpen,
  onStep,
  sectionId,
  className,
  loadPlayback,
  readDuration = readVideoDuration,
}: {
  api: InstructorApi;
  lesson: LessonDetail;
  /** El curso dice que el primer video ya va en camino. undefined es que el curso todavía no se lee */
  videoPending: boolean | undefined;
  reload: () => void;
  /** false es que su pestaña está escondida. Un video abierto se cierra */
  open: boolean;
  /** Avisa si lo que sigue en la clase es elegir o subir su video, que entonces lleva el botón lleno */
  onStep?: ((now: boolean) => void) | undefined;
  sectionId?: string;
  className?: string;
} & VideoTools) {
  const labelId = useId();
  const viewId = useId();
  const limitsId = useId();
  const videos = lesson.assets.filter((a) => a.kind === 'video');
  // Cuántas veces cambió el video que se ve, para que el reproductor vuelva a pedirlo
  const [swaps, setSwaps] = useState(0);
  // La clase como estaba cuando el servidor puso el video. Hasta que se vuelve a leer todavía no lo trae
  const [landed, setLanded] = useState<LessonDetail | null>(null);
  // Los videos nuevos que van en camino. La clase sigue mostrando los de antes hasta que el servidor hace el cambio
  const swap = useVideoSwap({
    api,
    lessonId: lesson.id,
    active: editorOpen,
    onBunny: videos.filter((v) => v.source === 'bunny').map((v) => v.part),
    onSwapped: () => {
      setSwaps((count) => count + 1);
      setLanded(lesson);
      reload();
    },
  });
  const upload = useVideoUpload(lesson.id);
  const online = useOnlineStatus();
  const touch = useMediaQuery(TOUCH_QUERY);
  // El video que se está subiendo ahora, desde que empieza hasta que el servidor dice en qué va
  const uploading = upload !== null && upload.phase !== 'ended' ? upload.part : null;
  const busy = uploading !== null;
  // Lo que ya llegó completo, por si el servidor no contesta en qué va
  const arrived = useArrivedParts(lesson.id);
  // Un video en camino ya ocupa su número, aunque la clase todavía no lo muestre
  const landing = videos.length === 0 && landed === lesson;
  const waitingParts = swap.parts.filter((p) => p.state !== 'live' || landing).map((p) => p.part);
  const parts = [...new Set([...videos.map((v) => v.part), ...waitingParts, ...arrived])].sort(
    (a, b) => a - b,
  );
  const nextPart = Math.max(0, ...parts) + 1;
  // Su archivo no terminó de llegar o Bunny no pudo con él. Es lo primero que se sugiere volver a subir
  const unfinished = swap.parts
    .filter((p) => p.state === 'failed' || (p.state === 'waiting' && !arrived.includes(p.part)))
    .map((p) => p.part);
  // Su original ya llegó completo, aunque la clase todavía se vea en YouTube. No se pide otra vez
  const received = swap.parts
    .filter((p) => p.state === 'processing' || p.state === 'review' || p.state === 'reverted')
    .map((p) => p.part);
  // El servidor ya contestó en esta página que la subida de video no está lista. Desde entonces no se invita a subir,
  // tampoco el original de lo que sigue en YouTube
  const unavailable = useVideoUploadUnavailable();
  // Tampoco se invita mientras el servidor no demuestre que puede cambiar un video sin cortar la clase
  const closed = unavailable || swap.ready === 'no';
  // Lo que eligió el instructor. Vacío es un video más, un número es el video que se cambia por este, y null es que
  // no ha elegido y vale lo sugerido
  const [choice, setChoice] = useState<string | null>(() =>
    upload?.outcome?.kind === 'failed' ? String(upload.part) : null,
  );
  // Se sugiere primero volver a subir lo que no llegó completo y después el original de lo que sigue en YouTube y no tiene
  // ya uno en camino
  const taken = [...waitingParts, ...arrived];
  const pending =
    unfinished[0] ?? videos.find((v) => v.source === 'youtube' && !taken.includes(v.part))?.part;
  // Todavía no hay ningún video que se vea, solo los que van en camino. Entonces no hay nada que dejar, cambiar ni acompañar con
  // otro. Lo único que se puede hacer es volver a subir el que no llegó. Con uno anterior al cual regresar sí hay de dos
  const onlyComing =
    videos.length === 0 &&
    parts.length > 0 &&
    !swap.parts.some((p) => p.state === 'reverted' || p.canRestore || p.canYoutube);
  // Mientras el servidor no dice en qué va, o si no se pudo saber, ya se sabe que hay uno. Lo dice el curso, o llegó completo en
  // esta visita. Entonces la clase no está vacía, y elegir otro se lo encimaría
  const unheard = videos.length === 0 && !busy && swap.ready !== 'yes';
  const waiting = unheard && (videoPending === true || onlyComing);
  // Todavía no se sabe ni eso, porque el curso se está leyendo. Se espera un momento en lugar de decir que está vacía
  const unknown = unheard && !waiting && videoPending === undefined;
  const suggested = pending === undefined ? '' : String(pending);
  const choices = onlyComing ? unfinished : parts;
  const replaces =
    choice !== null &&
    ((choice === '' && !onlyComing) || choices.some((part) => String(part) === choice))
      ? choice
      : suggested;
  // Con el primero completo en camino no hay nada que subir
  const canChoose = !waiting && !unknown && (!onlyComing || unfinished.length > 0);
  // Al volver a la clase sigue elegido el archivo de la subida que se cortó, para intentarlo otra vez
  const [chosen, setFile] = useState<File | null>(() =>
    upload?.outcome?.kind === 'failed' ? upload.file : null,
  );
  const file = upload !== null && busy ? upload.file : chosen;
  // La duración del archivo elegido, leída en este navegador. null es que no se pudo leer
  const [length, setLength] = useState<{ file: File; seconds: number | null } | null>(null);
  const reading = useRef<File | null>(null);
  // El video que se está viendo
  const [viewing, setViewing] = useState<number | null>(null);
  // Al pasar a otra pestaña esto no se desmonta. El video abierto se cierra, para que no siga sonando escondido
  if (!editorOpen && viewing !== null) setViewing(null);
  const { note, setNote } = useActionNote();

  const ended = () => {
    reading.current = null;
    setFile(null);
    setLength(null);
    setChoice(null);
  };
  const latest = useRef({ reload, ended });
  useEffect(() => {
    latest.current = { reload, ended };
  });
  const { run } = swap;
  useEffect(
    () =>
      watchVideoUpload(lesson.id, {
        ask: run,
        changed: () => {
          latest.current.reload();
        },
        ended: ({ outcome }) => {
          if (outcome?.kind === 'done') latest.current.ended();
        },
      }),
    [lesson.id, run],
  );

  // El tope y los tipos permitidos. null es que no se han leído, y entonces decide el servidor
  const [limits, setLimits] = useState<VideoLimits | null>(null);
  useEffect(() => {
    if (!editorOpen || limits !== null) return;
    let alive = true;
    void api
      .lessonVideoLimits()
      .catch(() => null)
      .then((value) => {
        if (alive) setLimits(value);
      });
    return () => {
      alive = false;
    };
  }, [api, editorOpen, limits]);
  const problemOf = (candidate: File): string | null => {
    const problem = limits === null ? null : videoFileProblem(candidate, limits);
    if (limits === null || problem === null) return null;
    return problem === 'type'
      ? copy.videoWrongType(typesLabel(limits))
      : copy.videoTooLarge(sizeLabel(candidate.size), sizeLabel(limits.maxBytes));
  };

  const choose = (picked: File | null) => {
    dismissVideoUpload(lesson.id);
    setSwapped(false);
    const problem = picked ? problemOf(picked) : null;
    setNote(problem === null ? null : { kind: 'error', text: problem });
    setLength(null);
    if (!picked || problem !== null) {
      reading.current = null;
      setFile(null);
      return;
    }
    setFile(picked);
    reading.current = picked;
    const seconds = readDuration(picked).catch(() => null);
    void seconds.then((value) => {
      // Si ya se eligió otro archivo, esta lectura no es la suya
      if (reading.current === picked) setLength({ file: picked, seconds: value });
    });
  };

  const start = () => {
    if (!chosen || swap.ready !== 'yes') return;
    // Por si el tope se leyó después de elegir el archivo
    const problem = problemOf(chosen);
    if (problem !== null) {
      setNote({ kind: 'error', text: problem });
      return;
    }
    setNote(null);
    const part = replaces === '' ? nextPart : Number(replaces);
    void startVideoUpload({
      api,
      lessonId: lesson.id,
      part,
      file: chosen,
      // Si a otro video ya cargado le falta su duración, o la suma pasa del máximo, el total lo revisa el instructor. Uno
      // que todavía va en camino trae la suya al entrar y el servidor vuelve a sumar
      durationNote: durationNoteAfterUpload(
        videos,
        part,
        length?.file === chosen ? length.seconds : null,
      ),
    });
  };

  // Al empezar y al terminar el botón que tenía el foco se va. Pasa a lo que toma su lugar, para no volver al inicio
  const cancelButton = useRef<HTMLButtonElement>(null);
  const wasUploading = useRef(uploading);
  useEffect(() => {
    if (wasUploading.current === uploading) return;
    wasUploading.current = uploading;
    if (!focusLost()) return;
    (cancelButton.current ?? videoSpot(labelId))?.focus({ preventScroll: true });
  }, [uploading, labelId]);

  // La subida cortada de la parte elegida, si este navegador la recuerda y sigue abierta en el servidor
  const cut = swap.parts.find((p) => p.state === 'waiting' && String(p.part) === replaces);
  const kept = cut && !busy ? readKeptUpload(lesson.id, cut.part) : null;
  const resumable = kept !== null && kept.job === cut?.job ? kept : null;
  const continues = resumable !== null && file !== null && isSameFile(resumable, file);

  // La subida no avanza. Se dice por qué, para que no parezca trabada y nadie cierre la página
  const paused =
    upload?.phase !== 'sending'
      ? null
      : !online
        ? copy.videoOffline
        : upload.retryIn !== null
          ? copy.videoReconnecting(upload.retryIn)
          : null;
  const percent =
    upload !== null && upload.total > 0 ? Math.round((upload.sent / upload.total) * 100) : 0;
  const shown = viewing !== null && videos.some((v) => v.part === viewing) ? viewing : null;
  // Listo, por revisar o ya puesto. Solo mientras se procesa sirve decir que falta eso
  const settled =
    upload !== null &&
    swap.parts.some((p) => p.part === upload.part && ['review', 'live'].includes(p.state));
  const said = note ?? (upload === null ? null : saidOf(upload, settled));
  const only = videos.length === 1 ? videos[0] : undefined;
  // Abrir o cerrar el único video cambia un botón por otro, y el foco pasa al que toma su lugar
  const [swapped, setSwapped] = useState(false);
  // Con un solo video va su lugar completo para verlo, en vez del botón de su renglón
  const tile = only !== undefined && shown === null && file === null ? only : null;
  // Con un solo video cargado y sin una subida a medias no hace falta una lista para decir qué hacer con el que se suba. Hay un
  // botón para cambiarlo y otro para agregar uno más, y cada uno abre de una vez la lista de archivos
  const plain =
    !busy && only?.source === 'bunny' && parts.length === 1 && unfinished.length === 0
      ? only
      : null;
  const toggle = (part: number | null) => {
    setSwapped(true);
    setViewing(part);
  };
  // Con esos dos botones, elegir el archivo o arrepentirse cambia unos por otros
  const hasFile = file !== null;
  const hadFile = useRef(hasFile);
  useEffect(() => {
    if (hadFile.current === hasFile) return;
    hadFile.current = hasFile;
    if (!focusLost()) return;
    videoSpot(labelId)?.focus({ preventScroll: true });
  }, [hasFile, labelId]);
  // Sin ningún video, elegirlo es lo principal de la clase
  const first = parts.length === 0;
  const step = !closed && !busy && canChoose && (first || onlyComing || file !== null);
  useEffect(() => {
    onStep?.(step);
  }, [onStep, step]);
  const runSwap = async (action?: SwapAction) => {
    if (action?.action === 'cancel') forgetUpload(lesson.id, action.part);
    const result = await run(action);
    // Sin el que iba en camino la clase vuelve a estar sin video, y eso lo dicen el índice y la pregunta antes de enviarla
    if (action?.action === 'cancel' && result.ok && videos.length === 0) reload();
    return result;
  };
  // Lo que ya tienen los alumnos no se borra ni se esconde porque el video salió mal. Se cambia, y eso se dice donde se hace
  const fixable =
    (lesson.status === 'published' || lesson.status === 'hidden') &&
    videos.length > 0 &&
    !closed &&
    !busy &&
    file === null &&
    received.length === 0;

  return (
    <LessonSection title={copy.videoTitle} id={sectionId} className={className}>
      <ActionNote note={said} />
      {unknown ? <LoadingState label={copy.videoChecking} /> : null}
      {videos.length === 0 ? (
        // Con uno subiendo o en camino no está vacía. Y la zona para elegirlo ya lo dice
        busy || waiting || unknown || onlyComing || (first && !closed && file === null) ? null : (
          <p className="m-0 text-sm text-fg-muted">{copy.videoEmpty}</p>
        )
      ) : (
        <ul
          aria-label={copy.videoListLabel}
          className="m-0 flex list-none flex-col divide-y divide-line p-0"
        >
          {videos.map((video) => {
            const open = shown === video.part;
            const asked = !closed && !received.includes(video.part);
            return (
              <li
                key={video.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 first:pt-0 last:pb-0"
              >
                <Video aria-hidden className="size-4.5 shrink-0 text-fg-muted" />
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold">{copy.videoPart(video.part)}</span>
                  {video.source === 'youtube' ? (
                    <Badge variant={asked ? 'warning' : 'neutral'} className="whitespace-normal">
                      {asked ? copy.videoFallback : copy.videoFallbackPlain}
                    </Badge>
                  ) : (
                    <span className="text-sm text-fg-muted">{copy.videoReady}</span>
                  )}
                  {(video.durationSeconds ?? 0) > 0 ? (
                    <span className="text-sm text-fg-muted tabular-nums">
                      {copy.videoLength(video.durationSeconds ?? 0)}
                    </span>
                  ) : null}
                </div>
                {tile ? null : (
                  <Button
                    variant="tint"
                    size="sm"
                    autoFocus={swapped}
                    className="pointer-coarse:min-h-touch [&_svg]:size-4"
                    aria-expanded={open}
                    aria-controls={open ? viewId : undefined}
                    aria-label={
                      open ? copy.videoViewCloseFor(video.part) : copy.videoViewFor(video.part)
                    }
                    onClick={() => {
                      toggle(open ? null : video.part);
                    }}
                  >
                    {open ? <X aria-hidden /> : <Play aria-hidden />}
                    {open ? copy.videoViewClose : copy.videoView}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {tile ? (
        <button
          type="button"
          autoFocus={swapped}
          aria-label={copy.videoViewFor(tile.part)}
          onClick={() => {
            toggle(tile.part);
          }}
          className="group/ver grid aspect-video w-full max-w-2xl cursor-pointer place-items-center rounded-lg bg-primary-soft transition-colors duration-(--enarm-t-fast) hover:bg-primary-soft-hover"
        >
          <span className="flex flex-col items-center gap-2.5 font-semibold text-heading">
            <span className="grid size-14 place-items-center rounded-full bg-surface text-primary-ink">
              {/* El triángulo se ve al centro un poco a la derecha */}
              <Play aria-hidden className="ml-0.5 size-6 fill-current" />
            </span>
            {copy.videoView}
          </span>
        </button>
      ) : null}
      {shown !== null ? (
        <div
          id={viewId}
          role="region"
          aria-label={copy.videoViewLabel(shown)}
          className="flex flex-col gap-2"
        >
          <Suspense fallback={<LoadingState label={copy.videoViewLoading} />}>
            <LessonPlayer
              // La llave no lleva la parte. Cambiar de video no desmonta el reproductor ni tira el foco
              key={swaps}
              lessonId={lesson.id}
              part={shown}
              onPartChange={setViewing}
              report={noProgress}
              {...(loadPlayback ? { load: loadPlayback } : {})}
              className="max-w-2xl"
            />
          </Suspense>
          <p className="m-0 text-sm text-fg-muted">{copy.videoViewHint}</p>
        </div>
      ) : null}
      {waiting || (swap.ready === 'yes' && onlyComing) ? (
        <FirstVideoStatus
          id={`${labelId}-camino`}
          lessonId={lesson.id}
          unheard={waiting}
          parts={parts.filter((part) => part !== uploading)}
          swaps={swap.parts}
          arrived={arrived}
          failure={swap.failure}
          run={runSwap}
          next={() => videoSpot(labelId)}
        />
      ) : swap.ready !== 'yes' ? null : (
        <VideoSwapList
          lessonId={lesson.id}
          parts={swap.parts}
          arrived={arrived}
          failure={swap.failure}
          uploading={uploading}
          run={runSwap}
        />
      )}
      {fixable ? <p className="m-0 max-w-[60ch] text-sm text-fg-muted">{copy.videoFix}</p> : null}
      {unavailable ? (
        <p role="status" className="m-0 rounded-lg bg-muted p-3 text-sm">
          {copy.videoUnavailable}
        </p>
      ) : swap.ready === 'no' && !busy && !waiting && !unknown ? (
        <VideoSwapClosed missing={swap.failure === 'unavailable'} run={() => run()} />
      ) : !busy && !canChoose ? null : (
        <>
          {parts.length > 0 && !busy && plain === null && (!onlyComing || unfinished.length > 1) ? (
            <SelectField
              className="max-w-xl"
              label={copy.partLabel}
              value={replaces}
              {...(videos.some((v) => String(v.part) === replaces)
                ? { hint: copy.partReplaceHint }
                : {})}
              options={[
                ...(onlyComing ? [] : [{ value: '', label: copy.partNew(nextPart) }]),
                ...choices.map((part) => ({
                  value: String(part),
                  label: unfinished.includes(part)
                    ? copy.partRetry(part)
                    : !received.includes(part) &&
                        videos.some((v) => v.part === part && v.source === 'youtube')
                      ? copy.partOriginal(part)
                      : copy.partReplace(part),
                })),
              ]}
              onChange={(event) => {
                setChoice(event.target.value);
              }}
            />
          ) : null}
          <div
            className={cn(
              'flex min-w-0 flex-col gap-3',
              file !== null && 'rounded-lg bg-primary-soft p-4',
            )}
          >
            <span id={labelId} className="sr-only">
              {copy.videoFileLabel}
            </span>
            {upload !== null && busy ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <p className="m-0 min-w-0 flex-1 basis-48 font-semibold break-all text-fg">
                    {upload.file.name}
                  </p>
                  {upload.phase === 'sending' ? (
                    <Button
                      ref={cancelButton}
                      variant="light"
                      size="sm"
                      className="pointer-coarse:min-h-touch"
                      onClick={() => {
                        cancelVideoUpload(lesson.id);
                      }}
                    >
                      {copy.videoCancel}
                    </Button>
                  ) : null}
                </div>
                <ProgressBar
                  value={upload.sent}
                  max={upload.total}
                  label={copy.videoProgress(percent)}
                />
                <div className="flex flex-col gap-0.5 text-sm">
                  <p className="m-0 font-semibold tabular-nums text-fg">
                    {upload.phase === 'sending'
                      ? copy.videoSent(percent, sizeLabel(upload.sent), sizeLabel(upload.total))
                      : copy.videoSettling}
                  </p>
                  {/* Siempre está, para que el lector de pantalla lo anuncie al llegar */}
                  <p role="status" className="m-0 flex gap-2 text-warning empty:hidden">
                    {paused === null ? null : (
                      <>
                        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                        {paused}
                      </>
                    )}
                  </p>
                  {paused === null ? (
                    <p className="m-0 text-fg-muted">{copy.videoKeepsGoing}</p>
                  ) : null}
                </div>
              </>
            ) : plain !== null && file === null ? (
              <>
                <div className="flex flex-wrap gap-2">
                  {[
                    {
                      id: `${labelId}-video`,
                      to: String(plain.part),
                      label: copy.videoSwapThis,
                      icon: <RefreshCw aria-hidden />,
                    },
                    {
                      id: `${labelId}-otro`,
                      to: '',
                      label: copy.videoAddOther,
                      icon: <Plus aria-hidden />,
                    },
                  ].map((one) => (
                    <FileChooser
                      key={one.id}
                      id={one.id}
                      labelledBy={labelId}
                      accept={acceptOf(limits)}
                      fileName={null}
                      chooseText={one.label}
                      emptyText=""
                      icon={one.icon}
                      {...(limits ? { describedBy: limitsId } : {})}
                      onChoose={(picked) => {
                        setChoice(one.to);
                        choose(picked ?? null);
                      }}
                    />
                  ))}
                </div>
                {limits ? (
                  <p id={limitsId} className="m-0 max-w-[60ch] text-sm text-fg-muted">
                    {copy.videoLimits(sizeLabel(limits.maxBytes), typesLabel(limits))}
                  </p>
                ) : null}
              </>
            ) : (
              <FileChooser
                id={`${labelId}-video`}
                labelledBy={labelId}
                accept={acceptOf(limits)}
                fileName={file?.name ?? null}
                chooseText={file === null ? copy.videoChoose : copy.videoChange}
                emptyText={copy.videoNone}
                {...(file === null
                  ? {
                      dropText: first
                        ? copy.videoEmpty
                        : onlyComing
                          ? touch
                            ? copy.videoDropAgainTouch
                            : copy.videoDropAgain
                          : touch
                            ? copy.videoDropTouch
                            : copy.videoDrop,
                      zoneHint: (
                        <div className="flex max-w-[52ch] flex-col gap-1 text-sm text-fg-muted">
                          {first ? (
                            <p className="m-0">
                              {touch ? copy.videoDropFirstTouch : copy.videoDropFirst}
                            </p>
                          ) : null}
                          {limits ? (
                            <p className="m-0">
                              {copy.videoLimits(sizeLabel(limits.maxBytes), typesLabel(limits))}
                            </p>
                          ) : null}
                        </div>
                      ),
                      ...(first ? { zoneIcon: <Video aria-hidden /> } : {}),
                    }
                  : {})}
                onChoose={(picked) => {
                  choose(picked ?? null);
                }}
              />
            )}
            {file !== null && !busy ? (
              <>
                {plain ? (
                  <div className="flex flex-col gap-0.5">
                    <p className="m-0 font-semibold">
                      {replaces === '' ? copy.partNew(nextPart) : copy.partReplace(plain.part)}
                    </p>
                    {replaces === '' ? null : (
                      <p className="m-0 max-w-[60ch] text-sm">{copy.partReplaceHint}</p>
                    )}
                  </div>
                ) : null}
                <p className="m-0 flex flex-wrap gap-x-3 text-sm text-fg-muted tabular-nums">
                  <span>{sizeLabel(file.size)}</span>
                  {length?.file === file ? (
                    <span>
                      {length.seconds === null
                        ? copy.videoFileDurationUnknown
                        : copy.videoFileDuration(copy.videoLength(length.seconds))}
                    </span>
                  ) : null}
                </p>
                {resumable !== null && !continues ? (
                  <p role="status" className="m-0 text-sm">
                    {copy.videoSwap.keptOther(resumable.name)}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button disabled={swap.ready !== 'yes'} onClick={start}>
                    {continues ? copy.videoContinue : copy.videoUpload}
                  </Button>
                  {plain ? (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        choose(null);
                        setChoice(null);
                      }}
                    >
                      {text.cancel}
                    </Button>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
        </>
      )}
    </LessonSection>
  );
}
