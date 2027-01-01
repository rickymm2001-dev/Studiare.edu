// La pantalla de una clase, en su propia dirección. A la izquierda el índice del curso y a la derecha la clase por pestañas, con su
// video y sus archivos, su transcripción (tras la bandera lessonTranscript), sus cuestionarios y sus datos. La pestaña va en la
// dirección (?vista=). Una subida no depende de esta pantalla (videoUploads.ts y fileUploads.ts), así que se puede pasar a otra
// clase, volver al curso o ir a otra parte y sigue. Lo escrito sin guardar sí pregunta antes de salir
import { Clock, EyeOff, FolderInput, PencilLine, Send, Trash2, Undo2 } from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type SyntheticEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { usePreferences } from '@/app/preferences';
import { isFeatureEnabled } from '@/config/featureFlags';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import type { LessonDetail, SubjectTree } from '@/data/instructor/instructorApi';
import { afterMenu } from '@/features/admin/prices/afterMenu';
import { MoreButton } from '@/features/admin/prices/MoreButton';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { SaveBar } from '@/ui/components/save-bar';
import { Tabs } from '@/ui/components/tabs';
import { Skeleton } from '@/ui/components/skeleton';
import { LoadingState } from '@/ui/states/states';
import { BareLessonAsk } from '../course/BareLessonAsk';
import { ContentDialogs, type ContentAsk } from '../course/ContentDialogs';
import {
  afterDialog,
  focusLost,
  keepFocus,
  screenName,
  touchScreen,
} from '../course/courseActions';
import { HeldButton } from '../course/HeldButton';
import { bareLessonSaid } from '../course/statusSaid';
import { Loaded, StatusBadge } from '../InstructorShared';
import { movedTo, text, useInstructorLoad } from '../instructorState';
import { QuizSection } from '../QuizSection';
import { BackLink } from './BackLink';
import { FilesPanel } from './FilesPanel';
import { LessonDataFields } from './LessonDataFields';
import { LessonIndex } from './LessonIndex';
import { LessonSection } from './LessonSection';
import { LessonTour, type TourStep } from './LessonTour';
import type { VideoTools } from './lessonVideo';
import { onFileUploadEnded } from './fileUploads';
import { PublishAsk } from './PublishAsk';
import { ScreenNote, type ScreenSaid } from './ScreenNote';
import { useLessonActions } from './useLessonActions';
import { useLessonData } from './useLessonData';
import { VideoPanel } from './VideoPanel';
import { onVideoUploadEnded, useUploadingVideos } from './videoUploads';

const copy = text.lessonScreen;

const TranscriptSection = lazy(() =>
  import('../TranscriptSection').then((module) => ({ default: module.TranscriptSection })),
);

const VIEW_PARAM = 'vista';
type View = 'video' | 'transcripcion' | 'cuestionarios' | 'datos';
const viewOf = (search: string): View => {
  const asked = new URLSearchParams(search).get(VIEW_PARAM);
  if (asked === 'datos' || asked === 'cuestionarios') return asked;
  return asked === 'transcripcion' && isFeatureEnabled('lessonTranscript') ? asked : 'video';
};

/** La pestaña abierta, en la dirección. Cambiarla no es salir, así que no pregunta por lo que está sin guardar */
function useView(): [View, (next: View) => void] {
  const navigate = useNavigate();
  const location = useLocation();
  return [
    viewOf(location.search),
    (next) => {
      const search = new URLSearchParams(location.search);
      if (next === 'video') search.delete(VIEW_PARAM);
      else search.set(VIEW_PARAM, next);
      void navigate(
        { search: search.toString(), hash: location.hash },
        { replace: true, preventScrollReset: true, state: location.state as unknown },
      );
    },
  ];
}

