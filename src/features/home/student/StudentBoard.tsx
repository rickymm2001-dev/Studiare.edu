// El Inicio del alumno de pregrado con los patrones de Administración y del Panel del instructor (pedido de Ricardo del
// 16 de diciembre de 2026). Arriba una franja con cuatro cifras, luego tres tarjetas como las de Administración
// (Continuar, Tu repaso de hoy y Modo enfoque), las herramientas en una fila de accesos y abajo los paneles que se
// abren en su lugar (Lo que sigue, Mis cursos, Recomendados y Tu año de estudio). Cada bloque carga, se vacía y falla
// por su cuenta, así que un fallo de la nube no tumba la pantalla. Nada aquí pronostica calificaciones.
// Si un acceso vence en 30 días o menos, un renglón lo dice arriba, a la vista sin abrir ningún panel
import {
  ArrowRight,
  BookOpenCheck,
  CalendarClock,
  CalendarDays,
  ChartLine,
  ClipboardList,
  FileUp,
  CalendarCheck,
  Check,
  Layers,
  LibraryBig,
  ListChecks,
  NotebookPen,
  Sparkles,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { createContext, use, useId, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import type { MyCourseLessonsResult } from '@/data/catalog/myCourses';
import { nextUp, type NextUpCards, type NextUpRow } from '@/engines/nextUp';
import { CourseCard, CourseCardSkeleton } from '@/features/catalog/CourseCard';
import {
  defaultLoadAccess,
  defaultLoadCatalog,
  defaultLoadCourseLessons,
  type LoadAccess,
  type LoadCatalog,
  type LoadCourseLessons,
} from '@/features/store/loaders';
import { EXPIRY_WARNING_DAYS } from '@/features/store/expiry';
import { catalogLessonTotals } from '@/features/store/myCoursesView';
import { catalogPath, coursePath, lessonPath, myCoursesPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { useResolvedSubjects } from '@/features/store/useResolvedSubjects';
import { useStoreData } from '@/features/store/useStoreData';
import { t } from '@/i18n/es-MX';
import { landingLaneText } from '@/i18n/lanes/landing';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { BoardCard } from '@/features/admin/board/BoardCard';
import { PanelBoard, type BoardPanel } from '@/features/shared/panels/PanelBoard';
import { ProgressBar } from '@/ui/components/progress-bar';
import { Skeleton } from '@/ui/components/skeleton';
import { CalibratingNote, EmptyState, ErrorState } from '@/ui/states/states';
import {
  continueView,
  expiriesOf,
  flattenLessons,
  HOME_COURSES_LIMIT,
  homeCourses,
  recommendedCourses,
  soonestExpiry,
  type SoonestExpiry,
} from './boardModel';
import { PlayMark } from '@/ui/components/play-mark';
import { lessonsWatchedSince } from './weekStudy';

const text = t.lanes.homeStudent;
const accessPaths = t.lanes.access.paths;

/** Las cifras de estudio que el Inicio saca de la bitácora, para los indicadores de arriba */
export interface StudyStats {
  /** Días de esta semana, desde el lunes, con algo de estudio */
  activeDays: number;
  /** Hoy ya hay estudio registrado */
  studiedToday: boolean;
  /** Minutos de estudio desde el lunes. Son de repasos, simuladores y Pomodoro, los que trae la bitácora */
  weekMinutes: number;
  /**
   * Cuándo empezó la semana de estudio, el lunes a las 4 a. m. del alumno, en milisegundos. Desde ahí se cuentan las
   * clases con reproducción, que salen de los cursos
   */
  weekStartsAt: number;
  /** Cuestionarios distintos enviados desde el lunes en este dispositivo */
  weekQuizzes: number;
  cardsActive: number;
  cardsUpToDate: number;
  cardsDue: number;
}

export interface StudentBoardProps {
  /** Las tarjetas que tocan hoy, del Inicio */
  dueCards: number;
  /** null si todavía no se puede pronosticar */
  cards: NextUpCards | null;
  /** Días de estudio, minutos y tarjetas al día. Las clases vistas salen de los cursos */
  stats: StudyStats;
  /** El Pomodoro compacto, ya armado por el Inicio con la sesión */
  focusTimer?: ReactNode;
  /** El mapa de actividad, plegado al final */
  heatmap: ReactNode;
  loadCourseLessons?: LoadCourseLessons;
  loadCatalog?: LoadCatalog;
  loadAccess?: LoadAccess;
  /** La última clase que abrió el alumno en este navegador, para que Continuar vuelva a ella */
  lastLessonId?: string | null;
  now?: () => Date;
}

/** Lo que dice la carga de los cursos del alumno, ya sin las ramas de error de la nube */
type CoursesView =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'device' }
  | { status: 'signedOut' }
  | { status: 'ok'; courses: Extract<MyCourseLessonsResult, { ok: true }>['courses'] };

export function StudentBoard({
  dueCards,
  cards,
  stats,
  focusTimer = null,
  heatmap,
  loadCourseLessons = defaultLoadCourseLessons,
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  lastLessonId = null,
  now = () => new Date(),
}: StudentBoardProps) {
  const { state: loaded, retry: retryCourses } = useLoaded(loadCourseLessons);
  const { state: store, retry: retryStore } = useStoreData(loadCatalog, loadAccess);
  const current = now();

  const view: CoursesView = useMemo(() => {
    if (loaded.status !== 'ready') return { status: loaded.status };
    if (loaded.value.ok) return { status: 'ok', courses: loaded.value.courses };
    if (loaded.value.reason === 'device') return { status: 'device' };
    if (loaded.value.reason === 'unauthorized') return { status: 'signedOut' };
    return { status: 'error' };
  }, [loaded]);

  const serverSubjects = useMemo(() => (view.status === 'ok' ? view.courses.subjects : []), [view]);
  // El avance del servidor, completado con lo que guardó este dispositivo
  const subjects = useResolvedSubjects(serverSubjects);
  const where = useMemo(() => continueView(subjects, lastLessonId), [subjects, lastLessonId]);
  // Un renglón por curso, con el mismo porcentaje de Mis cursos. El catálogo dice cuántas clases tiene cada curso
  const totals = useMemo(
    () => catalogLessonTotals(store.status === 'ready' ? store.value.catalog : null),
    [store],
  );
  const courses = useMemo(
    () => homeCourses(subjects, where.kind === 'lesson' ? where.subject.id : null, totals),
    [subjects, where, totals],
  );
  const rows = useMemo(
    () =>
      nextUp({
        lessons: flattenLessons(subjects),
        currentLessonId: where.kind === 'lesson' ? where.lesson.id : null,
        currentBlockTitle: where.kind === 'lesson' ? where.block.title : null,
        cards,
        expiries: expiriesOf(subjects, current),
        warningDays: EXPIRY_WARNING_DAYS,
      }),
    // La hora cambia en cada render, pero los días solo importan al cargar los cursos
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el reloj cambia en cada pintura y no debe recalcular
    [subjects, where, cards],
  );
  const picks = useMemo(
    () =>
      store.status === 'ready'
        ? recommendedCourses(store.value.catalog, subjects, store.value.access, current)
        : [],
    // El reloj cambia en cada render y no debe recalcular las recomendaciones
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el reloj cambia en cada pintura y no debe recalcular
    [store, subjects],
  );
  const expiringSoon = useMemo(
    () => soonestExpiry(subjects, current, EXPIRY_WARNING_DAYS),
    // El reloj cambia en cada render, pero los días solo importan al cargar los cursos
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el reloj cambia en cada pintura y no debe recalcular
    [subjects],
  );
  // Las clases con reproducción esta semana, para sumarlas a «Estudio esta semana». null mientras no hay cursos
  const weekLessons = useMemo(
    () => (view.status === 'ok' ? lessonsWatchedSince(subjects, stats.weekStartsAt) : null),
    [view.status, subjects, stats.weekStartsAt],
  );
  const lessonTotals = useMemo(() => {
    let seen = 0;
    let total = 0;
    for (const course of courses) {
      seen += course.seen;
      total += course.total;
    }
    return { seen, total };
  }, [courses]);
  // La página de cada curso, para que el aviso de vencimiento lleve a la suya
  const courseSlugs = useMemo(
    () => new Map(subjects.map((subject) => [subject.title, subject.slug])),
    [subjects],
  );

  const data: BoardData = {
    view,
    rows,
    courses,
    courseSlugs,
    retryCourses,
    store,
    picks,
    retryStore,
    heatmap,
  };
  const panelText = text.panels;
  const nextLesson = rows.find((row) => row.kind === 'nextLesson');
  const expiring = rows.find((row) => row.kind === 'expiring');
  const panels: BoardPanel[] = [
    {
      id: PANEL_IDS.next,
      title: panelText.next.title,
      hint: panelText.next.hint,
      icon: ListChecks,
      status:
        expiring?.kind === 'expiring'
          ? text.next.expiring(expiring.title, expiring.days)
          : nextLesson?.kind === 'nextLesson'
            ? panelText.next.status(nextLesson.title)
            : null,
      alert: expiring !== undefined,
      Content: NextUpPanel,
    },
    {
      id: PANEL_IDS.courses,
      title: panelText.courses.title,
      hint: panelText.courses.hint,
      icon: BookOpenCheck,
      status:
        view.status === 'ok' && courses.length > 0
          ? panelText.courses.status(courses.length, lessonTotals.seen, lessonTotals.total)
          : null,
      Content: CoursesPanel,
    },
  ];
  // Sin cuenta de la nube no hay catálogo que ofrecer, y el panel no aparece
  if (!(view.status === 'signedOut' && store.status !== 'loading')) {
    panels.push({
      id: PANEL_IDS.recommended,
      title: panelText.recommended.title,
      hint: panelText.recommended.hint,
      icon: Sparkles,
      status: picks.length > 0 ? panelText.recommended.status(picks.length) : null,
      Content: RecommendedPanel,
    });
  }
  panels.push({
    id: PANEL_IDS.year,
    title: panelText.year.title,
    hint: panelText.year.hint,
    icon: CalendarDays,
    Content: YearPanel,
  });

  return (
    <BoardContext value={data}>
      <div className="flex min-w-0 flex-col gap-4">
        <Indicators
          stats={stats}
          lessons={view.status === 'ok' ? lessonTotals : null}
          weekLessons={weekLessons ?? 0}
        />
        {expiringSoon ? <ExpiryNote expiry={expiringSoon} /> : null}
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12">
          <ContinueBlock
            view={view}
            where={where}
            retry={retryCourses}
            after={nextLesson ?? null}
            blockRow={rows.find((row) => row.kind === 'blockProgress') ?? null}
            className="lg:col-span-6"
          />
          <TodayReview dueCards={dueCards} className="lg:col-span-3" />
          {focusTimer ? <div className="flex min-w-0 lg:col-span-3">{focusTimer}</div> : null}
        </div>
        <ToolKit />
        <PanelBoard label={panelText.label} panels={panels} />
      </div>
    </BoardContext>
  );
}

/** Las direcciones de los paneles, después de #. No cambian, porque los enlaces apuntan aquí */
const PANEL_IDS = {
  next: 'lo-que-sigue',
  courses: 'mis-cursos',
  recommended: 'recomendados',
  year: 'tu-ano',
} as const;

/** Lo que los paneles leen. Los paneles no reciben props, así que lo toman de aquí */
interface BoardData {
  view: CoursesView;
  rows: NextUpRow[];
  courses: ReturnType<typeof homeCourses>;
  /** La dirección de la página de cada curso, por su título */
  courseSlugs: ReadonlyMap<string, string>;
  retryCourses: () => void;
  store: ReturnType<typeof useStoreData>['state'];
  picks: ReturnType<typeof recommendedCourses>;
  retryStore: () => void;
  heatmap: ReactNode;
}

const BoardContext = createContext<BoardData | null>(null);

function useBoard(): BoardData {
  const data = use(BoardContext);
  if (!data) throw new Error('El panel va dentro del tablero del alumno');
  return data;
}

// ---------------------------------------------------------------------------------------------------
// Las cuatro cifras, en una franja
// ---------------------------------------------------------------------------------------------------

/**
 * El aviso de «vence pronto», en un renglón. Dice el curso que vence primero y lleva a su página. Si hay más por
 * vencer lo dice y lleva a Mis cursos, donde está la fecha de cada uno
 */
function ExpiryNote({ expiry }: { expiry: SoonestExpiry }) {
  const copy = text.expiryNote;
  return (
    <p
      role="note"
      className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-warning-soft px-3 py-2 text-sm text-fg"
    >
      <CalendarClock aria-hidden className="size-4 shrink-0 text-warning" />
      <span>{text.next.expiring(expiry.title, expiry.days)}.</span>
      <span>{text.next.expiringBuyAgain}.</span>
      {expiry.others > 0 ? <span>{copy.more(expiry.others)}</span> : null}
      {expiry.others > 0 ? (
        <Link to={myCoursesPath} className="font-semibold underline underline-offset-4">
          {copy.seeMine}
        </Link>
      ) : (
        <Link
          to={coursePath(expiry.slug)}
          aria-label={copy.seeCourseFor(expiry.title)}
          className="font-semibold underline underline-offset-4"
        >
          {copy.seeCourse}
        </Link>
      )}
    </p>
  );
}

function Indicators({
  stats,
  lessons,
  weekLessons,
}: {
  stats: StudyStats;
  /** null mientras cargan los cursos o si no hay nube */
  lessons: { seen: number; total: number } | null;
  /** Clases con reproducción desde el lunes. 0 mientras cargan los cursos o si no hay nube */
  weekLessons: number;
}) {
  const id = useId();
  const copy = text.indicators;
  const lessonsReady = lessons !== null && lessons.total > 0;
  // «Estudio esta semana». Los minutos son los de la bitácora. Las clases y los cuestionarios de la semana se suman en
  // la frase de abajo, porque de ellos no se sabe cuántos minutos fueron (hallazgo B24)
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="sr-only">
        {copy.title}
      </h2>
      <ul className="m-0 grid list-none grid-cols-2 overflow-hidden rounded-[1.1rem] border border-line bg-surface p-0 lg:grid-cols-4">
        <Figure
          icon={CalendarCheck}
          label={copy.days}
          value={copy.daysValue(stats.activeDays)}
          hint={stats.studiedToday ? copy.daysToday : copy.daysPending}
        />
        <Figure
          icon={Timer}
          label={copy.focus}
          value={copy.focusValue(stats.weekMinutes)}
          hint={
            weekLessons + stats.weekQuizzes > 0
              ? copy.focusHintWith(weekLessons, stats.weekQuizzes)
              : copy.focusHint
          }
        />
        <Figure
          icon={BookOpenCheck}
          label={copy.lessons}
          value={lessonsReady ? copy.lessonsValue(lessons.seen, lessons.total) : '0'}
          hint={
            lessonsReady
              ? copy.lessonsHint(Math.round((lessons.seen / lessons.total) * 100))
              : copy.lessonsEmpty
          }
        />
        <Figure
          icon={Layers}
          label={copy.cards}
          value={copy.cardsValue(stats.cardsUpToDate, stats.cardsActive)}
          hint={stats.cardsActive === 0 ? copy.cardsEmpty : copy.cardsHint(stats.cardsDue)}
        />
      </ul>
    </section>
  );
}

function Figure({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <li className="flex min-w-0 items-center gap-3 border-line px-4 py-3 not-last:border-b max-lg:nth-[odd]:border-r lg:not-last:border-r lg:not-last:border-b-0 max-lg:nth-[n+3]:border-b-0">
      <span
        aria-hidden
        className="hidden size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-ink sm:grid [&_svg]:size-5"
      >
        <Icon />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-xs font-semibold text-fg-muted">{label}</span>
        <span className="font-display text-xl leading-tight font-extrabold tracking-tight text-fg tabular-nums">
          {value}
        </span>
        <span className="line-clamp-2 text-xs text-fg-muted" title={hint}>
          {hint}
        </span>
      </span>
    </li>
  );
}

// ---------------------------------------------------------------------------------------------------
// Herramientas, en una fila de accesos
// ---------------------------------------------------------------------------------------------------

interface Tool {
  key: Exclude<keyof typeof text.tools, 'title' | 'lead'>;
  path: string;
  icon: LucideIcon;
  flag?: FeatureFlag;
}

const TOOLS: readonly Tool[] = [
  { key: 'review', path: screenPath('review'), icon: Layers },
  { key: 'outlines', path: screenPath('outlines'), icon: NotebookPen, flag: 'courseArea' },
  { key: 'exam', path: t.lanes.exam.paths.index, icon: ClipboardList, flag: 'partialExam' },
  { key: 'fileCards', path: t.lanes.fileCards.paths.index, icon: FileUp, flag: 'fileCards' },
  { key: 'decks', path: screenPath('decks'), icon: LibraryBig },
  { key: 'calendar', path: screenPath('calendar'), icon: CalendarDays },
  { key: 'progress', path: screenPath('progress'), icon: ChartLine },
];

function ToolKit() {
  const copy = text.tools;
  const id = useId();
  const tools = TOOLS.filter((tool) => !tool.flag || isFeatureEnabled(tool.flag));
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <h2 id={id} className="sr-only">
        {copy.title}
      </h2>
      <ul
        aria-label={copy.title}
        className="-mx-4 m-0 flex list-none gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
      >
        {tools.map((tool) => {
          const entry = copy[tool.key];
          const Icon = tool.icon;
          return (
            <li key={tool.key} className="shrink-0">
              <Link
                to={tool.path}
                title={entry.body}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface py-1.5 pr-4 pl-1.5 text-sm font-bold text-heading outline-none hover:border-primary-ink/40 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <span
                  aria-hidden
                  className="grid size-8 place-items-center rounded-full bg-primary-soft text-primary-ink [&_svg]:size-4"
                >
                  <Icon />
                </span>
                {entry.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------
// 1. Continuar
// ---------------------------------------------------------------------------------------------------

function ContinueBlock({
  view,
  where,
  retry,
  after = null,
  blockRow = null,
  className,
}: {
  view: CoursesView;
  where: ReturnType<typeof continueView>;
  retry: () => void;
  /** La clase que sigue, para decirla debajo */
  after?: NextUpRow | null;
  /** Cuánto falta del bloque */
  blockRow?: NextUpRow | null;
  className?: string;
}) {
  const id = useId();
  const copy = text.continue;
  const card = cn('h-full gap-3', className);

  if (view.status === 'loading') {
    return (
      <BoardCard id={id} title={copy.title} icon={<PlayMark />} className={card}>
        <div role="status" aria-live="polite" className="mt-3 flex flex-col gap-3">
          <span className="sr-only">{text.loading}</span>
          <Skeleton className="h-6 w-4/5" />
          <Skeleton className="h-2.5 w-full" />
          <Skeleton className="h-10 w-40 rounded-full" />
        </div>
      </BoardCard>
    );
  }

  if (view.status === 'ok' && where.kind === 'lesson') {
    const { lesson, block, subject } = where;
    const percent = lesson.watchedPercent === null ? null : Math.round(lesson.watchedPercent);
    return (
      <BoardCard
        id={id}
        title={copy.title}
        icon={<PlayMark />}
        line={`${subject.title}, ${block.title}`}
        className={card}
      >
        <h3 className="m-0 mt-3 text-2xl leading-tight font-extrabold tracking-tight text-balance text-fg">
          {lesson.title}
        </h3>
        {after?.kind === 'nextLesson' || blockRow?.kind === 'blockProgress' ? (
          <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0 text-sm">
            {blockRow?.kind === 'blockProgress' ? (
              <li className="rounded-full bg-primary-soft px-3 py-1 font-semibold text-primary-ink">
                {copy.blockChip(blockRow.seen, blockRow.total)}
              </li>
            ) : null}
            {after?.kind === 'nextLesson' && after.lessonId !== lesson.id ? (
              <li className="min-w-0">
                <Link
                  to={lessonPath(after.lessonId)}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 font-semibold text-primary-ink outline-none hover:bg-primary-soft/70 focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <span className="truncate">
                    {copy.after} {after.title}
                  </span>
                  <ArrowRight aria-hidden className="size-4 shrink-0" />
                </Link>
              </li>
            ) : null}
          </ul>
        ) : null}
        <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-4">
          <div className="flex min-w-40 flex-1 flex-col gap-1">
            <ProgressBar
              value={percent ?? 0}
              max={100}
              label={copy.progressLabel(lesson.title, percent ?? 0)}
              className="max-w-sm"
            />
            <p className="m-0 text-xs text-fg-muted">
              {percent === null ? copy.notStarted : copy.progress(percent)}
            </p>
          </div>
          <Button asChild size="sm" className="shrink-0">
            <Link to={lessonPath(lesson.id)}>
              {copy.cta}
              <span className="sr-only"> {lesson.title}</span>
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      </BoardCard>
    );
  }

  // Sin clases, con todo visto, sin sesión de la nube, en otro dispositivo o con error
  const states = {
    empty: { title: copy.emptyTitle, body: copy.emptyBody, cta: copy.emptyCta, to: catalogPath },
    done: { title: copy.doneTitle, body: copy.doneBody, cta: copy.doneCta, to: catalogPath },
    signedOut: {
      title: copy.emptyTitle,
      body: copy.emptyBody,
      cta: copy.emptyCta,
      to: catalogPath,
    },
    device: {
      title: copy.deviceTitle,
      body: copy.deviceBody,
      cta: copy.deviceCta,
      to: accessPaths.devices,
    },
  } as const;
  const key =
    view.status === 'ok'
      ? where.kind === 'done'
        ? 'done'
        : 'empty'
      : view.status === 'device'
        ? 'device'
        : view.status === 'signedOut'
          ? 'signedOut'
          : null;
  const shown = key === null ? null : states[key];

  return (
    <BoardCard id={id} title={copy.title} icon={<PlayMark />} className={card}>
      {shown ? (
        <>
          <p className="m-0 mt-3 text-xl leading-tight font-extrabold text-balance text-fg">
            {shown.title}
          </p>
          <p className="m-0 mt-1 max-w-prose text-sm text-fg-muted">{shown.body}</p>
          {key === 'empty' || key === 'signedOut' ? (
            // Lo mismo que promete la portada, para que el primer Inicio también venda
            <ul className="m-0 mt-3 flex list-none flex-wrap gap-2 p-0 text-sm">
              {landingLaneText.pregrado.facts.map((fact) => (
                <li
                  key={fact}
                  className="flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 font-semibold text-primary-ink"
                >
                  <Check aria-hidden className="size-4" />
                  {fact}
                </li>
              ))}
            </ul>
          ) : null}
          <Button asChild size="sm" className="mt-auto self-start">
            <Link to={shown.to} className="mt-4">
              {shown.cta}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        </>
      ) : (
        <>
          <p role="alert" className="m-0 mt-3 text-xl leading-tight font-extrabold text-fg">
            {copy.errorTitle}
          </p>
          <p className="m-0 mt-1 max-w-prose text-sm text-fg-muted">{copy.errorBody}</p>
          <Button size="sm" className="mt-4 self-start" onClick={retry}>
            {text.retry}
          </Button>
        </>
      )}
    </BoardCard>
  );
}

// ---------------------------------------------------------------------------------------------------
// 2. Tu repaso de hoy
// ---------------------------------------------------------------------------------------------------

function TodayReview({ dueCards, className }: { dueCards: number; className?: string }) {
  const copy = text.review;
  const id = useId();
  return (
    <BoardCard
      id={id}
      title={copy.title}
      icon={<Layers />}
      line={dueCards === 0 ? copy.none : null}
      className={cn('h-full', className)}
    >
      <div role="group" aria-label={copy.dueLabel} className="mt-3 flex h-full flex-col gap-3">
        {dueCards === 0 ? (
          <p className="m-0 text-sm text-fg-muted">{copy.noneBody}</p>
        ) : (
          <div className="flex flex-col gap-1">
            <p className="m-0 flex min-w-0 items-baseline gap-2">
              <span className="font-display text-4xl leading-none font-extrabold tracking-tight text-fg tabular-nums">
                {dueCards.toLocaleString('es-MX')}
              </span>
              <span className="text-sm font-semibold text-fg">{copy.dueWord(dueCards)}</span>
            </p>
            <p className="m-0 text-sm text-fg-muted">{copy.dueBody}</p>
          </div>
        )}
        <Button
          asChild
          size="sm"
          variant={dueCards === 0 ? 'secondary' : 'primary'}
          className="mt-auto self-start"
        >
          <Link to={screenPath('review')}>{dueCards === 0 ? copy.startEmpty : copy.start}</Link>
        </Button>
      </div>
    </BoardCard>
  );
}

// ---------------------------------------------------------------------------------------------------
// 3. Lo que sigue
// ---------------------------------------------------------------------------------------------------

const ROW_ICONS: Record<NextUpRow['kind'], LucideIcon> = {
  nextLesson: ListChecks,
  tomorrowCards: Layers,
  blockProgress: CalendarDays,
  expiring: CalendarClock,
};

function NextUpPanel() {
  const { view, rows, courseSlugs, retryCourses } = useBoard();
  const copy = text.next;
  if (view.status === 'loading') {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-3">
        <span className="sr-only">{text.loading}</span>
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-11 w-full" />
        ))}
      </div>
    );
  }
  if (rows.length === 0) {
    return view.status === 'error' ? (
      <ErrorState title={copy.errorTitle} description={copy.errorBody} onRetry={retryCourses} />
    ) : (
      <EmptyState title={copy.empty} description="" />
    );
  }
  return (
    <ul aria-label={copy.title} className="m-0 flex list-none flex-col divide-y divide-line p-0">
      {rows.map((row, index) => (
        <NextUpItem
          key={`${row.kind}-${String(index)}`}
          row={row}
          courseSlug={row.kind === 'expiring' ? (courseSlugs.get(row.title) ?? null) : null}
        />
      ))}
    </ul>
  );
}

function NextUpItem({ row, courseSlug }: { row: NextUpRow; courseSlug: string | null }) {
  const copy = text.next;
  const Icon = ROW_ICONS[row.kind];
  let body: ReactNode;
  let action: ReactNode = null;

  switch (row.kind) {
    case 'nextLesson':
      body = <span className="font-semibold">{copy.nextLesson(row.title)}</span>;
      action = (
        <Button asChild variant="link" size="sm" className="shrink-0">
          <Link to={lessonPath(row.lessonId)}>
            {copy.nextLessonCta}
            <span className="sr-only"> {row.title}</span>
          </Link>
        </Button>
      );
      break;
    case 'tomorrowCards':
      body =
        row.state === 'ready' ? (
          <span className="font-semibold">{copy.tomorrow(row.added)}</span>
        ) : (
          <span className="flex min-w-0 flex-col gap-1.5">
            <span className="font-semibold">{copy.tomorrowTitle}</span>
            <CalibratingNote current={row.have} target={row.need} unit={copy.tomorrowUnit} />
          </span>
        );
      break;
    case 'blockProgress':
      body = (
        <span className="flex min-w-0 flex-col gap-1.5">
          <span className="font-semibold">
            {copy.blockRemaining(row.remaining, row.blockTitle)}
          </span>
          <ProgressBar
            value={row.seen}
            max={row.total}
            label={copy.blockLabel(row.blockTitle, row.seen, row.total)}
            className="max-w-sm"
          />
          <span className="text-sm text-fg-muted">{copy.blockCount(row.seen, row.total)}</span>
        </span>
      );
      break;
    case 'expiring':
      // No se ofrece renovar. El servidor no deja volver a comprar un curso con acceso vigente, así que el renglón
      // dice cuándo se podrá y lleva a la página de ese curso
      body = (
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-semibold">{copy.expiring(row.title, row.days)}</span>
          <span className="text-sm text-fg-muted">{copy.expiringBuyAgain}</span>
        </span>
      );
      action = (
        <Button asChild variant="link" size="sm" className="shrink-0">
          <Link to={courseSlug ? coursePath(courseSlug) : myCoursesPath}>
            {copy.expiringCta}
            <span className="sr-only"> {row.title}</span>
          </Link>
        </Button>
      );
      break;
  }

  return (
    <li className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2.5 sm:px-3">
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-ink [&_svg]:size-5"
      >
        <Icon />
      </span>
      <span className="min-w-0 flex-1 basis-56">{body}</span>
      {action}
    </li>
  );
}

// ---------------------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------------------
// 4. Mis cursos
// ---------------------------------------------------------------------------------------------------

function CoursesPanel() {
  const { view, courses, retryCourses } = useBoard();
  const copy = text.courses;
  const shown = courses.slice(0, HOME_COURSES_LIMIT);
  const extra = courses.length - shown.length;
  if (view.status === 'loading') {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-3">
        <span className="sr-only">{text.loading}</span>
        {[0, 1].map((row) => (
          <Skeleton key={row} className="h-14 w-full" />
        ))}
      </div>
    );
  }
  if (view.status === 'error') {
    return (
      <ErrorState title={copy.errorTitle} description={copy.errorBody} onRetry={retryCourses} />
    );
  }
  if (view.status !== 'ok' || courses.length === 0) {
    return (
      <EmptyState
        title={copy.emptyTitle}
        description={copy.emptyBody}
        action={
          <Button asChild>
            <Link to={catalogPath}>{copy.emptyCta}</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <ul
        aria-label={copy.listLabel}
        className="m-0 flex list-none flex-col divide-y divide-line p-0"
      >
        {shown.map((course) => (
          <li
            key={course.id}
            className="relative grid min-w-0 grid-cols-1 items-center gap-x-6 gap-y-1.5 py-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-focus sm:grid-cols-[minmax(0,1fr)_minmax(10rem,16rem)_auto]"
          >
            <div className="flex min-w-0 flex-col">
              <h3 className="m-0 text-base leading-snug font-bold text-fg">
                <Link
                  to={lessonPath(course.lessonId)}
                  className="outline-none after:absolute after:inset-0 after:content-['']"
                >
                  {course.title}
                </Link>
              </h3>
              <span className="text-sm text-fg-muted">
                {(course.partial ? copy.lessonsOwned : copy.lessons)(course.seen, course.total)}
              </span>
            </div>
            <ProgressBar
              value={course.percent}
              max={100}
              label={(course.partial ? copy.progressLabelOwned : copy.progressLabel)(
                course.title,
                course.percent,
              )}
            />
            <span className="text-sm font-bold text-primary-ink tabular-nums">
              {copy.progress(course.percent)}
            </span>
          </li>
        ))}
      </ul>
      <p className="m-0 flex flex-wrap items-center justify-between gap-2 text-sm text-fg-muted">
        <span>{extra > 0 ? copy.more(extra) : null}</span>
        <Button asChild variant="link" size="sm" className="px-0">
          <Link to={myCoursesPath}>{copy.seeAll}</Link>
        </Button>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------
// 5. Recomendados para ti
// ---------------------------------------------------------------------------------------------------

function RecommendedPanel() {
  const { store, picks, retryStore } = useBoard();
  const copy = text.recommended;
  return (
    <div className="flex flex-col gap-3">
      {store.status === 'loading' ? (
        <div role="status" aria-live="polite">
          <span className="sr-only">{text.loading}</span>
          <ul className="m-0 grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((card) => (
              <CourseCardSkeleton key={card} />
            ))}
          </ul>
        </div>
      ) : store.status === 'error' ? (
        <ErrorState title={copy.errorTitle} description={copy.errorBody} onRetry={retryStore} />
      ) : picks.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">
          {copy.emptyTitle}. {copy.emptyBody}
        </p>
      ) : (
        <ul
          aria-label={copy.listLabel}
          className="m-0 grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3"
        >
          {picks.map((course) => (
            <CourseCard key={course.block.id} course={course} owned={false} />
          ))}
        </ul>
      )}
      <Button asChild variant="link" size="sm" className="self-end px-0">
        <Link to={catalogPath}>{copy.seeAll}</Link>
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------
// 6. Tu año de estudio
// ---------------------------------------------------------------------------------------------------

function YearPanel() {
  const { heatmap } = useBoard();
  return <>{heatmap}</>;
}
