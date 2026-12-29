// El espacio de la clase (Clase como centro, docs/CLASE_COMO_CENTRO.md), con el rediseño de Ricardo de la lámina 11
// del PPT de vistas (16 de diciembre de 2026). Reúne el video, los apuntes, las tarjetas, las dudas, el cuestionario y
// los materiales de una clase.
//
// Arriba va el encabezado, con el título, la duración con el vencimiento y, a la derecha, Enfoque, clase anterior y
// clase siguiente. Con acceso ya no hay migas, ni la franja de los cuatro pasos, ni Video amplio.
//
// Computadora (useDesktopLayout, y en las clases la variante lesson-wide). El video va a la izquierda, al ras del borde
// de la página, sobre el azul de Studiare. A su derecha el panel de estudio, del alto del video y con su propio
// desplazamiento. Sus pestañas son Apuntes, Tarjetas, Mis dudas y, con la bandera lessonTranscript, Transcripción.
// Debajo, a la izquierda el cuestionario y los Materiales de la clase, y a la derecha Repasar tarjetas y el temario del
// curso.
//
// Teléfono, tableta vertical y una ventana de computadora angosta con el menú lateral abierto. Una columna. El video
// queda fijo arriba y debajo va el panel con una barra de pestañas que se recorre de lado, Apuntes, Tarjetas, Mis
// dudas, Transcripción con su bandera, Cuestionario, Materiales y Temario.
//
// Las dos maquetas comparten un solo árbol, así el reproductor, que además va memoizado, y el editor de apuntes no se
// vuelven a montar al cambiar de pestaña ni al girar la pantalla. El tiempo del video nunca pasa por el estado de esta
// pantalla, vive en el reloj (useLessonClock)
//
// Sin acceso a la clase no se monta el reproductor (lámina 52 del rediseño del 14 de diciembre). Bajo las migas y el
// encabezado va el mensaje centrado, a la izquierda la compra de la clase sola y a la derecha el temario del curso con
// candados y, debajo, los botones para volver a la materia y al bloque
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link, useLocation } from 'react-router';
import { SideNavSlotContext } from '@/app/layout/sideNavSlot';
import { useSession } from '@/app/session';
import { isFeatureEnabled } from '@/config/featureFlags';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import { findLessonStudy, type LessonContext } from '@/data/usecases/lessonStudy';
import type { LessonMoment } from '@/engines/lessonMoments';
import { defaultLoadLessonQuizzes, type LoadLessonQuizzes } from '@/features/quiz/loaders';
import { PomodoroChip } from '@/features/pomodoro/PomodoroChip';
import { PomodoroNotice } from '@/features/pomodoro/Pomodoro';
import { contentLaneText } from '@/i18n/lanes/content';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { accessLaneText } from '@/i18n/lanes/access';
import { Tabs, type TabItem } from '../catalog/Tabs';
import { useSignedOut } from '../catalog/useSignedOut';
import type { ReadySession } from '../shared/RequireSession';
import { ToolsGate } from '../shared/ToolsGate';
import type { UseToolsAccessOptions } from '../shared/useToolsAccess';
import { LessonMaterials, type LessonMaterialsProps } from '../store/LessonMaterials';
import { LessonQuizList } from '../store/LessonQuizSlot';
import { nextOpenLesson, type LessonPage, type SyllabusEntry } from '../store/lessonView';
import { blockPath, lessonPath } from '../store/paths';
import { useLoaded } from '../store/useLoaded';
import { useLocalWatched } from '../video/localWatch';
import { resolveWatchedPercent } from '@/engines/lessonCompletion';
import { defaultSetLessonSeen } from '../store/loaders';
import { LessonSeenButton, type SetLessonSeen } from './LessonSeenButton';
import { LessonPlayer } from '../video/LessonPlayer';
import { useLessonClock } from '../video/useLessonClock';
import { createCardDraftMemory } from './cardDraftMemory';
import { LessonCardsPanel } from './LessonCardsPanel';
import { LessonCourseAside } from './LessonCourseAside';
import { LessonDoubtsPanel } from './LessonDoubtsPanel';
import { LessonNotesPanel } from './LessonNotesPanel';
import {
  DeviceBlocked,
  LessonBackLinks,
  LessonCrumbs,
  LessonHeader,
  LessonPurchase,
  NoAccessIntro,
  SampleSignedOut,
} from './LessonPieces';
import { LessonSyllabusPanel, type NextUnitLink } from './LessonSyllabusPanel';
import { useDesktopLayout } from './useDesktopLayout';
import { useLessonSupport, type LessonSupportOptions } from './useLessonSupport';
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
  /** El seguimiento del curso, para mandar las dudas por WhatsApp. Cambia solo en pruebas */
  supportOptions?: LessonSupportOptions;
  /** Pone o quita la marca de clase vista. Cambia solo en pruebas */
  setLessonSeen?: SetLessonSeen;
}

