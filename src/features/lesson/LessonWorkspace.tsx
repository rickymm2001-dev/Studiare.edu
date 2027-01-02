// El espacio de la clase (Clase como centro, docs/CLASE_COMO_CENTRO.md), con el rediseño de Ricardo de la lámina 11
// del PPT de vistas (16 de diciembre de 2026). Reúne el video, los apuntes, las tarjetas, las dudas, el cuestionario y
// los materiales de una clase.
//
// Arriba va el encabezado, con el título, la duración con el vencimiento y, a la derecha, las flechas de clase anterior y
// siguiente, Marcar como vista y Enfoque. Con acceso ya no hay migas, ni la franja de los cuatro pasos, ni Video amplio.
//
// Computadora (useDesktopLayout, y en las clases la variante lesson-wide), con la rejilla de la maqueta de interiores.
// A la izquierda el video y, debajo de él, dos tarjetas, el cuestionario con los materiales y el temario de la unidad.
// A la derecha el panel de estudio, del alto de toda esa columna y con su propio desplazamiento. Si la columna es más
// alta que la ventana, el panel mide lo que la ventana y acompaña al bajar. Sus pestañas son Apuntes, Tarjetas, Mis dudas
// y, con la bandera lessonTranscript, Transcripción.
//
// Teléfono, tableta vertical y una ventana de computadora angosta con el menú lateral abierto. Una columna. El video
// queda fijo arriba y debajo va el panel con una barra de pestañas que se recorre de lado, Apuntes, Tarjetas, Mis
// dudas, Transcripción con su bandera, Cuestionario, Materiales y Temario. Con el teclado abierto o con poca altura el
// video deja de ser fijo (useVideoPinned), así lo que escribes y lo de arriba quedan a la vista.
//
// Practicar, desde Apuntes o desde Tarjetas, abre las tarjetas de la clase en el lugar de las pestañas (LessonPractice). El
// video se pausa y al salir sigue, si se estaba viendo. Las pestañas se quedan montadas y escondidas, así nada de lo escrito
// se pierde. Los atajos para mover el video sin soltar el teclado valen en toda la clase (useLessonShortcuts)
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
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link, useLocation } from 'react-router';
import { screenPath } from '@/app/screens';
import { SideNavSlotContext } from '@/app/layout/sideNavSlot';
import { ViewBarSlotContext } from '@/app/layout/viewBarSlot';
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
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { accessLaneText } from '@/i18n/lanes/access';
import { cn } from '@/ui/cn';
import { Tabs, type TabItem } from '../catalog/Tabs';
import { useSignedOut } from '../catalog/useSignedOut';
import { startReviewState } from '../review/reviewPreset';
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
import { OUTLINE_LIMITS } from '@/engines/outlineLimits';
import { defaultSetLessonSeen } from '../store/loaders';
import { LessonSeenButton, type SetLessonSeen } from './LessonSeenButton';
import { LessonPlayer } from '../video/LessonPlayer';
import { playerIsRunning, requestPlayer } from '../video/playerKeys';
import { useLessonClock } from '../video/useLessonClock';
import { createCardDraftMemory } from './cardDraftMemory';
import { useLeaveGuard } from '@/features/shared/useLeaveGuard';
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
  SessionEnded,
  UnitStepLink,
  type UnitStep,
} from './LessonPieces';
import { LessonSyllabusPanel, type NextUnitLink } from './LessonSyllabusPanel';
import { pendingDoubts, useDoubts } from './doubts';
import { createNoteDraftMemory } from './noteDraftMemory';
import { useDesktopLayout } from './useDesktopLayout';
import { useLessonShortcuts } from './useLessonShortcuts';
import { useVideoPinned } from './useVideoPinned';
import { useLessonSupport, type LessonSupportOptions } from './useLessonSupport';
import { useTuckUnder } from './useTuckUnder';
import './lesson.css';

// La transcripción, tras la bandera lessonTranscript, se pide solo al abrir su pestaña
const LessonTranscriptPanel = lazy(() =>
  import('./LessonTranscriptPanel').then((module) => ({ default: module.LessonTranscriptPanel })),
);

// Practicar trae el motor del repaso, que no hace falta para ver la clase
const LessonPractice = lazy(() =>
  import('./LessonPractice').then((module) => ({ default: module.LessonPractice })),
);

