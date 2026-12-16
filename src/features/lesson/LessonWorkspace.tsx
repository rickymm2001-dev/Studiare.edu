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
import type { LoadLessonQuizzes } from '@/features/quiz/loaders';
import { contentLaneText } from '@/i18n/lanes/content';
import { lessonLaneText } from '@/i18n/lanes/lesson';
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
import { LessonDoubtCard } from '../support/LessonDoubtCard';
import { useLessonClock } from '../video/useLessonClock';
import { LessonCardsPanel } from './LessonCardsPanel';
import { LessonNotesPanel } from './LessonNotesPanel';
import {
  DeviceBlocked,
  LessonBackLinks,
  LessonCrumbs,
  LessonHeader,
  LessonPurchase,
  NoAccessIntro,
} from './LessonPieces';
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
type StudyTab = 'notes' | 'cards' | 'transcript' | 'quiz' | 'materials';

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
}: {
  lessonId: string;
  part: number;
  onPartChange: (part: number) => void;
}) {
  return (
    <section aria-label={text.regionPlayer} className="flex flex-col gap-3">
      <LessonPlayer
        lessonId={lessonId}
        part={part}
        onPartChange={onPartChange}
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
  loadQuizzes,
  moment = null,
  toolsOptions,
}: LessonWorkspaceProps) {
  const desktop = useDesktopLayout();
  const clock = useLessonClock();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLDivElement | null>(null);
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
  const quizProps = {
    lessonId: page.id,
    lessonContext: context,
    ...(loadQuizzes ? { loadQuizzes } : {}),
  };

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

  if (!watching) {
    return (
      <div ref={rootRef} className="flex w-full min-w-0 flex-col">
        <LessonCrumbs page={page} />
        <LessonHeader page={page} className="mt-1 lg:mt-3" />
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

  const quiz = <LessonQuizSlot {...quizProps} />;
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
        ]),
  ];

  return (
    <div ref={rootRef} className="flex w-full min-w-0 flex-col">
      <LessonCrumbs page={page} />
      <LessonHeader page={page} className="mt-1 lg:mt-3" />
      <div className="lesson-band mt-4 lg:mt-[1.625rem] lg:py-[2.125rem]">
        <div aria-hidden className="lesson-band__bg hidden lg:block" />
        {/* El video y el panel, uno junto al otro en computadora. El panel mide 420 px, como en la lámina */}
        <div className="relative flex flex-col gap-3 lg:-mx-1 lg:grid lg:grid-cols-[minmax(0,1fr)_26.25rem] lg:gap-0">
          <div
            ref={videoRef}
            // La transcripción mide dónde termina el video fijo para saber qué renglón queda a la vista
            data-lesson-video=""
            // En el teléfono el video queda fijo debajo de la barra de arriba, y en computadora corre con la página
            className="sticky top-[calc(3rem+1px)] z-20 -mx-5 bg-canvas px-5 py-1 lg:static lg:z-auto lg:mx-0 lg:min-w-0 lg:bg-surface lg:px-0 lg:py-0"
          >
            <PlayerRegion lessonId={page.id} part={part} onPartChange={onPartChange} />
          </div>
          <aside
            aria-label={lane.panelLabel}
            // En computadora mide lo que el video, y nunca menos de lo que ocupan los apuntes sin desplazarse
            className="min-w-0 lg:relative lg:min-h-[28rem] lg:overflow-hidden lg:rounded-r-lg lg:border lg:border-primary lg:bg-surface"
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
        <div className="mt-6 flex max-w-[50.5rem] flex-col gap-[1.125rem]">
          {quiz}
          {files}
        </div>
      ) : null}
    </div>
  );
}
