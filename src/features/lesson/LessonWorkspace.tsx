// El espacio de la clase (Clase como centro, docs/CLASE_COMO_CENTRO.md). Reúne el video, el temario, los apuntes, las
// tarjetas y el cuestionario de una clase.
//
// Computadora (lg en adelante). Rejilla de dos columnas. A la izquierda, de arriba abajo, migas, reproductor, título
// con duración y vencimiento, cuestionario, materiales y navegación. A la derecha un panel fijo, con su propio
// desplazamiento, con las pestañas Temario, Apuntes y Tarjetas.
//
// Teléfono y tableta vertical. El video queda fijo arriba y debajo va una barra de pestañas que se recorre de lado,
// Clase, Apuntes, Tarjetas, Cuestionario y Temario. Con la bandera lessonTranscript las dos maquetas suman la pestaña
// Transcripción, que se carga aparte (LessonTranscriptPanel).
//
// Solo se monta una de las dos maquetas, así nada existe dos veces. El reproductor queda siempre en el mismo lugar del
// árbol y va memoizado, de modo que cambiar de pestaña no lo recarga. El tiempo del video nunca pasa por el estado
// de esta pantalla, vive en el reloj (useLessonClock)
//
// Sin acceso a la clase no se monta el reproductor. Se conserva lo que ya había (comprar la clase, el bloque o la
// materia) y el panel muestra solo el temario con candados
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
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { useSession } from '@/app/session';
import { isFeatureEnabled } from '@/config/featureFlags';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import { findLessonStudy, type LessonContext } from '@/data/usecases/lessonStudy';
import type { LessonMoment } from '@/engines/lessonMoments';
import { longDate } from '@/features/billing/planState';
import type { LoadLessonQuizzes } from '@/features/quiz/loaders';
import { contentLaneText } from '@/i18n/lanes/content';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { Tabs, type TabItem } from '../catalog/Tabs';
import type { ReadySession } from '../shared/RequireSession';
import { ToolsGate } from '../shared/ToolsGate';
import type { UseToolsAccessOptions } from '../shared/useToolsAccess';
import { LessonMaterials, type LessonMaterialsProps } from '../store/LessonMaterials';
import { LessonQuizSlot } from '../store/LessonQuizSlot';
import type { LessonPage } from '../store/lessonView';
import { LessonPlayer } from '../video/LessonPlayer';
import { useLessonClock } from '../video/useLessonClock';
import { LessonCardsPanel } from './LessonCardsPanel';
import { LessonNotesPanel } from './LessonNotesPanel';
import { LessonCrumbs, LessonNav, NoAccess } from './LessonPieces';
import { LessonSyllabusPanel } from './LessonSyllabusPanel';
import { useDesktopLayout } from './useDesktopLayout';

// La transcripción, tras la bandera lessonTranscript, se pide solo al abrir su pestaña
const LessonTranscriptPanel = lazy(() =>
  import('./LessonTranscriptPanel').then((module) => ({ default: module.LessonTranscriptPanel })),
);

const text = contentLaneText.lesson;
const store = contentLaneText.store;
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

type PanelTab = 'syllabus' | 'notes' | 'cards' | 'transcript';
type SectionTab = 'lesson' | 'notes' | 'cards' | 'quiz' | 'syllabus' | 'transcript';

/** Donde queda pegado lo fijo del panel de apuntes. Cero en el panel de computadora, que tiene su propio desplazamiento */
const DESKTOP_STICKY = '0px';
/** Debajo de la barra de arriba y del video. El alto del video lo mide el espacio en la variable de CSS, y mientras no
 * se mide vale lo de un video 16 a 9 a todo el ancho */
const MOBILE_STICKY = 'calc(3rem + 1px + var(--lesson-video-height, 56.25vw))';