/** Las pestañas del panel. En computadora el cuestionario y los materiales van debajo de la franja, no en pestañas */
type StudyTab = 'notes' | 'cards' | 'doubts' | 'transcript' | 'quiz' | 'materials' | 'syllabus';

/**
 * Las clases del panel en computadora (lámina 11). En el teléfono las pestañas quedan como en el catálogo. Cuando no
 * caben se recorren de lado sin pintar barra de desplazamiento, que en Chrome de Windows sí se ve, igual que las
 * materias del catálogo. Solo en el teléfono, donde se recorren con el dedo. En computadora la barra se queda, porque
 * con la Transcripción prendida las cuatro pestañas no caben en el panel y con el ratón sería la única pista de la última.
 * En el teléfono la pista es lesson-tabs (lesson.css), que deja la pestaña elegida a la vista con un margen a cada lado
 * donde asoma la vecina, así se lee que hay más pestañas
 */
const PANEL_TABS = {
  root: 'gap-4 lesson-wide:h-full lesson-wide:min-h-0 lesson-wide:gap-0',
  list: 'lesson-tabs max-lg:[-ms-overflow-style:none] max-lg:[scrollbar-width:none] max-lg:[&::-webkit-scrollbar]:hidden lesson-wide:shrink-0 lesson-wide:gap-6 lesson-wide:px-6',
  panel:
    'lesson-wide:min-h-0 lesson-wide:flex-1 lesson-wide:overflow-y-auto lesson-wide:pt-4 lesson-wide:pr-0.5 lesson-wide:pb-2 lesson-wide:pl-3.5 lesson-wide:-outline-offset-2',
};

/** La columna de la derecha en computadora, el panel de estudio y debajo Repasar tarjetas con el temario */
const DESKTOP_COLUMNS = 'lesson-wide:grid-cols-[minmax(0,1fr)_27rem] lesson-wide:gap-x-3';

/** Donde queda pegado lo fijo del panel de apuntes. En computadora el panel tiene su propio desplazamiento, y lo fijo
 * sube sobre su relleno de arriba (lg:pt-4 en PANEL_TABS), así lo que corre no asoma entre las pestañas y los botones */
const DESKTOP_STICKY = '-1rem';
/** Debajo de la barra de arriba y del video. El alto del video lo mide el espacio en la variable de CSS, y mientras no
 * se mide vale lo de un video 16 a 9 a todo el ancho */
