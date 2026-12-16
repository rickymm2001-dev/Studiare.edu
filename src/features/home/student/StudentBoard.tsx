// El tablero del Inicio del alumno de pregrado (replanteo del 10 de diciembre de 2026, compactado el 16 de diciembre a
// pedido de Ricardo con el estilo de la portada y de Administración). Arriba cuatro indicadores, luego Continuar junto
// al repaso de hoy y el modo enfoque, el kit de estudio con todas las herramientas a la vista, Lo que sigue junto a
// Mis cursos, Recomendados para ti y el año de estudio plegado al final, para que casi nada pida bajar.
// Cada bloque carga, se vacía y falla por su cuenta, así que un fallo de la nube no tumba la pantalla. Sin nube o
// sin sesión de la nube, los bloques de cursos invitan al catálogo y el repaso sigue funcionando con los datos locales.
// Nada aquí pronostica calificaciones ni resultados de examen
import {
  ArrowRight,
  BookOpenCheck,
  CalendarClock,
  CalendarDays,
  ChartLine,
  ChevronDown,
  ClipboardList,
  FileUp,
  CalendarCheck,
  Check,
  Layers,
  LibraryBig,
  ListChecks,
  NotebookPen,
  Play,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { useId, useMemo, type ReactNode } from 'react';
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
import { catalogPath, lessonPath, myCoursesPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { useStoreData } from '@/features/store/useStoreData';
import { t } from '@/i18n/es-MX';
import { landingLaneText } from '@/i18n/lanes/landing';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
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
} from './boardModel';

const text = t.lanes.homeStudent;
const accessPaths = t.lanes.access.paths;

/** Las cifras de estudio que el Inicio saca de la bitácora, para los indicadores de arriba */
export interface StudyStats {
  /** Días de esta semana, desde el lunes, con algo de estudio */
  activeDays: number;
  /** Hoy ya hay estudio registrado */
  studiedToday: boolean;
  /** Minutos de estudio desde el lunes */
  weekMinutes: number;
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

  const subjects = useMemo(() => (view.status === 'ok' ? view.courses.subjects : []), [view]);
  const where = useMemo(() => continueView(subjects, lastLessonId), [subjects, lastLessonId]);
  const courses = useMemo(
    () => homeCourses(subjects, where.kind === 'lesson' ? where.block.id : null),
    [subjects, where],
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

  const lessonTotals = useMemo(() => {
    let seen = 0;
    let total = 0;
    for (const course of homeCourses(subjects, null)) {
      seen += course.seen;
      total += course.total;
    }
    return { seen, total };
  }, [subjects]);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {/* En el teléfono Continuar va primero y los indicadores debajo, para que la clase quede a la vista */}
      <Indicators
        stats={stats}
        lessons={view.status === 'ok' ? lessonTotals : null}
        className="order-2 lg:order-1"
      />
      <div className="order-1 grid min-w-0 grid-cols-1 gap-5 lg:order-2 lg:grid-cols-12">
        <ContinueBlock
          view={view}
          where={where}
          retry={retryCourses}
          after={rows.find((row) => row.kind === 'nextLesson') ?? null}
          blockRow={rows.find((row) => row.kind === 'blockProgress') ?? null}
          className="lg:col-span-7 xl:col-span-8"
        />
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-5 xl:col-span-4">
          <TodayReview dueCards={dueCards} />
          {focusTimer}
        </div>
      </div>
      <div className="order-3 flex min-w-0 flex-col gap-6">
        <ToolKit />
        <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-12">
          <NextUpBlock view={view} rows={rows} retry={retryCourses} className="lg:col-span-7" />
          <CoursesBlock
            view={view}
            courses={courses}
            retry={retryCourses}
            className="lg:col-span-5"
          />
        </div>
        <RecommendedBlock
          view={view}
          store={store}
          subjects={subjects}
          now={current}
          retry={retryStore}
        />
        <YearFold>{heatmap}</YearFold>
      </div>
    </div>
  );
}

/** El año de estudio, plegado para que no alargue el Inicio. Se abre en su lugar */
function YearFold({ children }: { children: ReactNode }) {
  return (
    <details className="group rounded-[1.6rem] border border-line bg-surface">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-[1.6rem] px-5 py-3 font-bold text-heading [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-3">
          <CalendarDays aria-hidden className="size-5 text-primary-ink" />
          {text.year.summary}
        </span>
        <ChevronDown
          aria-hidden
          className="size-5 text-fg-muted transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="px-2 pb-2">{children}</div>
    </details>
  );
}

// ---------------------------------------------------------------------------------------------------
// 0. Indicadores
// ---------------------------------------------------------------------------------------------------

function Indicators({
  stats,
  lessons,
  className,
}: {
  className?: string;
  stats: StudyStats;
  /** null mientras cargan los cursos o si no hay nube */
  lessons: { seen: number; total: number } | null;
}) {
  const id = useId();
  const copy = text.indicators;
  const lessonsPercent =
    lessons && lessons.total > 0 ? Math.round((lessons.seen / lessons.total) * 100) : 0;
  const cardsPercent =
    stats.cardsActive > 0 ? Math.round((stats.cardsUpToDate / stats.cardsActive) * 100) : 0;
  return (
    <section aria-labelledby={id} className={className}>
      <h2 id={id} className="sr-only">
        {copy.title}
      </h2>
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-4 lg:gap-4">
        <IndicatorTile
          icon={CalendarCheck}
          label={copy.days}
          value={copy.daysValue(stats.activeDays)}
          hint={stats.studiedToday ? copy.daysToday : copy.daysPending}
          progress={{
            value: stats.activeDays,
            max: 7,
            label: `${copy.days}, ${copy.daysValue(stats.activeDays)}`,
          }}
        />
        <IndicatorTile
          icon={Timer}
          label={copy.focus}
          value={copy.focusValue(stats.weekMinutes)}
          hint={copy.focusHint}
        />
        <IndicatorTile
          icon={BookOpenCheck}
          label={copy.lessons}
          value={
            lessons && lessons.total > 0 ? copy.lessonsValue(lessons.seen, lessons.total) : '0'
          }
          hint={lessons && lessons.total > 0 ? copy.lessonsHint(lessonsPercent) : copy.lessonsEmpty}
          progress={
            lessons && lessons.total > 0
              ? {
                  value: lessons.seen,
                  max: lessons.total,
                  label: copy.lessonsLabel(lessons.seen, lessons.total),
                }
              : null
          }
        />
        <IndicatorTile
          icon={Layers}
          label={copy.cards}
          value={copy.cardsValue(stats.cardsUpToDate, stats.cardsActive)}
          hint={stats.cardsActive === 0 ? copy.cardsEmpty : copy.cardsHint(stats.cardsDue)}
          progress={
            stats.cardsActive > 0
              ? {
                  value: cardsPercent,
                  max: 100,
                  label: `${copy.cards}, ${copy.cardsValue(stats.cardsUpToDate, stats.cardsActive)}`,
                }
              : null
          }
        />
      </ul>
    </section>
  );
}

function IndicatorTile({
  icon: Icon,
  label,
  value,
  hint,
  progress = null,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
  progress?: { value: number; max: number; label: string } | null;
}) {
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-[1.6rem] border border-line bg-surface p-3.5 sm:p-4">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-ink [&_svg]:size-[1.1rem]"
        >
          <Icon />
        </span>
        <span className="min-w-0 text-sm font-semibold text-fg-muted">{label}</span>
      </div>
      <p className="m-0 font-display text-2xl leading-none font-extrabold tracking-tight text-heading tabular-nums">
        {value}
      </p>
      {progress ? (
        <ProgressBar value={progress.value} max={progress.max} label={progress.label} />
      ) : null}
      <p className="m-0 text-xs text-fg-muted">{hint}</p>
    </li>
  );
}

// ---------------------------------------------------------------------------------------------------
// Kit de estudio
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
  const tools = TOOLS.filter((tool) => !tool.flag || isFeatureEnabled(tool.flag)).slice(0, 6);
  // Una sola fila en computadora, sin huecos, cuente las que cuente
  const columns =
    tools.length >= 6 ? 'xl:grid-cols-6' : tools.length === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4';
  return (
    <BoardGroup title={copy.title} lead={copy.lead}>
      <ul
        aria-label={copy.title}
        className={cn(
          // En el teléfono una fila que se desliza de lado, para no alargar el Inicio
          '-mx-4 m-0 flex list-none snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0',
          columns,
        )}
      >
        {tools.map((tool) => {
          const entry = copy[tool.key];
          const Icon = tool.icon;
          return (
            <li key={tool.key} className="flex w-40 shrink-0 snap-start sm:w-auto sm:min-w-0">
              <Link
                to={tool.path}
                className="group flex w-full min-w-0 flex-col gap-2 rounded-[1.4rem] border border-line bg-surface p-4 outline-none transition hover:-translate-y-0.5 hover:border-primary-ink/40 hover:shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <span
                  aria-hidden
                  className="grid size-10 place-items-center rounded-full bg-primary-soft text-primary-ink transition group-hover:bg-primary group-hover:text-primary-fg [&_svg]:size-5"
                >
                  <Icon />
                </span>
                <span className="text-sm leading-snug font-bold text-heading">{entry.name}</span>
                <span className="text-xs leading-snug text-fg-muted">{entry.body}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </BoardGroup>
  );
}

/** Un grupo del tablero con su h2 y, a la derecha, un enlace a la sección completa */
function BoardGroup({
  title,
  lead,
  action,
  children,
  className,
}: {
  title: string;
  lead?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={id} className="group-title">
            {title}
          </h2>
          {lead ? <p className="m-0 text-sm text-fg-muted">{lead}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------
// 1. Continuar
// ---------------------------------------------------------------------------------------------------

/** Blanco con el círculo de cielo suave detrás, sin recuadro de color sólido (criterio de Ricardo del 16 de diciembre). Misma altura cargando y cargado */
const continueCard =
  'relative isolate flex min-h-44 flex-col gap-3 overflow-hidden rounded-[1.6rem] border-line bg-surface p-5 sm:p-6';

/** El círculo de cielo que decora la esquina del bloque Continuar, como el héroe de la portada */
function ContinueGlow() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute -top-24 -right-20 -z-10 size-72 rounded-full bg-primary-soft/70"
    />
  );
}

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

  if (view.status === 'loading') {
    // Misma altura que el bloque ya cargado, para que la pantalla no salte
    return (
      <Card
        tone="surface"
        aria-labelledby={id}
        lift={false}
        className={cn(continueCard, className)}
      >
        <h2
          id={id}
          className="m-0 flex items-center gap-2 text-xs font-bold tracking-[0.12em] text-primary-ink uppercase"
        >
          <Play aria-hidden className="size-3.5 fill-current" />
          {copy.title}
        </h2>
        <div role="status" aria-live="polite" className="flex flex-col gap-4">
          <span className="sr-only">{text.loading}</span>
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-8 w-4/5" />
          <Skeleton className="h-2.5 w-full" />
          <Skeleton className="h-11 w-44 rounded-full" />
        </div>
      </Card>
    );
  }

  if (view.status === 'ok' && where.kind === 'lesson') {
    const { lesson, block, subject } = where;
    const percent = lesson.watchedPercent === null ? null : Math.round(lesson.watchedPercent);
    return (
      <Card
        tone="surface"
        aria-labelledby={id}
        lift={false}
        className={cn(continueCard, className)}
      >
        <ContinueGlow />
        <h2
          id={id}
          className="m-0 flex items-center gap-2 text-xs font-bold tracking-[0.12em] text-primary-ink uppercase"
        >
          <Play aria-hidden className="size-3.5 fill-current" />
          {copy.title}
        </h2>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="m-0 text-sm text-fg-muted">
            {subject.title}, {block.title}
          </p>
          <h3 className="m-0 font-display text-2xl leading-tight font-extrabold text-balance text-heading sm:text-[2rem]">
            {lesson.title}
          </h3>
        </div>
        {after?.kind === 'nextLesson' || blockRow?.kind === 'blockProgress' ? (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0 text-sm">
            {blockRow?.kind === 'blockProgress' ? (
              <li className="rounded-full bg-primary-soft px-3 py-1.5 font-semibold text-primary-ink">
                {text.continue.blockChip(blockRow.seen, blockRow.total)}
              </li>
            ) : null}
            {after?.kind === 'nextLesson' && after.lessonId !== lesson.id ? (
              <li className="min-w-0">
                <Link
                  to={lessonPath(after.lessonId)}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 font-semibold text-primary-ink outline-none hover:bg-primary-soft/70 focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <span className="truncate">
                    {text.continue.after} {after.title}
                  </span>
                  <ArrowRight aria-hidden className="size-4 shrink-0" />
                </Link>
              </li>
            ) : null}
          </ul>
        ) : null}
        <div className="mt-auto flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-48 flex-1 flex-col gap-1.5">
            <ProgressBar
              value={percent ?? 0}
              max={100}
              label={copy.progressLabel(lesson.title, percent ?? 0)}
              className="max-w-md"
            />
            <p className="m-0 text-sm text-fg-muted">
              {percent === null ? copy.notStarted : copy.progress(percent)}
            </p>
          </div>
          <Button asChild className="shrink-0">
            <Link to={lessonPath(lesson.id)}>
              {copy.cta}
              <span className="sr-only"> {lesson.title}</span>
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      </Card>
    );
  }

  // Sin clases, con todo visto, sin sesión de la nube, en otro dispositivo o con error
  const states = {
    empty: {
      title: copy.emptyTitle,
      body: copy.emptyBody,
      cta: copy.emptyCta,
      to: catalogPath,
    },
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
    <Card
      tone="surface"
      aria-labelledby={id}
      lift={false}
      className={cn(continueCard, 'gap-3', className)}
    >
      <ContinueGlow />
      <h2
        id={id}
        className="m-0 flex items-center gap-2 text-xs font-bold tracking-[0.12em] text-primary-ink uppercase"
      >
        <Play aria-hidden className="size-3.5 fill-current" />
        {copy.title}
      </h2>
      {shown ? (
        <>
          <p className="font-display text-2xl leading-tight font-extrabold text-balance text-heading sm:text-3xl">
            {shown.title}
          </p>
          <p className="max-w-prose text-fg-muted">{shown.body}</p>
          {key === 'empty' || key === 'signedOut' ? (
            // Lo mismo que promete la portada, para que el primer Inicio también venda
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0 text-sm">
              {landingLaneText.pregrado.facts.map((fact) => (
                <li
                  key={fact}
                  className="flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 font-semibold text-primary-ink"
                >
                  <Check aria-hidden className="size-4" />
                  {fact}
                </li>
              ))}
            </ul>
          ) : null}
          <Button asChild className="mt-auto self-start">
            <Link to={shown.to}>
              {shown.cta}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        </>
      ) : (
        <>
          <p
            role="alert"
            className="font-display text-2xl leading-tight font-extrabold text-heading"
          >
            {copy.errorTitle}
          </p>
          <p className="max-w-prose text-fg-muted">{copy.errorBody}</p>
          <Button className="mt-auto self-start" onClick={retry}>
            {text.retry}
          </Button>
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------
// 2. Tu repaso de hoy
// ---------------------------------------------------------------------------------------------------

function TodayReview({ dueCards }: { dueCards: number }) {
  const copy = text.review;
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-col gap-2 rounded-[1.6rem] border border-line bg-surface p-5"
    >
      <h2 id={id} className="m-0 flex items-center gap-2 text-base font-extrabold text-heading">
        <Layers aria-hidden className="size-4 text-primary-ink" />
        {copy.title}
      </h2>
      <div
        role="group"
        aria-label={copy.dueLabel}
        className="flex flex-wrap items-center justify-between gap-3"
      >
        {dueCards === 0 ? (
          <div className="flex min-w-0 flex-1 basis-44 flex-col gap-0.5">
            <p className="m-0 font-bold text-heading">{copy.none}</p>
            <p className="m-0 text-sm text-fg-muted">{copy.noneBody}</p>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 basis-44 flex-col gap-1">
            <p className="m-0 flex min-w-0 items-baseline gap-2.5">
              <span className="font-display text-4xl leading-none font-extrabold tracking-tight text-heading tabular-nums">
                {dueCards.toLocaleString('es-MX')}
              </span>
              <span className="text-base font-semibold text-fg">{copy.dueWord(dueCards)}</span>
            </p>
            <p className="m-0 text-sm text-fg-muted">{copy.dueBody}</p>
          </div>
        )}
        <Button asChild size="sm" variant={dueCards === 0 ? 'secondary' : 'primary'}>
          <Link to={screenPath('review')}>{dueCards === 0 ? copy.startEmpty : copy.start}</Link>
        </Button>
      </div>
    </section>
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

function NextUpBlock({
  view,
  rows,
  retry,
  className,
}: {
  view: CoursesView;
  rows: NextUpRow[];
  retry: () => void;
  className?: string;
}) {
  const copy = text.next;
  return (
    <BoardGroup title={copy.title} className={className}>
      {view.status === 'loading' ? (
        <Card lift={false} className="flex flex-col gap-3">
          <div role="status" aria-live="polite" className="flex flex-col gap-3">
            <span className="sr-only">{text.loading}</span>
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-11 w-full" />
            ))}
          </div>
        </Card>
      ) : rows.length === 0 ? (
        view.status === 'error' ? (
          <ErrorState title={copy.errorTitle} description={copy.errorBody} onRetry={retry} />
        ) : (
          <EmptyState title={copy.empty} description="" />
        )
      ) : (
        <Card lift={false} className="rounded-[1.6rem] p-2 sm:p-3">
          <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
            {rows.map((row, index) => (
              <NextUpItem key={`${row.kind}-${String(index)}`} row={row} />
            ))}
          </ul>
        </Card>
      )}
    </BoardGroup>
  );
}

function NextUpItem({ row }: { row: NextUpRow }) {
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
      body = <span className="font-semibold">{copy.expiring(row.title, row.days)}</span>;
      action = (
        <Button asChild variant="link" size="sm" className="shrink-0">
          <Link to={catalogPath}>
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
// 4. Mis cursos
// ---------------------------------------------------------------------------------------------------

function CoursesBlock({
  view,
  courses,
  retry,
  className,
}: {
  view: CoursesView;
  courses: ReturnType<typeof homeCourses>;
  retry: () => void;
  className?: string;
}) {
  const copy = text.courses;
  const shown = courses.slice(0, HOME_COURSES_LIMIT);
  const extra = courses.length - shown.length;
  return (
    <BoardGroup
      title={copy.title}
      className={className}
      action={
        view.status === 'ok' && courses.length > 0 ? (
          <Button asChild variant="link" size="sm" className="px-0">
            <Link to={myCoursesPath}>{copy.seeAll}</Link>
          </Button>
        ) : null
      }
    >
      {view.status === 'loading' ? (
        <div role="status" aria-live="polite" className="grid gap-4 sm:grid-cols-2">
          <span className="sr-only">{text.loading}</span>
          {[0, 1].map((card) => (
            <Card key={card} lift={false} className="flex flex-col gap-3">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-6 w-4/5" />
              <Skeleton className="h-2.5 w-full" />
              <Skeleton className="h-4 w-1/2" />
            </Card>
          ))}
        </div>
      ) : view.status === 'error' ? (
        <ErrorState title={copy.errorTitle} description={copy.errorBody} onRetry={retry} />
      ) : view.status !== 'ok' || courses.length === 0 ? (
        <EmptyState
          title={copy.emptyTitle}
          description={copy.emptyBody}
          action={
            <Button asChild>
              <Link to={catalogPath}>{copy.emptyCta}</Link>
            </Button>
          }
        />
      ) : (
        <>
          <ul
            aria-label={copy.listLabel}
            className="m-0 flex list-none flex-col divide-y divide-line rounded-[1.6rem] border border-line bg-surface p-2 sm:p-3"
          >
            {shown.map((course) => (
              <li
                key={course.id}
                className="relative flex min-w-0 flex-col gap-1.5 rounded-xl px-2 py-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-focus hover:bg-muted/60 sm:px-3"
              >
                <div className="flex min-w-0 items-baseline justify-between gap-3">
                  <h3 className="m-0 min-w-0 text-base leading-snug font-bold text-fg">
                    <Link
                      to={lessonPath(course.lessonId)}
                      className="outline-none after:absolute after:inset-0 after:content-['']"
                    >
                      {course.title}
                    </Link>
                  </h3>
                  <span className="shrink-0 text-sm font-bold text-primary-ink tabular-nums">
                    {copy.progress(course.percent)}
                  </span>
                </div>
                <ProgressBar
                  value={course.percent}
                  max={100}
                  label={copy.progressLabel(course.title, course.percent)}
                />
                <p className="m-0 flex flex-wrap justify-between gap-x-3 text-xs text-fg-muted">
                  <span>{course.subjectTitle}</span>
                  <span>{copy.lessons(course.seen, course.total)}</span>
                </p>
              </li>
            ))}
          </ul>
          {extra > 0 ? <p className="text-sm text-fg-muted">{copy.more(extra)}</p> : null}
        </>
      )}
    </BoardGroup>
  );
}

// ---------------------------------------------------------------------------------------------------
// 5. Recomendados para ti
// ---------------------------------------------------------------------------------------------------

function RecommendedBlock({
  view,
  store,
  subjects,
  now,
  retry,
}: {
  view: CoursesView;
  store: ReturnType<typeof useStoreData>['state'];
  subjects: Parameters<typeof recommendedCourses>[1];
  now: Date;
  retry: () => void;
}) {
  const copy = text.recommended;
  const picks = useMemo(
    () =>
      store.status === 'ready'
        ? recommendedCourses(store.value.catalog, subjects, store.value.access, now)
        : [],
    // El reloj cambia en cada render y no debe recalcular las recomendaciones
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el reloj cambia en cada pintura y no debe recalcular
    [store, subjects],
  );
  // Sin cuenta de la nube no hay catálogo que ofrecer, y el bloque no aparece
  if (view.status === 'signedOut' && store.status !== 'loading') return null;
  return (
    <BoardGroup
      title={copy.title}
      action={
        <Button asChild variant="link" size="sm" className="px-0">
          <Link to={catalogPath}>{copy.seeAll}</Link>
        </Button>
      }
    >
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
        <ErrorState title={copy.errorTitle} description={copy.errorBody} onRetry={retry} />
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
    </BoardGroup>
  );
}
