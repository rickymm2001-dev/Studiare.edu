// Editor de clase (D1). Sus datos, el video (con la subida de C1, directo del navegador a Bunny), los archivos PDF e
// imagen (por la función lesson-file-upload) y los cuestionarios de la clase. El navegador nunca ve el id del video
// ni la ruta de un archivo, solo su nombre, su tipo y su parte. Con la bandera lessonTranscript suma el apartado
// Transcripción, que se carga aparte (TranscriptSection)
import { lazy, Suspense, useId, useState, type SyntheticEvent } from 'react';
import { Link, useParams } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { FILE_LIMITS, type LessonDetail } from '@/data/instructor/instructorApi';
import { Button } from '@/ui/components/button';
import { FileChooser } from '@/ui/components/file-chooser';
import { TextAreaField, TextField } from '@/ui/components/field';
import { ProgressBar } from '@/ui/components/progress-bar';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, Loaded, Panel, StatusActions, StatusBadge } from './InstructorShared';
import { QuizSection } from './QuizSection';
import {
  failureText,
  minutesToSeconds,
  report,
  secondsToMinutes,
  text,
  useActionNote,
  useInstructorLoad,
} from './instructorState';

const copy = text.lesson;

const TranscriptSection = lazy(() =>
  import('./TranscriptSection').then((module) => ({ default: module.TranscriptSection })),
);

export function LessonEditorScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const { subjectId = '', lessonId = '' } = useParams();
  const lesson = useInstructorLoad(() => api.getLesson(lessonId), `lesson-${lessonId}`);
  return (
    <div className="flex flex-col gap-4">
      <Button asChild variant="link" size="sm" className="self-start">
        <Link to={text.subjectPath(subjectId)}>{text.backToSubject}</Link>
      </Button>
      <Loaded state={lesson.state} reload={lesson.reload} label={copy.loadingLabel}>
        {(value) => <LessonBody api={api} lesson={value} reload={lesson.refresh} />}
      </Loaded>
    </div>
  );
}

function LessonBody({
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
      <Panel title={copy.dataTitle}>
        <ActionNote note={note} />
        <div className="flex items-center gap-2">
          <StatusBadge status={lesson.status} />
        </div>
        {lesson.isFreeSample ? <p className="text-sm text-fg-muted">{copy.sample}</p> : null}
        <form className="flex flex-col gap-3" onSubmit={(event) => void save(event)}>
          <TextField
            label={text.titleLabel}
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
        <StatusActions
          what={lesson.title}
          status={lesson.status}
          busy={busy}
          onSetStatus={(status) => {
            setBusy(true);
            void api.setStatus('lesson', lesson.id, status).then((result) => {
              setBusy(false);
              if (report(setNote, result, status === 'published' ? text.published : text.hidden)) reload();
            });
          }}
          onDelete={async () => {
            const result = await api.deleteItem('lesson', lesson.id);
            if (!result.ok) return failureText({ reason: result.reason, hint: result.hint });
            setNote({ kind: 'ok', text: text.deleted });
            return null;
          }}
        />
      </Panel>
      <VideoPanel api={api} lesson={lesson} reload={reload} />
      <FilesPanel api={api} lesson={lesson} reload={reload} />
      {isFeatureEnabled('lessonTranscript') ? (
        <Suspense fallback={<LoadingState label={copy.loadingLabel} />}>
          <TranscriptSection
            lessonId={lesson.id}
            parts={lesson.assets.filter((asset) => asset.kind === 'video').map((asset) => asset.part)}
          />
        </Suspense>
      ) : null}
      <Panel title={copy.quizzesTitle}>
        <QuizSection api={api} scope="lesson" scopeId={lesson.id} />
      </Panel>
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
  const [part, setPart] = useState(String(Math.max(0, ...videos.map((v) => v.part)) + 1));
  const [file, setFile] = useState<File | null>(null);
  const [sent, setSent] = useState<{ sent: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const { note, setNote } = useActionNote();

  const upload = async () => {
    const partNumber = Number(part);
    if (!file || !Number.isInteger(partNumber) || partNumber < 1 || partNumber > 50) return;
    setBusy(true);
    setNote(null);
    setSent({ sent: 0, total: file.size });
    const result = await api.uploadLessonVideo({
      lessonId: lesson.id,
      part: partNumber,
      title: lesson.title,
      file,
      onProgress: (done, total) => {
        setSent({ sent: done, total });
      },
    });
    setBusy(false);
    setSent(null);
    if (result.ok) {
      setNote({ kind: 'ok', text: copy.videoDone });
      setFile(null);
      reload();
    } else {
      setNote({ kind: 'error', text: copy.videoFailed[result.reason] });
    }
  };

  const percent = sent && sent.total > 0 ? Math.round((sent.sent / sent.total) * 100) : 0;

  return (
    <Panel title={copy.videoTitle}>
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
      <TextField
        label={copy.partLabel}
        hint={copy.partHint}
        inputMode="numeric"
        value={part}
        onChange={(event) => {
          setPart(event.target.value);
        }}
      />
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
      </div>
    </Panel>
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

  const tooBig = (candidate: File) => candidate.size > Math.max(FILE_LIMITS.pdfMb, FILE_LIMITS.imageMb) * 1024 * 1024;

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
    <Panel title={copy.filesTitle} description={copy.filesHint}>
      <ActionNote note={note} />
      {files.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.filesEmpty}</p>
      ) : (
        <ul aria-label={copy.filesListLabel} className="flex flex-col gap-2">
          {files.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3">
              <span>
                <span className="font-semibold">{item.title || copy.noName}</span>
                {' · '}
                <span className="text-sm text-fg-muted">{copy.fileKinds[item.kind] ?? item.kind}</span>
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
                  result.reason === 'rejected' ? text.hints.last_asset ?? '' : copy.fileFailed[result.reason],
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
    </Panel>
  );
}