const text = contentLaneText.lesson;
const lane = lessonLaneText;
const practice = lessonStudyPanelText.practice;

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

/** Desde dónde se abrió Practicar. De eso depende lo que dice el botón para regresar */
type PracticeOrigin = 'notes' | 'cards';

/** Las pestañas del panel. En computadora el cuestionario y los materiales van debajo de la franja, no en pestañas */
type StudyTab = 'notes' | 'cards' | 'doubts' | 'transcript' | 'quiz' | 'materials' | 'syllabus';

/**
 * Las clases del panel. Las pestañas van en una barra en píldora con la elegida en blanco, como las del resto de la app
 * (src/ui/components/tabs.tsx). El color y la forma de cada pestaña están en lesson-tabs (lesson.css). Se conserva la
 * pieza del catálogo porque en el teléfono trae la pestaña elegida a la vista con un margen a cada lado donde asoma la
 * vecina, así se lee que hay más. Ahí la barra se recorre con el dedo y no pinta barra de desplazamiento. En computadora
 * sí se pinta si algún día no caben, porque con el ratón sería la única pista de la última. El margen de abajo del
 * desplazamiento (scroll-pb) es el alto del pie fijo de Tarjetas, así lo que recibe el foco no queda tapado por él
 */
const PANEL_TABS = {
  root: 'gap-4 lesson-wide:h-full lesson-wide:min-h-0 lesson-wide:gap-0',
  list: 'lesson-tabs mx-0 gap-0.5 rounded-full border-b-0 bg-muted p-1 lg:p-1 max-lg:[-ms-overflow-style:none] max-lg:[scrollbar-width:none] max-lg:[&::-webkit-scrollbar]:hidden lesson-wide:mx-3 lesson-wide:mt-3 lesson-wide:shrink-0',
  panel:
    'lesson-wide:min-h-0 lesson-wide:flex-1 lesson-wide:overflow-y-auto lesson-wide:px-4 lesson-wide:pt-4 lesson-wide:pb-3 lesson-wide:scroll-pb-20 lesson-wide:-outline-offset-2',
};

const PANEL_TABS_AWAY = { ...PANEL_TABS, root: cn(PANEL_TABS.root, 'hidden') };

/** Las proporciones de la maqueta. El panel de estudio nunca baja de 24 rem, donde los apuntes todavía se escriben bien */
const DESKTOP_COLUMNS =
  'lesson-wide:grid-cols-[minmax(0,1.75fr)_minmax(24rem,1fr)] lesson-wide:grid-rows-[auto_1fr] lesson-wide:gap-4';

/** Donde queda pegado lo fijo del panel de apuntes. En computadora el panel tiene su propio desplazamiento, y lo fijo
 * sube sobre su relleno de arriba (lg:pt-4 en PANEL_TABS), así lo que corre no asoma entre las pestañas y los botones */
const DESKTOP_STICKY = '-1rem';
/** Debajo de la barra de arriba y del video. El alto del video lo mide el espacio en la variable de CSS, y mientras no
 * se mide vale lo de un video 16 a 9 a todo el ancho */
const MOBILE_STICKY = 'calc(var(--spacing-app-bar) + var(--lesson-video-height, 56.25vw))';
/** Lo mismo junto al menú lateral, donde no hay barra fija arriba y el video se pega a la orilla de la ventana */
const SIDE_NAV_STICKY = 'var(--lesson-video-height, 56.25vw)';
/** Las mismas dos cuando el video no va fijo. Solo queda la barra de arriba, si la hay */
const MOBILE_STICKY_FREE = 'var(--spacing-app-bar)';
const SIDE_NAV_STICKY_FREE = '0px';

/** Los renglones de botones que corren por debajo del video fijo del teléfono, las pestañas y las vistas de Apuntes */
const TUCKED_ROWS = '.lesson-tabs, [data-notes-head]';

/**
 * Practicar las tarjetas en el panel. Pausa el video al abrir y lo sigue al cerrar, solo si aquí se pausó y nadie lo movió
 * mientras. Al cerrar, el foco regresa al botón que lo abrió
 */
