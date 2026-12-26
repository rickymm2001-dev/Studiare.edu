// Lo de adentro de una clase (D1), en la página de su curso. El video (con la subida de C1, directo del navegador a Bunny), los archivos PDF e
// imagen (por la función lesson-file-upload) y los cuestionarios de la clase. El navegador nunca ve el id del video
// ni la ruta de un archivo, solo su nombre, su tipo y su parte. Con la bandera lessonTranscript suma el apartado
// Transcripción, que se carga aparte (TranscriptSection). El instructor ve cada video con el mismo reproductor del
// alumno (LessonPlayer), que pide la dirección al servidor igual que en la clase
import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { InstructorApi } from '@/data/instructor/api';
import { fileLimitBytes, type LessonDetail } from '@/data/instructor/instructorApi';
import type { ContentStatus } from '@/data/instructor/schemas';
import { forgetUpload, isSameFile, KEEP_UPLOAD, readKeptUpload } from '@/data/video/uploadMemory';
import {
  acceptOf,
  sizeLabel,
  typesLabel,
  videoFileProblem,
  type VideoLimits,
} from '@/data/video/videoLimits';
import type { LessonPlayerProps } from '@/features/video/LessonPlayer';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { FileChooser } from '@/ui/components/file-chooser';
import { SelectField, TextAreaField, TextField } from '@/ui/components/field';
import { ProgressBar } from '@/ui/components/progress-bar';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, Loaded, StatusActions } from './InstructorShared';
import { LessonRemove } from './LessonRemove';
import { LESSON_TITLE_MAX } from './lessonLimits';
import { QuizSection } from './QuizSection';
import {
  minutesToSeconds,
  report,
  secondsToMinutes,
  text,
  useActionNote,
  useInstructorLoad,
} from './instructorState';
import { useLeaveGuard } from '@/features/shared/useLeaveGuard';
import { useScopeBusy, useUnsavedChanges } from './useUnsavedChanges';
import { useVideoSwap } from './useVideoSwap';
import { VideoSwapClosed, VideoSwapList } from './VideoSwapList';
import { readVideoDuration, type ReadVideoDuration } from './videoFileDuration';
import { markVideoUploadUnavailable, useVideoUploadUnavailable } from './videoUploadAvailability';

const copy = text.lesson;

// El reproductor se baja hasta que alguien pide ver un video
const LessonPlayer = lazy(() =>
  import('@/features/video/LessonPlayer').then((module) => ({ default: module.LessonPlayer })),
);

/** La vista del instructor no manda avance. El servidor tampoco lo contaría, aquí ni siquiera sale el aviso */
const noProgress = () => Promise.resolve(false);

/** Lo más que acepta la duración de una clase. sync_lesson_video_seconds tampoco copia una suma de más (36,000 segundos) */
const LESSON_MAX_MINUTES = 600;

/**
 * Lo que se le dice de la duración de la clase a quien sube un video a una parte. null es que el total se pone solo. Al
 * hacer el cambio el servidor pone la suma de los videos si cada uno tiene su duración y no pasan del máximo
 * (sync_lesson_video_seconds, 20270209000002). La de la parte que se sube la mide Bunny, y sin esa medida el cambio se
 * queda en revisión y no se hace. Aquí se estima con lo que el navegador leyó del archivo, si pudo leerlo
 */
function durationNoteAfterUpload(
  videos: readonly LessonDetail['assets'][number][],
  part: number,
  fileSeconds: number | null,
): string | null {
  const others = videos.filter((v) => v.part !== part);
  if (others.some((v) => (v.durationSeconds ?? 0) < 1)) return copy.videoDurationManual;
  const total = others.reduce((sum, v) => sum + (v.durationSeconds ?? 0), fileSeconds ?? 0);
  return total > LESSON_MAX_MINUTES * 60 ? copy.videoDurationOver : null;
}

/** Lo que solo cambia en pruebas. Cómo se pide la reproducción y cómo se lee la duración de un archivo */
interface VideoTools {
  loadPlayback?: LessonPlayerProps['load'] | undefined;
  readDuration?: ReadVideoDuration | undefined;
}

