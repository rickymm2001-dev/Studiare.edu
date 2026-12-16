// El espacio de la clase (Clase como centro, docs/CLASE_COMO_CENTRO.md), con el rediseño de Ricardo del 14 de
// diciembre de 2026 (láminas 48, 49 y 52). Reúne el video, los apuntes, las tarjetas, el cuestionario y los
// materiales de una clase.
//
// Arriba van las migas de materia y clase y el encabezado, con el título, la duración con el vencimiento y la
// píldora de clase anterior y siguiente.
//
// Computadora (lg en adelante). Una franja gris azulada de ancho completo con el video a la izquierda y, pegado a
// él, el panel de estudio en una tarjeta blanca con borde marino, del alto del video y con su propio desplazamiento.
// Sus pestañas son Apuntes, Tarjetas y, con la bandera lessonTranscript, Transcripción. Debajo de la franja, en una
// columna a la izquierda, van Cuestionarios y Materiales de la clase.
//
// Teléfono y tableta vertical. Una columna. El video queda fijo arriba y debajo va el panel con una barra de pestañas
// que se recorre de lado, Apuntes, Tarjetas, Transcripción con su bandera, Cuestionario y Materiales.
//
// Con acceso ya no hay pestaña de Temario. Las dos maquetas comparten un solo árbol, así el reproductor, que además
// va memoizado, y el editor de apuntes no se vuelven a montar al cambiar de pestaña ni al girar la pantalla. El
// tiempo del video nunca pasa por el estado de esta pantalla, vive en el reloj (useLessonClock)
//
// Sin acceso a la clase no se monta el reproductor (lámina 52). Bajo el mismo encabezado va el mensaje centrado, a la
// izquierda la compra de la clase sola y a la derecha el temario del curso con candados y, debajo, los botones para
// volver a la materia y al bloque
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { useSession } from '@/app/session';
import { isFeatureEnabled } from '@/config/featureFlags';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import { findLessonStudy, type LessonContext } from '@/data/usecases/lessonStudy';
import type { LessonMoment } from '@/engines/lessonMoments';
import { defaultLoadLessonQuizzes, type LoadLessonQuizzes } from '@/features/quiz/loaders';
import { useQuizScores } from '@/features/quiz/localQuizScores';
import { PomodoroChip } from '@/features/pomodoro/PomodoroChip';
import { PomodoroNotice } from '@/features/pomodoro/Pomodoro';
import { contentLaneText } from '@/i18n/lanes/content';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { Tabs, type TabItem } from '../catalog/Tabs';
import type { ReadySession } from '../shared/RequireSession';
import { ToolsGate } from '../shared/ToolsGate';
import type { UseToolsAccessOptions } from '../shared/useToolsAccess';
import { LessonMaterials, type LessonMaterialsProps } from '../store/LessonMaterials';
import { LessonQuizList } from '../store/LessonQuizSlot';
import type { LessonPage, SyllabusEntry } from '../store/lessonView';
import { useLoaded } from '../store/useLoaded';
import { useLocalWatched } from '../video/localWatch';
import { LessonPlayer } from '../video/LessonPlayer';
import { LessonDoubtCard } from '../support/LessonDoubtCard';
import { useLessonClock } from '../video/useLessonClock';
import { LessonCardsPanel } from './LessonCardsPanel';
import { LessonCourseAside, WATCHED_AT } from './LessonCourseAside';
import { LessonNotesPanel } from './LessonNotesPanel';
import {
  DeviceBlocked,
  LessonBackLinks,
  LessonCrumbs,
  LessonHeader,
  LessonPurchase,
  NoAccessIntro,
} from './LessonPieces';
import { LessonRoute, type RouteStep, type RouteStepId } from './LessonRoute';
import { LessonSyllabusPanel } from './LessonSyllabusPanel';
import { useDesktopLayout } from './useDesktopLayout';
import './lesson.css';

// La transcripción, tras la bandera lessonTranscript, se pide solo al abrir su pestaña
const LessonTranscriptPanel = lazy(() =>
  import('./LessonTranscriptPanel').then((module) => ({ default: module.LessonTranscriptPanel })),
);

const text = contentLaneText.lesson;
const lane = lessonLaneText;

export type LessonMaterialsInputs = Pick<
  LessonMaterialsProps,
  'loadMaterials' | 'downloadFile' | 'save'
>;