export function LessonEditorScreen({
  api = instructorApi,
  loadPlayback,
  readDuration,
}: {
  api?: InstructorApi;
} & VideoTools) {
  const { subjectId = '', lessonId = '' } = useParams();
  const course = useInstructorLoad(() => api.getSubject(subjectId), `subject-${subjectId}`);
  const tree = course.state.status === 'ready' ? course.state.value : null;
  const uploading = useUploadingVideos();
  // Un video o un archivo que termina de subir desde otra clase también cambia lo que dice el índice
  const reload = useRef(course.reload);
  useEffect(() => {
    reload.current = course.reload;
  });
  useEffect(() => {
    const again = () => {
      reload.current();
    };
    const stops = [onVideoUploadEnded(again), onFileUploadEnded(again)];
    return () => {
      for (const stop of stops) stop();
    };
  }, []);

  const [, setView] = useView();
  const tourButton = useRef<HTMLButtonElement>(null);
  const [steps, setSteps] = useState<readonly TourStep[] | null>(null);
  const startTour = () => {
    setView('video');
    setSteps(tourSteps());
  };

  return (
    <div className="@container">
      <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-[16.5rem_minmax(0,1fr)]">
        {tree ? (
          <LessonIndex
            tree={tree}
            lessonId={lessonId}
            uploading={uploading}
            onTour={startTour}
            tourRef={tourButton}
          />
        ) : course.state.status === 'failed' ? (
          <div className="flex flex-col items-start gap-2 rounded-lg border border-line bg-surface p-4">
            <p role="status" className="m-0 text-sm">
              {copy.indexFailed}
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="pointer-coarse:min-h-touch"
              onClick={course.reload}
            >
              {text.retry}
            </Button>
          </div>
        ) : (
          // Su lugar, para que la clase no se recorra cuando llega
          <div
            aria-hidden
            className="flex h-15 flex-col gap-3 overflow-hidden rounded-lg border border-line bg-surface p-4 @4xl:h-64"
          >
            {['w-1/2', 'w-full', 'w-5/6', 'w-full', 'w-2/3'].map((width, index) => (
              <Skeleton
                key={index}
                className={cn('h-6 shrink-0', width, index > 0 && 'hidden @4xl:block')}
              />
            ))}
          </div>
        )}
        <LessonWorkspace
          key={lessonId}
          api={api}
          subjectId={subjectId}
          lessonId={lessonId}
          tree={tree}
          treeLoading={course.state.status === 'loading'}
          uploading={uploading}
          reloadTree={course.reload}
          loadPlayback={loadPlayback}
          readDuration={readDuration}
        />
      </div>
      {steps ? (
        <LessonTour
          steps={steps}
          returnRef={tourButton}
          onClose={() => {
            setSteps(null);
          }}
        />
      ) : null}
    </div>
  );
}

function tourSteps(): readonly TourStep[] {
  const words = text.lessonTour;
  // Donde no cabe a un lado, el índice va arriba a todo lo ancho
  const index = document.getElementById('clase-indice');
  const above =
    index !== null &&
    index.offsetWidth > 0 &&
    index.offsetWidth >= (index.parentElement?.offsetWidth ?? 0);
  return [
    {
      target: '#clase-indice',
      text: above ? words.indexPhone : words.index,
      side: above ? 'bottom' : 'right',
    },
    { target: '#clase-pestanas [role="tablist"]', text: words.tabs, side: 'bottom' },
    { target: '#clase-video', text: words.video, side: 'bottom' },
    { target: '#clase-archivos', text: words.files, side: 'bottom' },
    { target: '#clase-estado', text: words.status, side: 'bottom' },
  ];
}

interface WorkspaceProps extends VideoTools {
  api: InstructorApi;
  subjectId: string;
  lessonId: string;
  /** null mientras carga o si no se pudo leer. La clase se edita igual */
  tree: SubjectTree | null;
  /** El curso se está leyendo por primera vez */
  treeLoading: boolean;
  uploading: ReadonlySet<string>;
  reloadTree: () => void;
}