const TranscriptSection = lazy(() =>
  import('./TranscriptSection').then((module) => ({ default: module.TranscriptSection })),
);

/** Se abre dentro de la página del curso. El título, el estado y publicar van en su renglón, aquí va lo de adentro */
export function LessonEditor({
  api,
  lessonId,
  status,
  onChanged,
  onDelete,
  open = true,
  loadPlayback,
  readDuration,
}: {
  api: InstructorApi;
  lessonId: string;
  status: ContentStatus;
  /** Algo cambió y el renglón de afuera debe leerse otra vez */
  onChanged: () => void;
  onDelete: () => Promise<string | null>;
  /** false es que el renglón de la clase está plegado. El editor sigue montado, pero un video abierto se cierra */
  open?: boolean;
} & VideoTools) {
  const lesson = useInstructorLoad(() => api.getLesson(lessonId), `lesson-${lessonId}`);
  const changed = () => {
    lesson.reload();
    onChanged();
  };
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-muted p-3">
      <Loaded state={lesson.state} reload={lesson.reload} label={copy.loadingLabel}>
        {(value) => (
          <LessonBody
            api={api}
            lesson={value}
            status={status}
            reload={changed}
            onDelete={onDelete}
            open={open}
            loadPlayback={loadPlayback}
            readDuration={readDuration}
          />
        )}
      </Loaded>
    </div>
  );
}

function LessonBody({
  api,
  lesson,
  status,
  reload,
  onDelete,
  open,
  loadPlayback,
  readDuration,
}: {
  api: InstructorApi;
  lesson: LessonDetail;
  status: ContentStatus;
  reload: () => void;
  onDelete: () => Promise<string | null>;
  open: boolean;
} & VideoTools) {
  // Hay un video de esta clase subiendo. El dato vive aquí y no en VideoPanel para que eliminar la clase lo sepa.
  // Eliminarla desmonta el editor, corta la subida y deja en el servidor un video a medias
  const [videoBusy, setVideoBusy] = useState(false);
  return (
    <>
      {lesson.isFreeSample ? <p className="text-sm text-fg-muted">{copy.sample}</p> : null}
      <VideoPanel
        api={api}
        lesson={lesson}
        reload={reload}
        open={open}
        busy={videoBusy}
        setBusy={setVideoBusy}
        loadPlayback={loadPlayback}
        readDuration={readDuration}
      />
      <FilesPanel api={api} lesson={lesson} reload={reload} />
      {isFeatureEnabled('lessonTranscript') ? (
        <Suspense fallback={<LoadingState label={copy.loadingLabel} />}>
          <TranscriptSection
            lessonId={lesson.id}
            parts={lesson.assets
              .filter((asset) => asset.kind === 'video')
              .map((asset) => asset.part)}
          />
        </Suspense>
      ) : null}
      <Section title={copy.quizzesTitle}>
        <QuizSection api={api} scope="lesson" scopeId={lesson.id} onChanged={reload} />
      </Section>
      <Disclosure title={copy.dataTitle} summary={copy.dataHint}>
        <LessonData api={api} lesson={lesson} reload={reload} />
        {status === 'published' || status === 'hidden' ? (
          <LessonRemove
            api={api}
            lessonId={lesson.id}
            title={lesson.title}
            status={status}
            disabled={videoBusy}
            onDelete={onDelete}
            onHidden={reload}
          />
        ) : (
          <StatusActions
            only="delete"
            noun={copy.noun}
            what={lesson.title}
            status={status}
            busy={videoBusy}
            onDelete={onDelete}
          />
        )}
        {videoBusy ? <p className="text-sm text-fg-muted">{copy.removeUploading}</p> : null}
      </Disclosure>
    </>
  );
}

