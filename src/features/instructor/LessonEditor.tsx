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
import { readIncompleteUploads, saveIncompleteUploads } from './incompleteUploads';
import { readVideoDuration, type ReadVideoDuration } from './videoFileDuration';
import { markVideoUploadUnavailable, useVideoUploadUnavailable } from './videoUploadAvailability';

const copy = text.lesson;

// El reproductor se baja hasta que alguien pide ver un video
const LessonPlayer = lazy(() =>
  import('@/features/video/LessonPlayer').then((module) => ({ default: module.LessonPlayer })),
);

/** La vista del instructor no manda avance. El servidor tampoco lo contaría, aquí ni siquiera sale el aviso */
const noProgress = () => Promise.resolve(false);

/** Lo más que acepta el campo de duración de la clase, 600 minutos */
const MAX_LESSON_SECONDS = 600 * 60;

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
  // La duración también la guarda la subida del video. Cuando cambia afuera, el campo muestra la nueva y no la que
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
    // Si los minutos no se tocaron, se conservan los segundos exactos que ya había (los que se leyeron del archivo).
    // Así guardar el nombre no redondea la duración ni rechaza la de un video de menos de un minuto
    const untouched = minutes.trim() === secondsToMinutes(lesson.durationSeconds);
    const typed = minutesToSeconds(minutes, 600);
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
  /** Hay una subida en curso, desde que empieza hasta que se guarda su duración. Lo lleva quien monta el panel */
  busy: boolean;
  setBusy: (busy: boolean) => void;
} & VideoTools) {
  const labelId = useId();
  const viewId = useId();
  const videos = lesson.assets.filter((a) => a.kind === 'video');
  const nextPart = Math.max(0, ...videos.map((v) => v.part)) + 1;
  // Los videos cuya subida falló o se canceló en esta pestaña. El servidor ya los apuntó al video nuevo, que no
  // terminó de subir, así que la lista no los puede dar por cargados. Se recuerda hasta cerrar la pestaña
  const [incomplete, setIncomplete] = useState(() => readIncompleteUploads(lesson.id));
  // La lista vigente, también para lo que termina después de salir de la clase. El almacenamiento solo la guarda,
  // así que si el navegador lo tiene bloqueado la pantalla sigue llevando bien la cuenta
  const incompleteRef = useRef(incomplete);
  const markIncomplete = (part: number, on: boolean) => {
    const others = incompleteRef.current.filter((item) => item !== part);
    const next = on ? [...others, part] : others;
    incompleteRef.current = next;
    setIncomplete(next);
    saveIncompleteUploads(lesson.id, next);
  };
  // La clase como está ahora. La subida tarda, y mientras tanto el instructor puede guardar otro nombre
  const lessonRef = useRef(lesson);
  useEffect(() => {
    lessonRef.current = lesson;
  });
  // El video que se está subiendo ahora. Desde que empieza, el servidor ya apunta a él y todavía no se puede ver
  const [uploading, setUploading] = useState<number | null>(null);
  // El servidor ya contestó en esta página que la subida de video no está lista. Desde entonces no se invita a subir,
  // tampoco el original de lo que sigue en YouTube
  const unavailable = useVideoUploadUnavailable();
  // Lo que eligió el instructor. Vacío es un video más, un número es el video que se cambia por este, y null es que
  // no ha elegido y vale lo sugerido
  const [choice, setChoice] = useState<string | null>(null);
  // Se sugiere primero volver a subir lo que quedó incompleto y después subir el original de lo que sigue en YouTube
  const pending =
    videos.find((v) => incomplete.includes(v.part)) ?? videos.find((v) => v.source === 'youtube');
  const suggested = pending ? String(pending.part) : '';
  const replaces =
    choice !== null && (choice === '' || videos.some((v) => String(v.part) === choice))
      ? choice
      : suggested;
  const [file, setFile] = useState<File | null>(null);
  // La duración del archivo elegido, leída en este navegador. null es que no se pudo leer
  const [length, setLength] = useState<{ file: File; seconds: number | null } | null>(null);
  const reading = useRef<{ file: File; seconds: Promise<number | null> } | null>(null);
  // El video que se está viendo, y cuántas subidas van, para que el reproductor vuelva a pedirlo después de cada una
  const [viewing, setViewing] = useState<number | null>(null);
  const [uploads, setUploads] = useState(0);
  // Al plegar la clase el editor no se desmonta. El video abierto se cierra, para que no siga sonando escondido
  if (!editorOpen && viewing !== null) setViewing(null);
  const [sent, setSent] = useState<{ sent: number; total: number } | null>(null);
  const { note, setNote } = useActionNote();
  // Cerrar o recargar la página a media subida perdería el video. El navegador pregunta antes
  useLeaveGuard(busy);
  // Y la clase no se pasa a otra unidad mientras sube, porque eso volvería a montar este editor
  useScopeBusy(busy);
  // La subida en curso, para poder cancelarla. Salir de la pantalla también la cancela
  const uploadAbort = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      uploadAbort.current?.abort();
    },
    [],
  );

  const choose = (chosen: File | null) => {
    setFile(chosen);
    setLength(null);
    if (!chosen) {
      reading.current = null;
      return;
    }
    const seconds = readDuration(chosen).catch(() => null);
    reading.current = { file: chosen, seconds };
    void seconds.then((value) => {
      // Si ya se eligió otro archivo, esta lectura no es la suya
      if (reading.current?.file === chosen) setLength({ file: chosen, seconds: value });
    });
  };

  const upload = async () => {
    if (!file) return;
    const partNumber = replaces === '' ? nextPart : Number(replaces);
    const measured =
      reading.current?.file === file ? reading.current.seconds : Promise.resolve(null);
    // Con este video, si la clase queda con uno solo. Solo entonces su duración es la de la clase
    const onlyVideo = new Set([...videos.map((v) => v.part), partNumber]).size === 1;
    setBusy(true);
    setUploading(partNumber);
    setNote(null);
    setSent({ sent: 0, total: file.size });
    // Desde que la subida se firma, el servidor apunta esta parte al video nuevo, que todavía no existe completo. Se
    // anota antes de empezar y no al final, porque si la página se recarga o se cierra a media subida ya no hay
    // quien lo anote. Se quita cuando sube completo o cuando el servidor no llegó a cambiar la clase
    const wasIncomplete = incompleteRef.current.includes(partNumber);
    markIncomplete(partNumber, true);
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
      markIncomplete(partNumber, false);
      const lines: string[] = [copy.videoDone];
      const seconds = await measured;
      if (!onlyVideo) {
        lines.push(copy.videoDurationManual);
      } else if (seconds === null) {
        lines.push(copy.videoDurationUnread);
      } else if (seconds > MAX_LESSON_SECONDS) {
        lines.push(copy.videoDurationTooLong(copy.videoLength(seconds)));
      } else {
        // Se guarda con el nombre y la descripción de ahora, no con los de cuando empezó la subida. Se vuelve a leer
        // la clase, y si esa lectura falla vale lo último que mostró la pantalla
        const fresh = await api.getLesson(lesson.id);
        const current = fresh.ok ? fresh.value : lessonRef.current;
        if (seconds !== current.durationSeconds) {
          const saved = await api.updateLesson(
            current.id,
            current.title,
            current.description,
            seconds,
          );
          lines.push(
            saved.ok
              ? copy.videoDurationSaved(copy.videoLength(seconds))
              : copy.videoDurationFailed,
          );
        }
      }
      setBusy(false);
      setNote({ kind: 'ok', text: lines.join(' ') });
      setUploads((count) => count + 1);
      reading.current = null;
      setFile(null);
      setLength(null);
      setChoice(null);
      reload();
      return;
    }
    setBusy(false);
    // Si se canceló, la falla puede llegar por otro lado. Para el instructor fue una cancelación
    const cancelled = controller.signal.aborted || result.reason === 'aborted';
    if (!result.incomplete) {
      // El servidor no cambió la clase. La parte queda como estaba antes de este intento
      markIncomplete(partNumber, wasIncomplete);
      if (!cancelled && result.reason === 'not_configured') {
        // No es algo que el instructor pueda arreglar reintentando. El aviso fijo toma el lugar del botón
        markVideoUploadUnavailable();
        return;
      }
      setNote({ kind: 'error', text: copy.videoFailed[cancelled ? 'aborted' : result.reason] });
      return;
    }
    // El servidor ya apuntó esta parte al video nuevo y el archivo no terminó de subir. Se dice tal cual, la lista
    // deja de darlo por cargado y lo siguiente que se sugiere es volver a subirlo
    setUploads((count) => count + 1);
    setChoice(null);
    setNote({
      kind: 'error',
      text: copy.videoIncompleteAfter[cancelled ? 'aborted' : 'failed'](partNumber),
    });
    reload();
  };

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
            return (
              <li key={video.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">{copy.videoPart(video.part)}</span>
                {uploading === video.part ? (
                  <Badge variant="info" className="whitespace-normal">
                    {copy.videoUploadingNow}
                  </Badge>
                ) : incomplete.includes(video.part) ? (
                  <Badge variant="danger" className="whitespace-normal">
                    {copy.videoIncomplete}
                  </Badge>
                ) : video.source === 'youtube' ? (
                  <Badge
                    variant={unavailable ? 'neutral' : 'warning'}
                    className="whitespace-normal"
                  >
                    {unavailable ? copy.videoFallbackPlain : copy.videoFallback}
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
      ) : (
        <>
          {videos.length > 0 ? (
            <SelectField
              className="max-w-xl"
              label={copy.partLabel}
              value={replaces}
              disabled={busy}
              // Lo que quedó incompleto ya no lo ve nadie. El aviso es para lo que hoy sí se ve
              {...(replaces !== '' && !incomplete.includes(Number(replaces))
                ? { hint: copy.partReplaceHint }
                : {})}
              options={[
                { value: '', label: copy.partNew(nextPart) },
                ...videos.map((video) => ({
                  value: String(video.part),
                  // El que está subiendo ahora ya va anotado como incompleto, pero todavía no falló
                  label:
                    incomplete.includes(video.part) && uploading !== video.part
                      ? copy.partRetry(video.part)
                      : video.source === 'youtube'
                        ? copy.partOriginal(video.part)
                        : copy.partReplace(video.part),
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
              accept="video/*"
              disabled={busy}
              fileName={file?.name ?? null}
              chooseText={copy.videoChoose}
              emptyText={copy.videoNone}
              onChoose={(chosen) => {
                choose(chosen ?? null);
              }}
            />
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
            <Button disabled={busy || !file} onClick={() => void upload()}>
              {uploading !== null
                ? copy.videoUploading
                : busy
                  ? copy.videoFinishing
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