export interface LessonWorkspaceProps {
  page: LessonPage;
  materials: LessonMaterialsInputs;
  loadQuizzes?: LoadLessonQuizzes;
  /** El minuto de la dirección, ?t= y ?parte=. Se salta a él en cuanto el reloj del video está disponible */
  moment?: LessonMoment | null;
  /** Cambia solo en pruebas */
  toolsOptions?: UseToolsAccessOptions;
}

/** Las pestañas del panel. En computadora el cuestionario y los materiales van debajo de la franja, no en pestañas */
type StudyTab = 'notes' | 'cards' | 'transcript' | 'quiz' | 'materials' | 'syllabus';

/** Las clases del panel en computadora (lámina 48). En el teléfono las pestañas quedan como en el catálogo */
const PANEL_TABS = {
  root: 'gap-4 lg:h-full lg:min-h-0 lg:gap-0',
  list: 'lg:mx-1 lg:shrink-0 lg:gap-[1.875rem] lg:px-3',
  panel:
    'lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pt-4 lg:pr-3.5 lg:pb-3 lg:pl-[1.125rem] lg:-outline-offset-2',
};

/** Donde queda pegado lo fijo del panel de apuntes. En computadora el panel tiene su propio desplazamiento, y lo fijo
 * sube sobre su relleno de arriba (lg:pt-4 en PANEL_TABS), así lo que corre no asoma entre las pestañas y los botones */
const DESKTOP_STICKY = '-1rem';
/** Debajo de la barra de arriba y del video. El alto del video lo mide el espacio en la variable de CSS, y mientras no
 * se mide vale lo de un video 16 a 9 a todo el ancho */
const MOBILE_STICKY = 'calc(3rem + 1px + var(--lesson-video-height, 56.25vw))';

/** Mide el alto de lo que va fijo arriba en el teléfono y lo deja en una variable de CSS de la raíz, sin pasar por React */
function useVideoHeight(
  videoRef: RefObject<HTMLElement | null>,
  rootRef: RefObject<HTMLElement | null>,
  on: boolean,
) {
  useEffect(() => {
    const video = videoRef.current;
    const root = rootRef.current;
    if (!on || !video || !root || typeof ResizeObserver === 'undefined') return;
    const write = () => {
      root.style.setProperty(
        '--lesson-video-height',
        `${Math.round(video.getBoundingClientRect().height)}px`,
      );
    };
    write();
    const observer = new ResizeObserver(write);
    observer.observe(video);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--lesson-video-height');
    };
  }, [videoRef, rootRef, on]);
}

/** El reproductor. Memoizado, así lo que cambia en las pestañas no lo vuelve a pintar */
const PlayerRegion = memo(function PlayerRegion({
  lessonId,
  part,
  onPartChange,
  viewerId,
}: {
  lessonId: string;
  part: number;
  onPartChange: (part: number) => void;
  viewerId: string;
}) {
  return (
    <section aria-label={text.regionPlayer} className="flex flex-col gap-3">
      <LessonPlayer
        lessonId={lessonId}
        part={part}
        onPartChange={onPartChange}
        viewerId={viewerId}
        // En computadora el video va a escuadra, pegado al panel. Lo que el reproductor pinta además del video
        // (avisos, partes, carga o error) lleva margen para no quedar al ras de la tarjeta
        className="sm:mx-auto sm:w-full sm:max-w-[calc(40dvh*16/9)] lg:max-w-none lg:[&>.bg-black]:rounded-none lg:[&>:not(.bg-black)]:mx-4 lg:[&>:not(.bg-black):first-child]:mt-4 lg:[&>:not(.bg-black):last-child]:mb-3"
      />
    </section>
  );
});

/** Con sesión pasa los hijos. Sin ella invita a entrar, porque apuntes y tarjetas son de una cuenta */
function WithSession({ children }: { children: (session: ReadySession) => ReactNode }) {
  const session = useSession();
  if (session.status === 'loading') return <LoadingState label={lane.panelLoading} />;
  if (session.status !== 'ready') {
    return (
      <section aria-labelledby="clase-sin-sesion" className="flex flex-col gap-2">
        <h2 id="clase-sin-sesion" className="text-lg font-bold text-heading">
          {lane.needsSession.title}
        </h2>
        <p className="text-fg-muted">{lane.needsSession.body}</p>
        <Button asChild className="self-start">
          <Link to={screenPath('onboarding')}>{lane.needsSession.action}</Link>
        </Button>
      </section>
    );
  }
  return <>{children(session)}</>;
}