/** Un apartado de la clase, con su título */
function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4"
    >
      <div>
        <h4 id={id} className="text-lg font-bold text-heading">
          {title}
        </h4>
        {hint ? <p className="text-sm text-fg-muted">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function LessonData({
  api,
  lesson,
  reload,
}: {
  api: InstructorApi;
  lesson: LessonDetail;
  reload: () => void;
}) {
  const { note, setNote } = useActionNote();
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState(lesson.title);
  const [description, setDescription] = useState(lesson.description);
  const [minutes, setMinutes] = useState(secondsToMinutes(lesson.durationSeconds));
  const [minutesError, setMinutesError] = useState<string | null>(null);
  // La duración también cambia cuando el servidor pone un video nuevo. Cuando cambia afuera, el campo muestra la nueva y no la que
  // había al abrir, para que guardar el nombre no la regrese a la anterior
  const [shownDuration, setShownDuration] = useState(lesson.durationSeconds);
  if (shownDuration !== lesson.durationSeconds) {
    setShownDuration(lesson.durationSeconds);
    setMinutes(secondsToMinutes(lesson.durationSeconds));
    setMinutesError(null);
  }
  // Salir con el nombre, la descripción o la duración a medio cambiar pide confirmación
  useUnsavedChanges(
    title.trim() !== lesson.title ||
      description.trim() !== lesson.description ||
      minutes.trim() !== secondsToMinutes(lesson.durationSeconds),
  );

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    // Si los minutos no se tocaron, se conservan los segundos exactos que ya había (los que midió el servidor).
    // Así guardar el nombre no redondea la duración ni rechaza la de un video de menos de un minuto
    const untouched = minutes.trim() === secondsToMinutes(lesson.durationSeconds);
    const typed = minutesToSeconds(minutes, LESSON_MAX_MINUTES);
    if (!untouched && typed === null) {
      setMinutesError(text.hints.invalid_duration ?? '');
      return;
    }
    setMinutesError(null);
    setBusy(true);
    const result = await api.updateLesson(
      lesson.id,
      title.trim(),
      description.trim(),
      untouched ? lesson.durationSeconds : typed === 'empty' ? null : typed,
    );
    setBusy(false);
    if (report(setNote, result, text.saved)) reload();
  };

  return (
    <>
      <ActionNote note={note} />
      <form className="flex flex-col gap-3" onSubmit={(event) => void save(event)}>
        <TextField
          label={copy.titleLabel}
          value={title}
          maxLength={LESSON_TITLE_MAX}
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
        <TextField
          label={copy.minutesLabel}
          hint={copy.minutesHint}
          inputMode="numeric"
          value={minutes}
          error={minutesError ?? undefined}
          onChange={(event) => {
            setMinutes(event.target.value);
          }}
        />
        <div>
          <Button type="submit" disabled={busy || title.trim() === ''}>
            {busy ? text.saving : text.save}
          </Button>
        </div>
      </form>
    </>
  );
}