/** Lo de una clase. Lleva su llave, así que al pasar a otra empieza de cero y no se mezcla lo escrito */
function LessonWorkspace(props: WorkspaceProps) {
  const { api, subjectId, lessonId, tree, treeLoading, reloadTree } = props;
  const navState: unknown = useLocation().state;
  const lesson = useInstructorLoad(() => api.getLesson(lessonId), `lesson-${lessonId}`);
  const ready = lesson.state.status === 'ready' ? lesson.state.value : null;
  const listed = tree?.blocks.flatMap((block) => block.lessons).find((one) => one.id === lessonId);
  const status = ready?.status ?? listed?.status;
  // Lo que se hace con la clase va junto a su nombre. Lo pone LessonParts, que es quien lo sabe hacer
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null);
  // Un enlace viejo puede traer otro curso. El de la clase manda
  if (ready && ready.subjectId !== subjectId)
    return (
      <Navigate to={text.lessonScreenPath(ready.subjectId, lessonId)} state={navState} replace />
    );
  return (
    <div className="@container flex min-w-0 flex-col gap-4">
      <ScreenHeader
        title={ready?.title ?? listed?.title ?? copy.loadingTitle}
        badges={
          <>
            <BackLink to={text.subjectPath(subjectId)} lessonId={lessonId}>
              {tree ? copy.back(tree.title) : copy.backPlain}
            </BackLink>
            {status ? (
              <span id="clase-estado" className="rounded-full">
                <StatusBadge status={status} />
              </span>
            ) : null}
          </>
        }
        actions={<div ref={setActionsSlot} className="flex min-w-0 flex-wrap items-center gap-2" />}
      />
      <Loaded state={lesson.state} reload={lesson.reload} label={text.lesson.loadingLabel}>
        {(value) => (
          <LessonParts
            {...props}
            lesson={value}
            quizCount={listed?.quizCount}
            videoPending={treeLoading ? undefined : (listed?.videoPending ?? false)}
            actionsSlot={actionsSlot}
            reload={() => {
              lesson.reload();
              reloadTree();
            }}
          />
        )}
      </Loaded>
    </div>
  );
}

