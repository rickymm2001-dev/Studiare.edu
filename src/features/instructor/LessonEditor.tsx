// Lo de adentro de una clase, en el renglón de su curso. El video (con la subida directa del navegador a Bunny), los archivos PDF e
// imagen, los cuestionarios y sus datos. Son las mismas partes de la pantalla de la clase (lesson/LessonEditorScreen.tsx), que aquí
// van una debajo de otra. Con la bandera lessonTranscript suma el apartado Transcripción, que se carga aparte
import { ArrowRight } from 'lucide-react';
import { lazy, Suspense, type SyntheticEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { InstructorApi } from '@/data/instructor/api';
import type { LessonDetail } from '@/data/instructor/instructorApi';
import type { ContentStatus } from '@/data/instructor/schemas';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, Loaded, StatusActions } from './InstructorShared';
import { LessonRemove } from './LessonRemove';
import { FilesPanel } from './lesson/FilesPanel';
import { LessonDataFields } from './lesson/LessonDataFields';
import { LessonSection } from './lesson/LessonSection';
import type { VideoTools } from './lesson/lessonVideo';
import { useLessonData } from './lesson/useLessonData';
import { VideoPanel } from './lesson/VideoPanel';
import { useUploadingVideos } from './lesson/videoUploads';
import { QuizSection } from './QuizSection';
import { text, useActionNote, useInstructorLoad } from './instructorState';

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
  const navState: unknown = useLocation().state;
  // Eliminar la clase con un video subiendo dejaría en el servidor un video a medias
  const videoBusy = useUploadingVideos().has(lesson.id);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {lesson.isFreeSample ? (
          <p className="m-0 mr-auto text-sm text-fg-muted">{copy.sample}</p>
        ) : null}
        <Link
          to={text.lessonScreenPath(lesson.subjectId, lesson.id)}
          state={navState}
          aria-label={copy.openScreenFor(lesson.title)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full text-sm font-semibold text-primary-ink hover:underline pointer-coarse:min-h-touch"
        >
          {copy.openScreen}
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
      <VideoPanel
        api={api}
        lesson={lesson}
        reload={reload}
        open={open}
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
      <LessonSection title={copy.quizzesTitle}>
        <QuizSection
          api={api}
          scope="lesson"
          scopeId={lesson.id}
          subjectId={lesson.subjectId}
          onChanged={reload}
        />
      </LessonSection>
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
  const draft = useLessonData(api, lesson);
  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    const result = await draft.save();
    // Un dato que no vale se dice en su campo
    if (!result.ok && result.field !== null) return;
    setNote(result.ok ? { kind: 'ok', text: text.saved } : { kind: 'error', text: result.text });
    if (result.ok) reload();
  };
  return (
    <>
      <ActionNote note={note} />
      <form className="flex flex-col gap-3" onSubmit={(event) => void save(event)}>
        <LessonDataFields draft={draft} />
        <div>
          <Button type="submit" disabled={draft.busy || draft.title.trim() === ''}>
            {draft.busy ? text.saving : text.save}
          </Button>
        </div>
      </form>
    </>
  );
}