function usePractice(
  videoRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLElement | null>,
) {
  const [from, setFrom] = useState<PracticeOrigin | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const paused = useRef(false);
  const open = useCallback(
    (origin: PracticeOrigin) => {
      const active = document.activeElement;
      opener.current =
        active instanceof HTMLButtonElement && panelRef.current?.contains(active) ? active : null;
      paused.current =
        playerIsRunning(videoRef.current) && requestPlayer(videoRef.current, 'toggle');
      setFrom(origin);
    },
    [videoRef, panelRef],
  );
  const close = useCallback(() => {
    if (paused.current && !playerIsRunning(videoRef.current)) {
      requestPlayer(videoRef.current, 'toggle');
    }
    paused.current = false;
    setFrom(null);
  }, [videoRef]);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && from === null) {
      const back = opener.current;
      const target =
        back?.isConnected === true && !(back instanceof HTMLButtonElement && back.disabled)
          ? back
          : panelRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      target?.focus();
    }
    wasOpen.current = from !== null;
  }, [from, panelRef]);
  return { from, open, close };
}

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

/**
 * En computadora, a qué altura de la página empieza el panel. Con eso su alto llega justo al pie de la ventana. No es una
 * medida fija porque un título de dos renglones o el aviso de sin conexión lo bajan, y los botones de Apuntes quedaban
 * fuera de la vista
 */
