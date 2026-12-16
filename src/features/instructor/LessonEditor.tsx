// Lo de adentro de una clase (D1), en la página de su curso. El video (con la subida de C1, directo del navegador a Bunny), los archivos PDF e
// imagen (por la función lesson-file-upload) y los cuestionarios de la clase. El navegador nunca ve el id del video
// ni la ruta de un archivo, solo su nombre, su tipo y su parte. Con la bandera lessonTranscript suma el apartado
// Transcripción, que se carga aparte (TranscriptSection)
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
import { FILE_LIMITS, type LessonDetail } from '@/data/instructor/instructorApi';
import type { ContentStatus } from '@/data/instructor/schemas';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { FileChooser } from '@/ui/components/file-chooser';
import { SelectField, TextAreaField, TextField } from '@/ui/components/field';
import { ProgressBar } from '@/ui/components/progress-bar';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, Loaded, StatusActions } from './InstructorShared';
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

const copy = text.lesson;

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
}: {
  api: InstructorApi;
  lessonId: string;
  status: ContentStatus;
  /** Algo cambió y el renglón de afuera debe leerse otra vez */
  onChanged: () => void;
  onDelete: () => Promise<string | null>;
}) {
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
}: {
  api: InstructorApi;
  lesson: LessonDetail;
  status: ContentStatus;
  reload: () => void;
  onDelete: () => Promise<string | null>;
}) {
  return (
    <>
      {lesson.isFreeSample ? <p className="text-sm text-fg-muted">{copy.sample}</p> : null}
      <VideoPanel api={api} lesson={lesson} reload={reload} />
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
        <StatusActions
          only="delete"
          noun={copy.noun}
          what={lesson.title}
          status={status}
          busy={false}
          onDelete={onDelete}
        />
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

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    const seconds = minutesToSeconds(minutes, 600);
    if (seconds === null) {
      setMinutesError(text.hints.invalid_duration ?? '');
      return;
    }
    setMinutesError(null);
    setBusy(true);
    const result = await api.updateLesson(
      lesson.id,
      title.trim(),
      description.trim(),
      seconds === 'empty' ? null : seconds,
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
}: {
  api: InstructorApi;
  lesson: LessonDetail;
  reload: () => void;
}) {
  const labelId = useId();
  const videos = lesson.assets.filter((a) => a.kind === 'video');
  const nextPart = Math.max(0, ...videos.map((v) => v.part)) + 1;
  // Vacío es un video más. Un número es el video que se cambia por este
  const [replaces, setReplaces] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [sent, setSent] = useState<{ sent: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const { note, setNote } = useActionNote();
  // Cerrar o recargar la página a media subida perdería el video. El navegador pregunta antes
  useLeaveGuard(busy);
  // La subida en curso, para poder cancelarla. Salir de la pantalla también la cancela
  const uploadAbort = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      uploadAbort.current?.abort();
    },
    [],
  );

  const upload = async () => {
    const partNumber = replaces === '' ? nextPart : Number(replaces);
    if (!file) return;
    setBusy(true);
    setNote(null);
    setSent({ sent: 0, total: file.size });
    const controller = new AbortController();
    uploadAbort.current = controller;
    const result = await api.uploadLessonVideo({
      signal: controller.signal,
      lessonId: lesson.id,
      part: partNumber,
      title: lesson.title,
      file,
      onProgress: (done, total) => {
        setSent({ sent: done, total });
      },
    });
    uploadAbort.current = null;
    setBusy(false);
    setSent(null);
    if (result.ok) {
      setNote({ kind: 'ok', text: copy.videoDone });
      setFile(null);
      setReplaces('');
      reload();
    } else {
      // Si se canceló, la falla puede llegar por otro lado. Para el instructor fue una cancelación
      setNote({
        kind: 'error',
        text: copy.videoFailed[controller.signal.aborted ? 'aborted' : result.reason],
      });
    }
  };

  const percent = sent && sent.total > 0 ? Math.round((sent.sent / sent.total) * 100) : 0;

  return (
    <Section title={copy.videoTitle}>
      <ActionNote note={note} />
      {videos.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.videoEmpty}</p>
      ) : (
        <ul aria-label={copy.videoListLabel} className="flex flex-col gap-1">
          {videos.map((video) => (
            <li key={video.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold">{copy.videoPart(video.part)}</span>
              <span>{video.source === 'youtube' ? copy.videoFallback : copy.videoReady}</span>
            </li>
          ))}
        </ul>
      )}
      {videos.length > 0 ? (
        <SelectField
          className="max-w-sm"
          label={copy.partLabel}
          value={replaces}
          disabled={busy}
          options={[
            { value: '', label: copy.partNew(nextPart) },
            ...videos.map((video) => ({
              value: String(video.part),
              label: copy.partReplace(video.part),
            })),
          ]}
          onChange={(event) => {
            setReplaces(event.target.value);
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
            setFile(chosen ?? null);
          }}
        />
      </div>
      {sent ? (
        <ProgressBar value={sent.sent} max={sent.total} label={copy.videoProgress(percent)} />
      ) : null}
      <div>
        <Button disabled={busy || !file} onClick={() => void upload()}>
          {busy ? copy.videoUploading : copy.videoUpload}
        </Button>
        {busy ? (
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
    </Section>
  );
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

  const tooBig = (candidate: File) =>
    candidate.size > Math.max(FILE_LIMITS.pdfMb, FILE_LIMITS.imageMb) * 1024 * 1024;

  const upload = async () => {
    if (!file) return;
    if (tooBig(file)) {
      setNote({ kind: 'error', text: copy.fileFailed.too_large });
      return;
    }
    setBusy(true);
    setNote(null);
    const result = await api.uploadLessonFile(lesson.id, file, name.trim() || file.name);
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