const MOBILE_STICKY = 'calc(3rem + 1px + var(--lesson-video-height, 56.25vw))';
/** Lo mismo junto al menú lateral, donde no hay barra fija arriba y el video se pega a la orilla de la ventana */
const SIDE_NAV_STICKY = 'var(--lesson-video-height, 56.25vw)';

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
  nextLesson,
}: {
  lessonId: string;
  part: number;
  onPartChange: (part: number) => void;
  viewerId: string;
  /** La siguiente clase con acceso, para el botón que sale al final del video */
  nextLesson: { title: string; href: string } | null;
}) {
  return (
    <section aria-label={text.regionPlayer} className="flex flex-col gap-3">
      <LessonPlayer
        lessonId={lessonId}
        part={part}
        onPartChange={onPartChange}
        viewerId={viewerId}
        nextLesson={nextLesson}
        // El video trae sus esquinas redondeadas, iguales a las de su recuadro, y en pantalla completa va a escuadra. Lo
        // que el reproductor pinta además del video (avisos, partes, carga o error) lleva margen para no quedar al ras del azul
        className="sm:mx-auto sm:w-full sm:max-w-[calc(40dvh*16/9)] lesson-wide:max-w-none lesson-wide:[&>:not(.bg-black)]:mx-4 lesson-wide:[&>:not(.bg-black):first-child]:mt-4 lesson-wide:[&>:not(.bg-black):last-child]:mb-3"
      />
    </section>
  );
});