function usePanelTop(panelRef: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const panel = panelRef.current;
    if (!on || !panel || typeof ResizeObserver === 'undefined') return;
    const write = () => {
      const top = panel.getBoundingClientRect().top + window.scrollY;
      panel.style.setProperty('--lesson-panel-top', `${String(Math.round(top))}px`);
    };
    write();
    // Lo que lo mueve siempre cambia el alto de la página o el de la barra de la vista
    const observer = new ResizeObserver(write);
    observer.observe(document.body);
    const bar = document.querySelector('[data-view-bar]');
    if (bar) observer.observe(bar);
    return () => {
      observer.disconnect();
      panel.style.removeProperty('--lesson-panel-top');
    };
  }, [panelRef, on]);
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
  // Con la barra de la vista el encabezado entero va en ella y aquí no ocupa renglón
  const barred = useContext(ViewBarSlotContext) !== null;
  const clock = useLessonClock();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLDivElement | null>(null);
  const bandRef = useRef<HTMLDivElement | null>(null);
  const [part, setPart] = useState(1);
  const [tab, setTab] = useState<StudyTab>('notes');
  // La tarjeta a medias se queda mientras la clase esté abierta, aunque se cambie de pestaña
  const [cardDraft] = useState(createCardDraftMemory);
  // No se guarda en el navegador, así que antes de recargar o cerrar se pregunta
  useLeaveGuard(useSyncExternalStore(cardDraft.subscribe, cardDraft.hasText));
  const panelRef = useRef<HTMLElement | null>(null);
  const {
    from: practicing,
    open: openPractice,
    close: closePractice,
  } = usePractice(videoRef, panelRef);
  const practiceNotes = useCallback(() => {
    openPractice('notes');
  }, [openPractice]);
  const practiceCards = useCallback(() => {
    openPractice('cards');
  }, [openPractice]);
  const watching = page.canWatch;
  // Sin sesión en la nube el servidor no entrega el video. Se llega aquí con una clase de muestra, o con una comprada
  // que ya estaba abierta cuando la sesión se cerró, por ejemplo desde otro equipo
  const signedOut = useSignedOut();
  const transcriptOn = isFeatureEnabled('lessonTranscript');

  const context = useMemo<LessonContext>(
    () => ({
      lessonId: page.id,
      blockId: page.blockId,
      courseTitle: page.blockTitle,
      // El título de una clase llega a 160 caracteres y el de un apunte a 120. Entero, los apuntes de esa clase no abrían
      lessonTitle: page.title.slice(0, OUTLINE_LIMITS.maxTitleLength),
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

  // Mover el video sin salir de los apuntes. Si el reproductor no responde, la tecla sigue siendo del navegador
  useLessonShortcuts(
    {
      toggle: () => requestPlayer(videoRef.current, 'toggle'),
      back: () => requestPlayer(videoRef.current, 'back'),
      forward: () => requestPlayer(videoRef.current, 'forward'),
    },
    watching,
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
  usePanelTop(panelRef, watching && desktop);
  const pinned = useVideoPinned(videoRef, watching && !desktop);
  useTuckUnder(rootRef, TUCKED_ROWS, pinned && !desktop);
  const phoneSticky = besideNav
    ? pinned
      ? SIDE_NAV_STICKY
      : SIDE_NAV_STICKY_FREE
    : pinned
      ? MOBILE_STICKY
      : MOBILE_STICKY_FREE;

  // Lo que el alumno ya tenía de una clase que ya no tiene activa
  const { repos } = useDataApi();
  const session = useSession();
  const userId = session.status === 'ready' ? session.user.id : null;
  // La nota a medias no se pierde al cambiar de pestaña, al pasar a otra clase ni al cerrar la página
  const noteDraft = useMemo(() => createNoteDraftMemory(userId, page.id), [userId, page.id]);
  const pendingCount = pendingDoubts(useDoubts(userId), page.subjectSlug).length;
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

  // Al marcar como vista la última clase abierta de la unidad se dice qué sigue. La unidad que viene si está abierta, y si
  // no, repasar. Solo en esta visita, así al volver a una clase ya vista no aparece nada de más
  const unitStep = useMemo<UnitStep | null>(() => {
    if (seenOverride !== true || nextOpenLesson(page.syllabus)) return null;
    const unit = page.nextUnit;
    if (!unit?.firstOpen) {
      return {
        label: lane.afterUnit.review,
        name: lane.afterUnit.review,
        href: screenPath('review'),
        state: startReviewState(),
        announce: lane.afterUnit.announceReview,
      };
    }
    return {
      label: lane.afterUnit.nextUnit,
      name: lane.afterUnit.nextUnitName(unit.title),
      href: lessonPath(unit.firstOpen.id),
      announce: lane.afterUnit.announceUnit(unit.title),
    };
  }, [seenOverride, page.syllabus, page.nextUnit]);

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
            stickyBase={desktop ? DESKTOP_STICKY : phoneSticky}
            layout={desktop ? 'rail' : 'bar'}
            target={doubtTarget}
            support={support}
            memory={noteDraft}
            shortcuts={practicing === null}
            onPractice={practiceNotes}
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
          <LessonCardsPanel
            session={ready}
            context={context}
            memory={cardDraft}
            onPractice={practiceCards}
          />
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
    <LessonCourseAside
      syllabus={syllabus}
      courseTitle={page.blockTitle}
      nextUnit={nextUnit}
      reviewLink={!desktop}
    />
  );
  // Una clase de muestra se ve sin comprarla, pero sus materiales son de quien la tiene
  const files = page.hasAccess ? <LessonMaterials lessonId={page.id} {...materials} /> : null;

  const tabs: TabItem<StudyTab>[] = [
    { id: 'notes', label: lane.tabs.notes, panel: notes },
    { id: 'cards', label: lane.tabs.cards, panel: cards },
    {
      id: 'doubts',
      label: lane.tabs.doubts,
      panel: doubts,
      // Las del curso que faltan por mandar, las mismas que cuenta el botón del panel
      badge: pendingCount > 0 ? pendingCount.toLocaleString('es-MX') : undefined,
    },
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
      // El marco le da a la clase más ancho que a las demás pantallas (AppShell y ViewBar)
      data-lesson-frame={desktop ? '' : undefined}
      className="flex w-full min-w-0 flex-col"
    >
      <LessonHeader
        page={page}
        unitStep={unitStep}
        tools={
          session.status === 'ready' ? (
            <div className="contents">
              {page.canMarkSeen ? (
                <LessonSeenButton
                  lessonId={page.id}
                  seen={seenMarked}
                  onChange={setSeenOverride}
                  setSeen={setLessonSeen}
                />
              ) : null}
              {unitStep ? <UnitStepLink step={unitStep} /> : null}
              <PomodoroChip session={session} />
            </div>
          ) : undefined
        }
      />
      {session.status === 'ready' ? (
        <div className={cn('empty:hidden', barred ? 'mb-3' : 'mt-3')}>
          <PomodoroNotice session={session} />
        </div>
      ) : null}
      <div
        ref={bandRef}
        className={cn(
          'lesson-band mt-3 scroll-mt-16',
          barred ? 'lesson-wide:mt-0' : 'lesson-wide:mt-5',
        )}
      >
        {/* En computadora son tres piezas de una sola rejilla. El video y el panel uno junto al otro, y debajo del video lo
            demás. En el teléfono van en columna y lo de abajo no se monta, vive en las pestañas */}
        <div className={cn('relative flex flex-col gap-3 lesson-wide:grid', DESKTOP_COLUMNS)}>
          <div
            ref={videoRef}
            // La transcripción mide dónde termina el video fijo para saber qué renglón queda a la vista
            data-lesson-video=""
            // En el teléfono el video queda fijo debajo de la barra de arriba, sobre el fondo de la página, y junto al
            // menú lateral, donde no hay esa barra, en la orilla de la ventana.
            // En computadora el reproductor y sus avisos van dentro de un borde, sin franja de color (pedido de Ricardo
            // del 17 de diciembre de 2026)
            className={cn(
              // Sin lugar para las barras y unos renglones, por el teclado o por poca altura, se va con la página. Suelto
              // lleva su propia capa, para que el botón de pantalla completa del reproductor pase por debajo de la barra
              // de arriba y no le tape sus botones
              pinned ? 'sticky top-app-bar z-20 lg:top-0' : 'relative z-0',
              '-mx-5 scroll-mt-16 bg-canvas px-5 py-2 lesson-wide:relative lesson-wide:top-auto lesson-wide:z-auto lesson-wide:col-start-1 lesson-wide:row-start-1 lesson-wide:mx-0 lesson-wide:min-w-0 lesson-wide:rounded-2xl lesson-wide:border lesson-wide:border-line lesson-wide:bg-surface lesson-wide:p-3',
            )}
          >
            <div className="relative">
              {signedOut && page.isFreeSample && !page.hasAccess ? (
                <SampleSignedOut page={page} />
              ) : signedOut ? (
                <SessionEnded page={page} />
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
            ref={panelRef}
            aria-label={lane.panelLabel}
            // En computadora mide lo que el video con lo que va debajo, y nunca menos de lo que ocupan los apuntes sin
            // desplazarse. Lo de adentro va fuera del flujo para que unos apuntes largos no estiren la página
            className="min-w-0 lesson-wide:relative lesson-wide:col-start-2 lesson-wide:row-span-2 lesson-wide:row-start-1 lesson-wide:min-h-[33rem]"
          >
            <div className="lesson-wide:absolute lesson-wide:inset-0">
              {/* Cierra al pie de la ventana (usePanelTop) y acompaña al bajar, así sus pestañas y sus botones quedan a la mano */}
              <div className="lesson-wide:sticky lesson-wide:top-4 lesson-wide:flex lesson-wide:h-full lesson-wide:max-h-[max(33rem,calc(100dvh-var(--lesson-panel-top,5.5rem)-1rem))] lesson-wide:flex-col lesson-wide:overflow-hidden lesson-wide:rounded-2xl lesson-wide:border lesson-wide:border-line lesson-wide:bg-surface">
                <Tabs
                  label={desktop ? lane.panelLabel : lane.sectionsLabel}
                  idPrefix={desktop ? 'clase-panel' : 'clase-secciones'}
                  tabs={tabs}
                  active={tab}
                  onChange={setTab}
                  // Mientras se practica siguen montadas, así lo escrito y el lugar del editor no se pierden
                  classNames={practicing === null ? PANEL_TABS : PANEL_TABS_AWAY}
                />
                {practicing === null ? null : (
                  <WithSession>
                    {(ready) => (
                      <Suspense
                        fallback={
                          <div className="lesson-wide:p-4">
                            <LoadingState label={practice.loading} />
                          </div>
                        }
                      >
                        <LessonPractice
                          session={ready}
                          context={context}
                          backLabel={
                            practicing === 'notes' ? practice.backToNotes : practice.backToCards
                          }
                          onClose={closePractice}
                          {...(toolsOptions ? { toolsOptions } : {})}
                        />
                      </Suspense>
                    )}
                  </WithSession>
                )}
              </div>
            </div>
          </aside>
          {desktop ? (
            // Las dos columnas dependen de lo que mide el video y no la ventana, porque el menú lateral le quita ancho.
            // Con menos de 42 rem los nombres de los archivos se partían en tres renglones, así que van una sobre otra
            <div className="@container col-start-1 row-start-2 min-w-0">
              <div
                className={cn(
                  // Las dos columnas cierran a la misma altura que el panel de al lado
                  'grid h-full grid-cols-1 gap-4',
                  // Sin cuestionario ni materiales el temario ocupa todo el ancho
                  noQuiz && !files
                    ? null
                    : '@min-[42rem]:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]',
                )}
              >
                {noQuiz && !files ? null : (
                  <div className="flex min-w-0 flex-col gap-4">
                    {quiz}
                    {files}
                  </div>
                )}
                {courseAside}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