/** Mide el alto de lo que va fijo arriba en el teléfono y lo deja en una variable de CSS de la raíz, sin pasar por React */
function useVideoHeight(videoRef: RefObject<HTMLElement | null>, rootRef: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const video = videoRef.current;
    const root = rootRef.current;
    if (!on || !video || !root || typeof ResizeObserver === 'undefined') return;
    const write = () => {
      root.style.setProperty('--lesson-video-height', `${Math.round(video.getBoundingClientRect().height)}px`);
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
  isSample,
}: {
  lessonId: string;
  part: number;
  onPartChange: (part: number) => void;
  isSample: boolean;
}) {
  return (
    <section aria-label={text.regionPlayer} className="flex flex-col gap-3">
      {isSample ? <p className="text-sm text-fg-muted">{text.sampleNotice}</p> : null}
      <LessonPlayer
        lessonId={lessonId}
        part={part}
        onPartChange={onPartChange}
        className="sm:mx-auto sm:w-full sm:max-w-[calc(40dvh*16/9)] lg:max-w-none"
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
  loadQuizzes,
  moment = null,
  toolsOptions,
}: LessonWorkspaceProps) {
  const desktop = useDesktopLayout();
  const clock = useLessonClock();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLDivElement | null>(null);
  const [part, setPart] = useState(1);
  const [panelTab, setPanelTab] = useState<PanelTab>('syllabus');
  const [sectionTab, setSectionTab] = useState<SectionTab>('lesson');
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
  const quizProps = { lessonId: page.id, lessonContext: context, ...(loadQuizzes ? { loadQuizzes } : {}) };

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

  const syllabus = (
    <LessonSyllabusPanel
      courseTitle={page.blockTitle}
      syllabus={page.syllabus}
      existing={existing ?? null}
    />
  );

  const notes = (stickyBase: string) => (
    <WithSession>
      {(ready) => (
        <ToolsGate
          userId={ready.user.id}
          tool="apuntes"
          {...(toolsOptions ? { options: toolsOptions } : {})}
        >
          <LessonNotesPanel userId={ready.user.id} context={context} stickyBase={stickyBase} />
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

  const header = (withDescription: boolean) => (
    <>
      <ScreenHeader
        title={page.title}
        {...(withDescription && page.description ? { description: page.description } : {})}
        badges={page.isFreeSample ? <Badge variant="info">{store.sample}</Badge> : null}
      />
      {withDescription ? <Facts page={page} /> : null}
    </>
  );

  const player = watching ? (
    <div
      ref={videoRef}
      // La transcripción mide dónde termina el video fijo para saber qué renglón queda a la vista
      data-lesson-video=""
      // En el teléfono el video queda fijo debajo de la barra de arriba, y en computadora corre con la página
      className="sticky top-[calc(3rem+1px)] z-20 -mx-5 bg-canvas px-5 py-1 lg:static lg:z-auto lg:mx-0 lg:px-0 lg:py-0"
    >
      <PlayerRegion
        lessonId={page.id}
        part={part}
        onPartChange={onPartChange}
        isSample={!page.hasAccess}
      />
    </div>
  ) : null;

  if (desktop) {
    const tabs: TabItem<PanelTab>[] = [
      { id: 'syllabus', label: lane.tabs.syllabus, panel: syllabus },
      { id: 'notes', label: lane.tabs.notes, panel: notes(DESKTOP_STICKY) },
      { id: 'cards', label: lane.tabs.cards, panel: cards },
      ...(transcriptOn
        ? [{ id: 'transcript' as const, label: lane.tabs.transcript, panel: transcript }]
        : []),
    ];
    return (
      <div
        ref={rootRef}
        className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_24rem] items-start gap-6"
      >
        <div className="flex min-w-0 flex-col gap-4">
          <LessonCrumbs page={page} />
          {player}
          {header(true)}
          {watching ? (
            <>
              <LessonQuizSlot {...quizProps} />
              {page.hasAccess ? <LessonMaterials lessonId={page.id} {...materials} /> : null}
            </>
          ) : (
            <NoAccess page={page} />
          )}
          <LessonNav page={page} />
        </div>
        <aside
          aria-label={lane.panelLabel}
          className="sticky top-topbar flex h-[calc(100dvh-var(--spacing-topbar)-1rem)] min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-surface"
        >
          {watching ? (
            <Tabs
              label={lane.panelLabel}
              idPrefix="clase-panel"
              tabs={tabs}
              active={panelTab}
              onChange={setPanelTab}
              classNames={{
                root: 'h-full min-h-0 gap-0',
                list: 'shrink-0 px-3 lg:px-3',
                panel: 'min-h-0 flex-1 overflow-y-auto p-4',
              }}
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto p-4">{syllabus}</div>
          )}
        </aside>
      </div>
    );
  }

  const sectionTabs: TabItem<SectionTab>[] = [
    {
      id: 'lesson',
      label: lane.tabs.lesson,
      panel: (
        <>
          <Facts page={page} withDescription />
          {page.hasAccess && watching ? <LessonMaterials lessonId={page.id} {...materials} /> : null}
          <LessonNav page={page} />
        </>
      ),
    },
    { id: 'notes', label: lane.tabs.notes, panel: notes(MOBILE_STICKY) },
    { id: 'cards', label: lane.tabs.cards, panel: cards },
    { id: 'quiz', label: lane.tabs.quiz, panel: <LessonQuizSlot {...quizProps} /> },
    { id: 'syllabus', label: lane.tabs.syllabus, panel: syllabus },
    ...(transcriptOn
      ? [{ id: 'transcript' as const, label: lane.tabs.transcript, panel: transcript }]
      : []),
  ];
  return (
    <div ref={rootRef} className="flex w-full min-w-0 flex-col gap-4">
      <LessonCrumbs page={page} />
      {player}
      {header(!watching)}
      {watching ? (
        <Tabs
          label={lane.sectionsLabel}
          idPrefix="clase-secciones"
          tabs={sectionTabs}
          active={sectionTab}
          onChange={setSectionTab}
          classNames={{ root: 'gap-4' }}
        />
      ) : (
        <>
          <NoAccess page={page} />
          {syllabus}
          <LessonNav page={page} />
        </>
      )}
    </div>
  );
}

/** La descripción, la duración y el vencimiento, juntos */
function Facts({ page, withDescription = false }: { page: LessonPage; withDescription?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      {withDescription && page.description ? <p className="text-fg">{page.description}</p> : null}
      {page.durationSeconds !== null ? (
        <p className="text-sm text-fg-muted">{store.duration(page.durationSeconds)}</p>
      ) : null}
      {page.canWatch && page.endsAt ? (
        <p className="text-sm text-fg-muted">{text.accessUntil(longDate(page.endsAt))}</p>
      ) : null}
    </div>
  );
}