export function LessonWorkspace({
  page,
  materials,
  loadQuizzes = defaultLoadLessonQuizzes,
  moment = null,
  toolsOptions,
}: LessonWorkspaceProps) {
  const desktop = useDesktopLayout();
  const clock = useLessonClock();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLDivElement | null>(null);
  const bandRef = useRef<HTMLDivElement | null>(null);
  const [part, setPart] = useState(1);
  const [tab, setTab] = useState<StudyTab>('notes');
  const watching = page.canWatch;
  const transcriptOn = isFeatureEnabled('lessonTranscript');

  const context = useMemo<LessonContext>(
    () => ({
      lessonId: page.id,
      blockId: page.blockId,
      courseTitle: page.blockTitle,
      lessonTitle: page.title,
      subjectName: page.subjectTitle,
    }),
    [page.id, page.blockId, page.blockTitle, page.title, page.subjectTitle],
  );
  // Los cuestionarios se piden una vez aquí y no en su pestaña, para que la ruta de la clase sepa si hay y cuáles ya
  // contestaste. Sin acceso no se piden
  const loadQuizList = useCallback(
    () =>
      watching
        ? loadQuizzes(page.id)
        : Promise.resolve({ ok: false as const, reason: 'no_access' as const }),
    [watching, loadQuizzes, page.id],
  );
  const quizzes = useLoaded(loadQuizList);
  const quizItems =
    quizzes.state.status === 'ready' && quizzes.state.value.ok ? quizzes.state.value.items : [];
  const quizScores = useQuizScores(quizItems.map((item) => item.id));
  const [wide, setWide] = useState(false);

  // Saltar al minuto de la dirección, una sola vez, en cuanto el reproductor informa el tiempo. Un enlace sin parte
  // quiere decir la primera, que en el reproductor es la 1
  const jumped = useRef(false);
  useEffect(() => {
    if (!moment || jumped.current || !clock.available) return;
    jumped.current = true;
    clock.seek({ part: moment.part > 0 ? moment.part : 1, seconds: moment.seconds });
  }, [moment, clock]);

  useVideoHeight(videoRef, rootRef, watching && !desktop);

  // Lo que el alumno ya tenía de una clase que ya no tiene activa
  const { repos } = useDataApi();
  const session = useSession();
  const userId = session.status === 'ready' ? session.user.id : null;
  const existing = useLiveData(async () => {
    if (watching || userId === null) return null;
    return findLessonStudy({ repos }, { id: userId }, context);
  }, [watching, userId, repos, context]);

  const onPartChange = useCallback((next: number) => {
    setPart(next);
  }, []);

  // Lo que el alumno ya hizo de esta clase, para la ruta. Se vuelve a leer cada pocos segundos, así refleja lo que
  // guardan el editor de apuntes y las tarjetas sin depender de qué tablas toca cada uno
  const [study, setStudy] = useState<Awaited<ReturnType<typeof findLessonStudy>> | null>(null);
  useEffect(() => {
    if (!watching || userId === null) return;
    let alive = true;
    const read = () => {
      void findLessonStudy({ repos }, { id: userId }, context).then(
        (next) => {
          if (!alive) return;
          setStudy((before) =>
            before?.noteLines === next.noteLines && before.cardCount === next.cardCount
              ? before
              : next,
          );
        },
        () => undefined,
      );
    };
    read();
    const timer = window.setInterval(read, 2500);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [watching, userId, repos, context]);

  // Lo visto en este dispositivo completa lo que sabe el servidor, que no cuenta los videos de YouTube
  const localWatched = useLocalWatched(
    userId ?? '',
    page.syllabus.map((entry) => entry.id),
  );
  const syllabus = useMemo<SyllabusEntry[]>(
    () =>
      page.syllabus.map((entry) => {
        const local = entry.locked ? undefined : localWatched.get(entry.id);
        if (local === undefined) return entry;
        return { ...entry, watchedPercent: Math.max(entry.watchedPercent ?? 0, local) };
      }),
    [page.syllabus, localWatched],
  );

  if (!watching) {
    return (
      <div ref={rootRef} className="flex w-full min-w-0 flex-col">
        <LessonCrumbs page={page} />
        <LessonHeader page={page} className="mt-1 lg:mt-2" />
        {page.deviceBlocked ? null : <NoAccessIntro className="mt-6 lg:mt-9" />}
        <div className="mt-6 grid gap-6 lg:mt-9 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="min-w-0 lg:self-start">
            {page.deviceBlocked ? <DeviceBlocked /> : <LessonPurchase page={page} />}
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <aside
              aria-label={lane.panelLabel}
              className="rounded-xl border border-line bg-surface p-4 lg:flex-1"
            >
              <LessonSyllabusPanel
                courseTitle={page.blockTitle}
                syllabus={page.syllabus}
                existing={existing ?? null}
              />
            </aside>
            <LessonBackLinks page={page} />
          </div>
        </div>
      </div>
    );
  }

  const notes = (
    <WithSession>
      {(ready) => (
        <ToolsGate
          userId={ready.user.id}
          tool="apuntes"
          {...(toolsOptions ? { options: toolsOptions } : {})}
        >
          <LessonNotesPanel
            userId={ready.user.id}
            context={context}
            stickyBase={desktop ? DESKTOP_STICKY : MOBILE_STICKY}
            layout={desktop ? 'rail' : 'bar'}
          />
        </ToolsGate>
      )}
    </WithSession>
  );
  const cards = (
    <WithSession>
      {(ready) => (
        <ToolsGate
          userId={ready.user.id}
          tool="repasar"
          {...(toolsOptions ? { options: toolsOptions } : {})}
        >
          <LessonCardsPanel session={ready} context={context} />
        </ToolsGate>
      )}
    </WithSession>
  );

  // Para todos los alumnos con acceso a la clase. El servidor vuelve a revisar el acceso antes de dar el texto
  const transcript = (
    <WithSession>
      {(ready) => (
        <Suspense fallback={<LoadingState label={lane.transcript.loading} />}>
          <LessonTranscriptPanel
            session={ready}
            context={context}
            part={part}
            {...(toolsOptions ? { toolsOptions } : {})}
          />
        </Suspense>
      )}
    </WithSession>
  );

  const quiz = (
    <LessonQuizList
      lessonId={page.id}
      state={quizzes.state}
      retry={quizzes.retry}
      lessonContext={context}
    />
  );
  const courseAside = <LessonCourseAside page={page} syllabus={syllabus} />;

  // La ruta de la clase. El paso del cuestionario sale solo si la clase tiene alguno
  const current = syllabus.find((entry) => entry.current);
  const watchedPercent = Math.round(current?.watchedPercent ?? 0);
  const answered = quizItems
    .map((item) => quizScores.get(item.id))
    .filter((score) => score !== undefined);
  const best = answered.reduce<number | null>(
    (top, score) => (score.score === null ? top : Math.max(top ?? 0, score.score)),
    null,
  );
  const route = lane.route;
  const steps: RouteStep[] = [
    {
      id: 'video',
      done: watchedPercent >= WATCHED_AT,
      state: watchedPercent > 0 ? route.watched(watchedPercent) : route.hints.video,
    },
    {
      id: 'notes',
      done: (study?.noteLines ?? 0) > 0,
      state: (study?.noteLines ?? 0) > 0 ? route.lines(study?.noteLines ?? 0) : route.hints.notes,
    },
    {
      id: 'cards',
      done: (study?.cardCount ?? 0) > 0,
      state: (study?.cardCount ?? 0) > 0 ? route.cards(study?.cardCount ?? 0) : route.hints.cards,
    },
    ...(quizItems.length > 0
      ? [
          {
            id: 'quiz' as const,
            done: answered.length > 0,
            state:
              answered.length === 0
                ? route.hints.quiz(quizItems.reduce((sum, item) => sum + item.questionCount, 0))
                : best === null
                  ? route.answered
                  : route.score(best),
          },
        ]
      : []),
  ];

  // jsdom no implementa scrollIntoView, por eso se revisa que exista
  const scrollTo = (element: HTMLElement | null) => {
    if (element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  const onStep = (id: RouteStepId) => {
    if (id === 'video') {
      scrollTo(videoRef.current);
      return;
    }
    if (id === 'quiz' && desktop) {
      scrollTo(document.getElementById('clase-cuestionarios'));
      return;
    }
    setTab(id);
    setWide(false);
    scrollTo(bandRef.current);
  };
  // Una clase de muestra se ve sin comprarla, pero sus materiales son de quien la tiene
  const files = page.hasAccess ? <LessonMaterials lessonId={page.id} {...materials} /> : null;

  const tabs: TabItem<StudyTab>[] = [
    { id: 'notes', label: lane.tabs.notes, panel: notes },
    { id: 'cards', label: lane.tabs.cards, panel: cards },
    ...(transcriptOn
      ? [{ id: 'transcript' as const, label: lane.tabs.transcript, panel: transcript }]
      : []),
    // En el teléfono no hay columna de abajo, así que el cuestionario y los materiales son pestañas
    ...(desktop
      ? []
      : [
          { id: 'quiz' as const, label: lane.tabs.quiz, panel: quiz },
          ...(files
            ? [{ id: 'materials' as const, label: lane.tabs.materials, panel: files }]
            : []),
          { id: 'syllabus' as const, label: lane.tabs.syllabus, panel: courseAside },
        ]),
  ];

  return (
    <div ref={rootRef} className="flex w-full min-w-0 flex-col">
      <LessonCrumbs page={page} />
      <LessonHeader page={page} className="mt-1 lg:mt-2" />
      <LessonRoute
        className="mt-3 lg:mt-4"
        steps={steps}
        onStep={onStep}
        wide={desktop ? wide : null}
        onToggleWide={() => {
          // Al agrandar, el video queda a la vista
          if (!wide) scrollTo(bandRef.current);
          setWide(!wide);
        }}
        tools={session.status === 'ready' ? <PomodoroChip session={session} /> : undefined}
      />
      {session.status === 'ready' ? (
        <div className="mt-3 empty:hidden">
          <PomodoroNotice session={session} />
        </div>
      ) : null}
      <div ref={bandRef} className="lesson-band mt-3 scroll-mt-16 lg:mt-4 lg:py-6">
        <div aria-hidden className="lesson-band__bg hidden lg:block" />
        {/* El video y el panel, uno junto al otro en computadora. El panel mide 420 px, como en la lámina. Con video
            amplio el panel se esconde sin desmontarse, así los apuntes y el reproductor no se pierden */}
        <div
          className={cn(
            'relative flex flex-col gap-3 lg:-mx-1 lg:grid lg:gap-0',
            wide && desktop ? 'lg:grid-cols-1' : 'lg:grid-cols-[minmax(0,1fr)_26.25rem]',
          )}
        >
          <div
            ref={videoRef}
            // La transcripción mide dónde termina el video fijo para saber qué renglón queda a la vista
            data-lesson-video=""
            // En el teléfono el video queda fijo debajo de la barra de arriba, y en computadora corre con la página
            // Con video amplio el video crece hasta casi el alto de la pantalla, centrado, y no más
            className={cn(
              'sticky top-[calc(3rem+1px)] z-20 -mx-5 scroll-mt-16 bg-(--lesson-band-bg) px-5 py-2 lg:static lg:z-auto lg:mx-0 lg:min-w-0 lg:bg-transparent lg:px-0 lg:py-0',
              wide && desktop ? 'lg:mx-auto lg:w-full lg:max-w-[calc(78dvh*16/9)]' : null,
            )}
          >
            <PlayerRegion
              lessonId={page.id}
              part={part}
              onPartChange={onPartChange}
              viewerId={userId ?? ''}
            />
          </div>
          <aside
            aria-label={lane.panelLabel}
            // En computadora mide lo que el video, y nunca menos de lo que ocupan los apuntes sin desplazarse
            className={cn(
              'min-w-0 lg:relative lg:min-h-[28rem] lg:overflow-hidden lg:rounded-r-lg lg:border lg:border-primary lg:bg-surface',
              wide && desktop ? 'lg:hidden' : null,
            )}
          >
            <div className="lg:absolute lg:inset-0 lg:flex lg:flex-col">
              <Tabs
                label={desktop ? lane.panelLabel : lane.sectionsLabel}
                idPrefix={desktop ? 'clase-panel' : 'clase-secciones'}
                tabs={tabs}
                active={tab}
                onChange={setTab}
                classNames={PANEL_TABS}
              />
            </div>
          </aside>
        </div>
      </div>
      {page.hasAccess ? (
        <LessonDoubtCard
          subjectSlug={page.subjectSlug}
          lessonTitle={page.title}
          className="mt-6 lg:max-w-[50.5rem]"
        />
      ) : null}
      {desktop ? (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <div className="flex min-w-0 flex-col gap-[1.125rem]">
            {quiz}
            {files}
          </div>
          {courseAside}
        </div>
      ) : null}
    </div>
  );
}