function LessonParts({
  api,
  subjectId,
  tree,
  uploading,
  lesson,
  quizCount,
  videoPending,
  actionsSlot,
  reload,
  loadPlayback,
  readDuration,
}: WorkspaceProps & {
  lesson: LessonDetail;
  /** Sin el curso no se sabe */
  quizCount: number | undefined;
  /** Ya tiene su primer video en camino, según el curso. undefined mientras el curso se lee */
  videoPending: boolean | undefined;
  actionsSlot: HTMLElement | null;
  reload: () => void;
}) {
  const navigate = useNavigate();
  const navState: unknown = useLocation().state;
  const role = usePreferences((state) => state.role);
  // Lo que publica un instructor y nunca se ha aprobado espera al administrador
  const needsApproval = role !== 'admin' && role !== 'owner';
  const [view, setView] = useView();
  const [note, setNote] = useState<ScreenSaid | null>(null);
  const [asking, setAsking] = useState<ContentAsk | null>(null);
  // Lo que se pregunta antes de enviarla. unsaved es que hay algo escrito sin guardar, y bare que no lleva nada listo
  const [sendAsk, setSendAsk] = useState<'unsaved' | 'bare' | null>(null);
  const [gone, setGone] = useState(false);
  const draft = useLessonData(api, lesson);
  const { id, status, title } = lesson;
  const sendingVideo = uploading.has(id);

  const actions = useLessonActions({
    api,
    tree,
    needsApproval,
    onSaid: setNote,
    reload,
    onRemoved: () => {
      // Lo escrito ya no importa. Sin esto preguntaría por cambios de una clase que ya no existe
      draft.discard();
      setGone(true);
      afterDialog(() => {
        void navigate(text.subjectPath(subjectId), { state: navState });
      });
    },
  });

  // El botón que cambió el estado se va con el cambio. El foco pasa al nombre de la clase, para no volver al inicio
  const shownStatus = useRef(status);
  useEffect(() => {
    if (shownStatus.current === status) return;
    shownStatus.current = status;
    afterDialog(() => {
      if (focusLost()) screenName()?.focus({ preventScroll: true });
    });
  }, [status]);

  // Guardar y Descartar se van con su barra. El foco regresa al campo que se estaba escribiendo. En una pantalla táctil va al
  // nombre de la clase, porque el campo volvería a sacar el teclado encima de lo que se acaba de guardar
  const lastSpot = useRef<HTMLElement | null>(null);
  const wasDirty = useRef(draft.dirty);
  useEffect(() => {
    const before = wasDirty.current;
    wasDirty.current = draft.dirty;
    if (before && !draft.dirty) keepFocus(touchScreen() ? null : lastSpot.current, screenName);
  }, [draft.dirty]);

  // Cambiar el nombre abre Datos con el nombre listo para escribir
  const titleField = useRef<HTMLInputElement | null>(null);
  const renaming = useRef(false);
  const focusTitle = useCallback(() => {
    renaming.current = false;
    titleField.current?.focus();
    titleField.current?.select();
  }, []);
  // La primera vez el campo se pone un momento después de abrir la pestaña
  const keepTitleField = useCallback(
    (field: HTMLInputElement | null) => {
      titleField.current = field;
      if (field && renaming.current) focusTitle();
    },
    [focusTitle],
  );
  useEffect(() => {
    if (view === 'datos' && renaming.current && titleField.current) focusTitle();
  }, [view, focusTitle]);

  /** true es que quedó guardado */
  const save = async (): Promise<boolean> => {
    if (draft.busy) return false;
    const result = await draft.save();
    if (result.ok) {
      setNote({ kind: 'ok', text: text.saved });
      reload();
    } else if (result.field === null) setNote({ kind: 'error', text: result.text });
    // Lo que no vale se dice en su campo, que puede estar en otra pestaña
    else setView('datos');
    return result.ok;
  };

  // Una vacía no se puede enviar, el servidor la regresa. Lo que le toca es subir su video
  const filled = lesson.assets.length > 0 || (quizCount ?? 0) > 0;
  const sends = (status === 'draft' && filled) || (status === 'pending' && !needsApproval);
  // Una escondida ya se aprobó antes, así que vuelve a publicarse sin esperar al administrador
  const asksApproval = needsApproval && status !== 'hidden';
  const sendText = asksApproval ? text.sendOne.lesson.send : text.sendOne.lesson.publish;
  // Sin un video listo ni archivos se avisa antes, y de todos modos se puede
  const bare = lesson.assets.length === 0;
  const onWay = sendingVideo || videoPending === true;
  const sendSaved = () => {
    setSendAsk(null);
    void actions.setStatus('lesson', id, 'published');
  };
  // Se publica lo que está guardado. Con algo escrito sin guardar primero se pregunta
  const send = () => {
    if (draft.dirty) setSendAsk('unsaved');
    else if (bare) setSendAsk('bare');
    else sendSaved();
  };
  const saveAndSend = async () => {
    setSendAsk(null);
    if (await save()) sendSaved();
  };
  // Un solo botón lleno. Si lo que sigue es elegir o subir el video, o guardar lo escrito, el lleno es ese
  const [videoStep, setVideoStep] = useState(false);
  const elsewhere = (view === 'video' && videoStep) || draft.dirty;
  const places = tree?.blocks.find((block) => block.lessons.some((one) => one.id === id));
  const movable =
    tree !== null && places !== undefined && (tree.blocks.length > 1 || places.lessons.length > 1);
  const ask = (what: 'hide' | 'move' | 'delete' | 'archive') => {
    afterMenu(() => {
      setAsking({ what, kind: 'lesson', id });
    });
  };

  const header = (
    <>
      {sends ? (
        <HeldButton
          variant={elsewhere ? 'secondary' : 'primary'}
          held={actions.busy}
          aria-label={text.sendOne.named(sendText, title)}
          onClick={send}
        >
          {/* En el teléfono va corto, igual que el de arriba del curso */}
          <span className="sm:hidden">
            {asksApproval ? text.sendOne.lesson.short : text.sendOne.lesson.publish}
          </span>
          <span className="max-sm:hidden">{sendText}</span>
        </HeldButton>
      ) : null}
      <Menu
        trigger={
          <MoreButton
            label={text.subject.lessonMenuFor(title)}
            busy={actions.busy}
            className="border border-line bg-surface sm:size-10 pointer-coarse:size-touch"
          />
        }
      >
        <MenuItem
          onSelect={() => {
            afterMenu(() => {
              renaming.current = true;
              if (view === 'datos') focusTitle();
              else setView('datos');
            });
          }}
        >
          <PencilLine aria-hidden />
          {copy.rename}
        </MenuItem>
        {status === 'pending' && needsApproval ? (
          <MenuItem
            onSelect={() => {
              actions.withdraw('lesson', id);
            }}
          >
            <Undo2 aria-hidden />
            {text.withdraw}
          </MenuItem>
        ) : status === 'hidden' || (status === 'draft' && !filled) ? (
          <MenuItem
            onSelect={() => {
              if (draft.dirty || bare) afterMenu(send);
              else send();
            }}
          >
            <Send aria-hidden />
            {sendText}
          </MenuItem>
        ) : status === 'published' && tree ? (
          <MenuItem
            onSelect={() => {
              ask('hide');
            }}
          >
            <EyeOff aria-hidden />
            {text.hide}
          </MenuItem>
        ) : null}
        {movable ? (
          <MenuItem
            onSelect={() => {
              ask('move');
            }}
          >
            <FolderInput aria-hidden />
            {text.subject.lessonMove}
          </MenuItem>
        ) : null}
        {tree ? (
          <>
            <MenuSeparator />
            {/* Eliminarla con un video subiendo dejaría en el servidor un video a medias */}
            <MenuItem
              danger
              disabled={sendingVideo}
              onSelect={() => {
                ask(status === 'draft' || status === 'pending' ? 'delete' : 'archive');
              }}
            >
              {sendingVideo ? <Clock aria-hidden /> : <Trash2 aria-hidden />}
              <span className="flex flex-col">
                {status === 'draft' || status === 'pending'
                  ? text.subject.lessonDelete
                  : text.lesson.remove}
                {sendingVideo ? (
                  <span className="text-sm font-normal">{copy.removeWaits}</span>
                ) : null}
              </span>
            </MenuItem>
          </>
        ) : null}
      </Menu>
    </>
  );

  if (gone) return <LoadingState label={text.deleted} />;
  return (
    <>
      {actionsSlot ? createPortal(header, actionsSlot) : null}
      <ScreenNote
        note={draft.busy ? { kind: 'busy', text: text.saving } : note}
        onClose={() => {
          setNote(null);
        }}
      />
      {tree ? (
        <ContentDialogs
          api={api}
          tree={tree}
          units={tree.blocks}
          course={actions}
          asking={asking}
          busyLessons={uploading}
          onPlace={(_, lessonId, to) => {
            const from = places?.lessons.findIndex((one) => one.id === lessonId) ?? -1;
            const ids = movedTo(places?.lessons.map((one) => one.id) ?? [], from, to);
            if (!places || !ids) return Promise.resolve(null);
            return actions.attempt(
              () => api.reorder('lesson', places.id, ids),
              text.subject.placed(title, to + 1, ids.length),
            );
          }}
          onClose={() => {
            setAsking(null);
          }}
        />
      ) : null}
      <PublishAsk
        open={sendAsk === 'unsaved'}
        body={copy.publishAsk.body}
        keeps={copy.publishAsk.keeps(asksApproval)}
        warning={bare ? bareLessonSaid(title, asksApproval, onWay) : undefined}
        saveLabel={copy.publishAsk.save(asksApproval)}
        skipLabel={copy.publishAsk.skip(asksApproval)}
        onSave={() => void saveAndSend()}
        onSkip={sendSaved}
        onCancel={() => {
          setSendAsk(null);
        }}
      />
      <BareLessonAsk
        open={sendAsk === 'bare'}
        title={title}
        sends={asksApproval}
        onWay={onWay}
        onCancel={() => {
          setSendAsk(null);
        }}
        onConfirm={sendSaved}
      />
      <div
        id="clase-pestanas"
        className="min-w-0"
        onFocusCapture={(event) => {
          lastSpot.current = event.target;
        }}
      >
        <Tabs<View>
          label={copy.tabsLabel}
          value={view}
          onChange={setView}
          keepVisited
          tabs={[
            {
              id: 'video',
              label: copy.tabs.video,
              phoneOmits: copy.tabs.phoneOmits,
              panel: (
                <div className="grid items-start gap-4 @3xl:grid-cols-[minmax(0,1.75fr)_minmax(16rem,1fr)]">
                  <VideoPanel
                    sectionId="clase-video"
                    api={api}
                    lesson={lesson}
                    videoPending={videoPending}
                    reload={reload}
                    open={view === 'video'}
                    onStep={setVideoStep}
                    loadPlayback={loadPlayback}
                    readDuration={readDuration}
                  />
                  <FilesPanel
                    sectionId="clase-archivos"
                    api={api}
                    lesson={lesson}
                    reload={reload}
                  />
                </div>
              ),
            },
            ...(isFeatureEnabled('lessonTranscript')
              ? [
                  {
                    id: 'transcripcion' as const,
                    label: copy.tabs.transcript,
                    panel: (
                      <Suspense fallback={<LoadingState label={text.lesson.loadingLabel} />}>
                        <TranscriptSection
                          lessonId={id}
                          parts={lesson.assets
                            .filter((asset) => asset.kind === 'video')
                            .map((asset) => asset.part)}
                        />
                      </Suspense>
                    ),
                  },
                ]
              : []),
            {
              id: 'cuestionarios',
              label: copy.tabs.quizzes,
              ...(quizCount ? { count: quizCount } : {}),
              panel: (
                <LessonSection title={text.lesson.quizzesTitle} hint={copy.quizzesHint}>
                  <QuizSection
                    api={api}
                    scope="lesson"
                    scopeId={id}
                    subjectId={lesson.subjectId}
                    onChanged={reload}
                  />
                </LessonSection>
              ),
            },
            {
              id: 'datos',
              label: copy.tabs.data,
              panel: (
                <LessonSection title={text.lesson.dataTitle} hint={text.lesson.dataHint}>
                  {lesson.isFreeSample ? (
                    <p className="m-0 rounded-lg bg-primary-soft p-3 text-sm">
                      {text.lesson.sample}
                    </p>
                  ) : null}
                  <form
                    className="flex max-w-2xl flex-col gap-4"
                    onSubmit={(event: SyntheticEvent) => {
                      event.preventDefault();
                      void save();
                    }}
                  >
                    <LessonDataFields draft={draft} titleRef={keepTitleField} />
                    {/* Guardar va en la barra de abajo. Con esto también se guarda al presionar Enter en un campo */}
                    <button type="submit" hidden />
                  </form>
                </LessonSection>
              ),
            },
          ]}
        />
      </div>
      <SaveBar
        dirty={draft.dirty}
        status=""
        className="[&_button]:pointer-coarse:min-h-touch"
        onDiscard={() => {
          if (!draft.busy) draft.discard();
        }}
        onSave={() => void save()}
      />
    </>
  );
}