function VideoPanel({
  api,
  lesson,
  reload,
  open: editorOpen,
  busy,
  setBusy,
  loadPlayback,
  readDuration = readVideoDuration,
}: {
  api: InstructorApi;
  lesson: LessonDetail;
  reload: () => void;
  open: boolean;
  /** Hay una subida en curso, desde que empieza hasta que el servidor dice en qué va. Lo lleva quien monta el panel */
  busy: boolean;
  setBusy: (busy: boolean) => void;
} & VideoTools) {
  const labelId = useId();
  const viewId = useId();
  const videos = lesson.assets.filter((a) => a.kind === 'video');
  // Cuántas veces cambió el video que se ve, para que el reproductor vuelva a pedirlo
  const [uploads, setUploads] = useState(0);
  // Los videos nuevos que van en camino. La clase sigue mostrando los de antes hasta que el servidor hace el cambio
  const swap = useVideoSwap({
    api,
    lessonId: lesson.id,
    active: editorOpen,
    onBunny: videos.filter((v) => v.source === 'bunny').map((v) => v.part),
    onSwapped: () => {
      setUploads((count) => count + 1);
      reload();
    },
  });
  // Lo que se subió desde que se abrió la clase, por si el servidor no contesta en qué va
  const [uploadedParts, setUploadedParts] = useState<readonly number[]>([]);
  // Un video en camino ya ocupa su número, aunque la clase todavía no lo muestre
  const waitingParts = swap.parts.filter((p) => p.state !== 'live').map((p) => p.part);
  const parts = [
    ...new Set([...videos.map((v) => v.part), ...waitingParts, ...uploadedParts]),
  ].sort((a, b) => a - b);
  const nextPart = Math.max(0, ...parts) + 1;
  // Su archivo no terminó de llegar o Bunny no pudo con él. Es lo primero que se sugiere volver a subir
  const unfinished = swap.parts
    .filter(
      (p) => p.state === 'failed' || (p.state === 'waiting' && !uploadedParts.includes(p.part)),
    )
    .map((p) => p.part);
  // Su original ya llegó completo, aunque la clase todavía se vea en YouTube. No se pide otra vez
  const received = swap.parts
    .filter((p) => p.state === 'processing' || p.state === 'review' || p.state === 'reverted')
    .map((p) => p.part);
  // El video que se está subiendo ahora
  const [uploading, setUploading] = useState<number | null>(null);
  // El servidor ya contestó en esta página que la subida de video no está lista. Desde entonces no se invita a subir,
  // tampoco el original de lo que sigue en YouTube
  const unavailable = useVideoUploadUnavailable();
  // Tampoco se invita mientras el servidor no demuestre que puede cambiar un video sin cortar la clase
  const closed = unavailable || swap.ready === 'no';
  // Lo que eligió el instructor. Vacío es un video más, un número es el video que se cambia por este, y null es que
  // no ha elegido y vale lo sugerido
  const [choice, setChoice] = useState<string | null>(null);
  // Se sugiere primero volver a subir lo que no llegó completo y después el original de lo que sigue en YouTube y no tiene
  // ya uno en camino
  const taken = [...waitingParts, ...uploadedParts];
  const pending =
    unfinished[0] ?? videos.find((v) => v.source === 'youtube' && !taken.includes(v.part))?.part;
  const suggested = pending === undefined ? '' : String(pending);
  const replaces =
    choice !== null && (choice === '' || parts.some((part) => String(part) === choice))
      ? choice
      : suggested;
  const [file, setFile] = useState<File | null>(null);
  // La duración del archivo elegido, leída en este navegador. null es que no se pudo leer
  const [length, setLength] = useState<{ file: File; seconds: number | null } | null>(null);
  const reading = useRef<File | null>(null);
  // El video que se está viendo
  const [viewing, setViewing] = useState<number | null>(null);
  // Al plegar la clase el editor no se desmonta. El video abierto se cierra, para que no siga sonando escondido
  if (!editorOpen && viewing !== null) setViewing(null);
  const [sent, setSent] = useState<{ sent: number; total: number } | null>(null);
  const { note, setNote } = useActionNote();
  // Cerrar o recargar la página a media subida perdería el video. El navegador pregunta antes
  useLeaveGuard(busy);
  // Y la clase no se pasa a otra unidad mientras sube, porque eso volvería a montar este editor
  useScopeBusy(busy);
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
  // La subida en curso, para poder cancelarla. Salir de la pantalla la corta sin cancelarla, para poder seguirla después
  const uploadAbort = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      uploadAbort.current?.abort(KEEP_UPLOAD);
    },
    [],
  );

  const choose = (chosen: File | null) => {
    const problem = chosen ? problemOf(chosen) : null;
    if (problem !== null) {
      setNote({ kind: 'error', text: problem });
      reading.current = null;
      setFile(null);
      setLength(null);
      return;
    }
    setNote(null);
    setFile(chosen);
    setLength(null);
    if (!chosen) {
      reading.current = null;
      return;
    }
    reading.current = chosen;
    const seconds = readDuration(chosen).catch(() => null);
    void seconds.then((value) => {
      // Si ya se eligió otro archivo, esta lectura no es la suya
      if (reading.current === chosen) setLength({ file: chosen, seconds: value });
    });
  };

  const upload = async () => {
    if (!file || swap.ready !== 'yes') return;
    // Por si el tope se leyó después de elegir el archivo
    const problem = problemOf(file);
    if (problem !== null) {
      setNote({ kind: 'error', text: problem });
      return;
    }
    const partNumber = replaces === '' ? nextPart : Number(replaces);
    // Si a otro video ya cargado le falta su duración, o la suma pasa del máximo, el total lo revisa el instructor. Uno
    // que todavía va en camino trae la suya al entrar y el servidor vuelve a sumar
    const durationNote = durationNoteAfterUpload(
      videos,
      partNumber,
      length?.file === file ? length.seconds : null,
    );
    setBusy(true);
    setUploading(partNumber);
    setNote(null);
    setSent({ sent: 0, total: file.size });
    const controller = new AbortController();
    uploadAbort.current = controller;
    const result = await api.uploadLessonVideo({
      signal: controller.signal,
      lessonId: lesson.id,
      part: partNumber,
      // Sin título. Con el nombre de la clase todas las partes se llamaban igual en el reproductor. Vacío, el alumno
      // ve «Parte N», y al cambiar un video el servidor conserva el título que esa parte ya tuviera
      title: '',
      file,
      onProgress: (done, total) => {
        setSent({ sent: done, total });
      },
    });
    uploadAbort.current = null;
    setSent(null);
    setUploading(null);
    if (result.ok) {
      setUploadedParts((before) => [...before, partNumber]);
      await swap.run();
      setBusy(false);
      setNote({
        kind: 'ok',
        text: durationNote === null ? copy.videoDone : `${copy.videoDone} ${durationNote}`,
      });
      reading.current = null;
      setFile(null);
      setLength(null);
      setChoice(null);
      reload();
      return;
    }
    // Se salió de la pantalla. La subida queda abierta en el servidor para seguirla con el mismo archivo
    if (controller.signal.reason === KEEP_UPLOAD) {
      setBusy(false);
      return;
    }
    // Si se canceló, la falla puede llegar por otro lado. Para el instructor fue una cancelación
    const cancelled = controller.signal.aborted || result.reason === 'aborted';
    if (!result.incomplete) {
      setBusy(false);
      if (!cancelled && result.reason === 'not_configured') {
        // No es algo que el instructor pueda arreglar reintentando. El aviso fijo toma el lugar del botón
        markVideoUploadUnavailable();
        return;
      }
      setNote({ kind: 'error', text: copy.videoFailed[cancelled ? 'aborted' : result.reason] });
      return;
    }
    // El archivo no llegó completo. La clase sigue con el video que tenía. Al cancelar también se deja la subida en el
    // servidor. Si se cortó sola se queda anotada, y lo que sigue es volver a subirla. El archivo sigue elegido
    await swap.run(
      cancelled ? { action: 'cancel', part: partNumber, videoId: result.videoId } : undefined,
    );
    setBusy(false);
    setNote({
      kind: 'error',
      text:
        !cancelled && result.reason === 'cannot_resume'
          ? copy.videoFailed.cannot_resume
          : copy.videoIncompleteAfter[cancelled ? 'aborted' : 'failed'](partNumber),
    });
  };

  // La subida cortada de la parte elegida, si este navegador la recuerda y sigue abierta en el servidor
  const cut = swap.parts.find((p) => p.state === 'waiting' && String(p.part) === replaces);
  const kept = cut && uploading === null ? readKeptUpload(lesson.id, cut.part) : null;
  const resumable = kept !== null && kept.job === cut?.job ? kept : null;
  const continues = resumable !== null && file !== null && isSameFile(resumable, file);

  const percent = sent && sent.total > 0 ? Math.round((sent.sent / sent.total) * 100) : 0;
  const shown = viewing !== null && videos.some((v) => v.part === viewing) ? viewing : null;

  return (
    <Section title={copy.videoTitle}>
      <ActionNote note={note} />
      {videos.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.videoEmpty}</p>
      ) : (
        <ul aria-label={copy.videoListLabel} className="flex flex-col gap-2">
          {videos.map((video) => {
            const open = shown === video.part;
            const asked = !closed && !received.includes(video.part);
            return (
              <li key={video.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">{copy.videoPart(video.part)}</span>
                {video.source === 'youtube' ? (
                  <Badge variant={asked ? 'warning' : 'neutral'} className="whitespace-normal">
                    {asked ? copy.videoFallback : copy.videoFallbackPlain}
                  </Badge>
                ) : (
                  <span>{copy.videoReady}</span>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  aria-expanded={open}
                  aria-controls={open ? viewId : undefined}
                  aria-label={
                    open ? copy.videoViewCloseFor(video.part) : copy.videoViewFor(video.part)
                  }
                  onClick={() => {
                    setViewing(open ? null : video.part);
                  }}
                >
                  {open ? copy.videoViewClose : copy.videoView}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {swap.ready === 'yes' ? (
        <VideoSwapList
          lessonId={lesson.id}
          parts={swap.parts}
          failure={swap.failure}
          uploading={uploading}
          run={(action) => {
            if (action?.action === 'cancel') forgetUpload(lesson.id, action.part);
            return swap.run(action);
          }}
        />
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
              key={uploads}
              lessonId={lesson.id}
              part={shown}
              onPartChange={setViewing}
              report={noProgress}
              {...(loadPlayback ? { load: loadPlayback } : {})}
              className="max-w-2xl"
            />
          </Suspense>
          <p className="text-sm text-fg-muted">{copy.videoViewHint}</p>
        </div>
      ) : null}
      {unavailable ? (
        <p role="status" className="rounded-lg bg-muted p-3 text-sm">
          {copy.videoUnavailable}
        </p>
      ) : swap.ready === 'no' ? (
        <VideoSwapClosed missing={swap.failure === 'unavailable'} run={() => swap.run()} />
      ) : (
        <>
          {parts.length > 0 ? (
            <SelectField
              className="max-w-xl"
              label={copy.partLabel}
              value={replaces}
              disabled={busy}
              {...(videos.some((v) => String(v.part) === replaces)
                ? { hint: copy.partReplaceHint }
                : {})}
              options={[
                { value: '', label: copy.partNew(nextPart) },
                ...parts.map((part) => ({
                  value: String(part),
                  label:
                    unfinished.includes(part) && uploading !== part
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
          <div className="flex flex-col gap-1">
            <span id={labelId} className="font-semibold">
              {copy.videoFileLabel}
            </span>
            <FileChooser
              id={`${labelId}-video`}
              labelledBy={labelId}
              accept={acceptOf(limits)}
              disabled={busy}
              fileName={file?.name ?? null}
              chooseText={copy.videoChoose}
              emptyText={copy.videoNone}
              onChoose={(chosen) => {
                choose(chosen ?? null);
              }}
            />
            {limits ? (
              <p className="text-sm text-fg-muted">
                {copy.videoLimits(sizeLabel(limits.maxBytes), typesLabel(limits))}
              </p>
            ) : null}
            {resumable !== null && file !== null && !continues ? (
              <p role="status" className="text-sm">
                {copy.videoSwap.keptOther(resumable.name)}
              </p>
            ) : null}
            {file && length?.file === file ? (
              <p className="text-sm text-fg-muted">
                {length.seconds === null
                  ? copy.videoFileDurationUnknown
                  : copy.videoFileDuration(copy.videoLength(length.seconds))}
              </p>
            ) : null}
          </div>
          {sent ? (
            <ProgressBar value={sent.sent} max={sent.total} label={copy.videoProgress(percent)} />
          ) : null}
          <div>
            <Button disabled={busy || !file || swap.ready !== 'yes'} onClick={() => void upload()}>
              {uploading !== null
                ? copy.videoUploading
                : continues
                  ? copy.videoContinue
                  : copy.videoUpload}
            </Button>
            {uploading !== null ? (
              <Button
                variant="ghost"
                className="ml-2"
                onClick={() => {
                  uploadAbort.current?.abort();
                }}
              >
                {copy.videoCancel}
              </Button>
            ) : null}
          </div>
        </>
      )}
    </Section>
  );
}

/** El nombre de un archivo sin su extensión, para proponerlo como el nombre que ve el alumno */
function baseName(fileName: string): string {
  const base = fileName.replace(/\.[^./\\]+$/, '').trim();
  return base === '' ? fileName : base;
}

function FilesPanel({
  api,
  lesson,
  reload,
}: {
  api: InstructorApi;
  lesson: LessonDetail;
  reload: () => void;
}) {
  const labelId = useId();
  const files = lesson.assets.filter((a) => a.kind !== 'video');
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const { note, setNote } = useActionNote();
  useScopeBusy(busy);

  // El tope depende de lo que es. Una imagen de más de su tope se rechaza aquí, sin subirla completa para que el
  // servidor la rechace. El servidor decide el tipo por el contenido y vuelve a revisar el tamaño
  const tooBig = (candidate: File) => candidate.size > fileLimitBytes(candidate.type);

  const upload = async () => {
    if (!file) return;
    if (tooBig(file)) {
      setNote({ kind: 'error', text: copy.fileFailed.too_large });
      return;
    }
    setBusy(true);
    setNote(null);
    const result = await api.uploadLessonFile(lesson.id, file, name.trim() || baseName(file.name));
    setBusy(false);
    if (result.ok) {
      setNote({ kind: 'ok', text: copy.fileUploaded });
      setFile(null);
      setName('');
      reload();
    } else {
      setNote({ kind: 'error', text: copy.fileFailed[result.reason] });
    }
  };

  const target = files.find((f) => f.id === removing);

  return (
    <Section title={copy.filesTitle} hint={copy.filesHint}>
      <ActionNote note={note} />
      {files.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.filesEmpty}</p>
      ) : (
        <ul aria-label={copy.filesListLabel} className="flex flex-col gap-2">
          {files.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3"
            >
              <span>
                <span className="font-semibold">{item.title || copy.noName}</span>
                {' · '}
                <span className="text-sm text-fg-muted">
                  {copy.fileKinds[item.kind] ?? item.kind}
                </span>
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                aria-label={copy.fileRemoveFor(item.title || copy.noName)}
                onClick={() => {
                  setRemoveError(null);
                  setRemoving(item.id);
                }}
              >
                {copy.fileRemove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {target ? (
        <ConfirmPanel
          title={copy.fileRemoveTitle}
          body={copy.fileRemoveBody(target.title || copy.noName)}
          confirmLabel={copy.fileRemoveConfirm}
          busy={busy}
          error={removeError}
          onCancel={() => {
            setRemoving(null);
          }}
          onConfirm={() => {
            setBusy(true);
            void api.removeLessonFile(target.id).then((result) => {
              setBusy(false);
              if (result.ok) {
                setRemoving(null);
                setNote({ kind: 'ok', text: copy.fileRemoved });
                reload();
              } else {
                setRemoveError(
                  result.reason === 'rejected'
                    ? (text.hints.last_asset ?? '')
                    : copy.fileFailed[result.reason],
                );
              }
            });
          }}
        />
      ) : null}
      <TextField
        label={copy.fileNameLabel}
        value={name}
        maxLength={120}
        onChange={(event) => {
          setName(event.target.value);
        }}
      />
      <div className="flex flex-col gap-1">
        <span id={labelId} className="font-semibold">
          {copy.fileChooseLabel}
        </span>
        <FileChooser
          id={`${labelId}-archivo`}
          labelledBy={labelId}
          accept="application/pdf,image/png,image/jpeg,image/webp"
          disabled={busy}
          fileName={file?.name ?? null}
          chooseText={copy.fileChoose}
          emptyText={copy.fileNone}
          onChoose={(chosen) => {
            setFile(chosen ?? null);
          }}
        />
      </div>
      <div>
        <Button disabled={busy || !file} onClick={() => void upload()}>
          {busy ? copy.fileUploading : copy.fileUpload}
        </Button>
      </div>
    </Section>
  );
}