/** Con sesión pasa los hijos. Sin ella invita a entrar, porque apuntes y tarjetas son de una cuenta */
function WithSession({ children }: { children: (session: ReadySession) => ReactNode }) {
  const session = useSession();
  const { pathname, search } = useLocation();
  if (session.status === 'loading') return <LoadingState label={lane.panelLoading} />;
  if (session.status !== 'ready') {
    return (
      <section aria-labelledby="clase-sin-sesion" className="flex flex-col gap-2">
        <h2 id="clase-sin-sesion" className="text-lg font-bold text-heading">
          {lane.needsSession.title}
        </h2>
        <p className="text-fg-muted">{lane.needsSession.body}</p>
        <Button asChild className="self-start">
          {/* Entrar regresa a esta misma clase */}
          <Link to={accessLaneText.paths.signIn} state={{ from: `${pathname}${search}` }}>
            {lane.needsSession.action}
          </Link>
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
  supportOptions,
  setLessonSeen = defaultSetLessonSeen,
}: LessonWorkspaceProps) {
  const desktop = useDesktopLayout();
  const besideNav = useContext(SideNavSlotContext) !== null;
  const clock = useLessonClock();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLDivElement | null>(null);
  const bandRef = useRef<HTMLDivElement | null>(null);
  const [part, setPart] = useState(1);
  const [tab, setTab] = useState<StudyTab>('notes');
  // La tarjeta a medias se queda mientras la clase esté abierta, aunque se cambie de pestaña
  const [cardDraft] = useState(createCardDraftMemory);
  const watching = page.canWatch;
  // Sin sesión en la nube solo se llega aquí con una clase de muestra. El servidor no entrega su video sin cuenta
  const signedOut = useSignedOut();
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
  // Los cuestionarios se piden una vez aquí y no en su pestaña, así no se vuelven a pedir al girar la pantalla. Sin
  // acceso no se piden
  const loadQuizList = useCallback(
    () =>
      watching && !signedOut
        ? loadQuizzes(page.id)
        : Promise.resolve({ ok: false as const, reason: 'no_access' as const }),
    [watching, signedOut, loadQuizzes, page.id],
  );
  const quizzes = useLoaded(loadQuizList);
  // El seguimiento del curso se pide solo a quien tiene la clase. Una clase de muestra no lo trae
  const lessonSupport = useLessonSupport(page.subjectSlug, {
    ...supportOptions,
    ...(page.hasAccess ? {} : { enabled: false }),
  });
  const support = lessonSupport.support;
  const doubtTarget = useMemo(
    () => ({ subjectSlug: page.subjectSlug, lessonId: page.id, lessonTitle: page.title }),
    [page.subjectSlug, page.id, page.title],
  );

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

  // La siguiente clase del temario a la que el alumno tiene acceso. El reproductor la ofrece al final, sin abrirla
  // solo. Va memoizada porque el reproductor también lo está
  // Al acabar las clases abiertas de la unidad ofrece la primera abierta de la unidad que sigue
  const nextLesson = useMemo(() => {
    const next = nextOpenLesson(page.syllabus) ?? page.nextUnit?.firstOpen ?? null;
    return next ? { title: next.title, href: lessonPath(next.id) } : null;
  }, [page.syllabus, page.nextUnit]);
  // La unidad que sigue en el curso, para el pie del temario. Si el alumno no tiene ninguna de sus clases lleva a
  // la ficha del curso con esa unidad, donde se compra
  const nextUnit = useMemo<NextUnitLink | null>(() => {
    const unit = page.nextUnit;
    if (!unit) return null;
    return {
      title: unit.title,
      open: unit.firstOpen !== null,
      href: unit.firstOpen ? lessonPath(unit.firstOpen.id) : blockPath(page.subjectSlug, unit.slug),
    };
  }, [page.nextUnit, page.subjectSlug]);

  // La marca de clase vista de esta clase. Empieza con lo que dijo el servidor y cambia al tocar el botón
  const [seenOverride, setSeenOverride] = useState<boolean | null>(null);
  const seenMarked =
    seenOverride ?? page.syllabus.find((entry) => entry.current)?.seenMarked === true;

  // Lo visto en este dispositivo completa lo que sabe el servidor, por si todavía no le llega o no hay red
  const localWatched = useLocalWatched(
    userId ?? '',
    page.syllabus.map((entry) => entry.id),
  );
  const syllabus = useMemo<SyllabusEntry[]>(
    () =>
      page.syllabus.map((entry) => {
        const local = entry.locked ? undefined : localWatched.get(entry.id);
        const watchedPercent = resolveWatchedPercent(entry.watchedPercent, local);
        const marked = entry.current ? seenMarked : entry.seenMarked;
        if (watchedPercent === entry.watchedPercent && marked === entry.seenMarked) return entry;
        return { ...entry, watchedPercent, seenMarked: marked };
      }),
    [page.syllabus, localWatched, seenMarked],
  );

  if (!watching) {
    return (
      <div
        ref={rootRef}
        data-lesson-wide={desktop ? '' : undefined}
        className="flex w-full min-w-0 flex-col"
      >
        <LessonCrumbs page={page} />
        <LessonHeader page={page} className="mt-1 lg:mt-2" />
        {page.deviceBlocked ? null : <NoAccessIntro page={page} className="mt-6 lg:mt-9" />}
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
                nextUnit={nextUnit}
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
            stickyBase={desktop ? DESKTOP_STICKY : besideNav ? SIDE_NAV_STICKY : MOBILE_STICKY}
            layout={desktop ? 'rail' : 'bar'}
            target={doubtTarget}
            support={support}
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
          <LessonCardsPanel session={ready} context={context} memory={cardDraft} />
        </ToolsGate>
      )}
    </WithSession>
  );

  // La carpeta de dudas del curso. Vive en este dispositivo, así que no pasa por el candado de las herramientas
  const doubts = (
    <WithSession>
      {(ready) => (
        <LessonDoubtsPanel
          userId={ready.user.id}
          subjectSlug={page.subjectSlug}
          lessonId={page.id}
          lessonTitle={page.title}
          support={support}
          supportStatus={lessonSupport.status}
          onRetrySupport={lessonSupport.retry}
        />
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

  // Ya se sabe que esta clase no tiene cuestionarios. Mientras carga o si falla, la pestaña sigue para decirlo
  const noQuiz =
    quizzes.state.status === 'ready' &&
    (quizzes.state.value.ok
      ? quizzes.state.value.items.length === 0
      : quizzes.state.value.reason !== 'failed');
  const quiz = (
    <LessonQuizList
      lessonId={page.id}
      state={quizzes.state}
      retry={quizzes.retry}
      lessonContext={context}
    />
  );
  const courseAside = (
    <LessonCourseAside syllabus={syllabus} courseTitle={page.blockTitle} nextUnit={nextUnit} />
  );
  // Una clase de muestra se ve sin comprarla, pero sus materiales son de quien la tiene
  const files = page.hasAccess ? <LessonMaterials lessonId={page.id} {...materials} /> : null;

  const tabs: TabItem<StudyTab>[] = [
    { id: 'notes', label: lane.tabs.notes, panel: notes },
    { id: 'cards', label: lane.tabs.cards, panel: cards },
    { id: 'doubts', label: lane.tabs.doubts, panel: doubts },
    ...(transcriptOn
      ? [{ id: 'transcript' as const, label: lane.tabs.transcript, panel: transcript }]
      : []),
    // En el teléfono no hay columna de abajo, así que el cuestionario y los materiales son pestañas
    ...(desktop
      ? []
      : [
          // Sin cuestionario la pestaña quedaba en blanco
          ...(noQuiz ? [] : [{ id: 'quiz' as const, label: lane.tabs.quiz, panel: quiz }]),
          ...(files
            ? [{ id: 'materials' as const, label: lane.tabs.materials, panel: files }]
            : []),
          { id: 'syllabus' as const, label: lane.tabs.syllabus, panel: courseAside },
        ]),
  ];

  return (
    <div
      ref={rootRef}
      data-lesson-wide={desktop ? '' : undefined}
      className="flex w-full min-w-0 flex-col"
    >
      <LessonHeader
        page={page}
        tools={
          session.status === 'ready' ? (
            <div className="flex min-w-0 flex-wrap items-start gap-2 lesson-wide:items-center">
              <PomodoroChip session={session} className="self-start lesson-wide:self-auto" />
              {page.canMarkSeen ? (
                <LessonSeenButton
                  lessonId={page.id}
                  seen={seenMarked}
                  onChange={setSeenOverride}
                  setSeen={setLessonSeen}
                />
              ) : null}
            </div>
          ) : undefined
        }
      />
      {session.status === 'ready' ? (
        <div className="mt-3 empty:hidden">
          <PomodoroNotice session={session} />
        </div>
      ) : null}
      <div ref={bandRef} className="lesson-band mt-3 scroll-mt-16 lesson-wide:mt-5">
        {/* El video y el panel, uno junto al otro en computadora. El panel mide 432 px, como en la lámina */}
        <div className={`relative flex flex-col gap-3 lesson-wide:grid ${DESKTOP_COLUMNS}`}>
          <div
            ref={videoRef}
            // La transcripción mide dónde termina el video fijo para saber qué renglón queda a la vista
            data-lesson-video=""
            // En el teléfono el video queda fijo debajo de la barra de arriba, sobre el fondo de la página, y junto al
            // menú lateral, donde no hay esa barra, en la orilla de la ventana.
            // En computadora el reproductor y sus avisos van dentro de un borde, sin franja de color (pedido de Ricardo
            // del 17 de diciembre de 2026)
            className="sticky top-[calc(3rem+1px)] lg:top-0 z-20 -mx-5 scroll-mt-16 bg-canvas px-5 py-2 lesson-wide:relative lesson-wide:top-auto lesson-wide:z-auto lesson-wide:mx-0 lesson-wide:flex lesson-wide:min-w-0 lesson-wide:flex-col lesson-wide:justify-center lesson-wide:rounded-2xl lesson-wide:border lesson-wide:border-line lesson-wide:bg-surface lesson-wide:p-3"
          >
            <div className="relative">
              {signedOut ? (
                <SampleSignedOut page={page} />
              ) : (
                <PlayerRegion
                  lessonId={page.id}
                  part={part}
                  onPartChange={onPartChange}
                  viewerId={userId ?? ''}
                  nextLesson={nextLesson}
                />
              )}
            </div>
          </div>
          <aside
            aria-label={lane.panelLabel}
            // En computadora mide lo que el video, y nunca menos de lo que ocupan los apuntes sin desplazarse
            className="min-w-0 lesson-wide:relative lesson-wide:min-h-[28.25rem] lesson-wide:overflow-hidden lesson-wide:rounded-2xl lesson-wide:border lesson-wide:border-line lesson-wide:bg-surface"
          >
            <div className="lesson-wide:absolute lesson-wide:inset-0 lesson-wide:flex lesson-wide:flex-col">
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
      {desktop ? (
        <div className={`mt-7 grid gap-y-5 lesson-wide:items-start ${DESKTOP_COLUMNS}`}>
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
