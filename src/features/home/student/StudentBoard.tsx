// El Inicio del alumno de pregrado, de la maqueta de interiores aprobada en enero de 2027. Arriba el día y lo que lleva,
// luego la clase en la que va y su repaso de hoy, sus cursos con el siguiente evento, y Lo que sigue en una línea de cuatro
// semanas. En el teléfono van uno debajo del otro, y la sesión en vivo de hoy o de mañana sube hasta arriba. Cada bloque
// carga, se vacía y falla por su cuenta, así que un fallo de la nube no tumba la pantalla. Nada aquí pronostica
// calificaciones. El mapa de actividad vive en Cómo vas
import {
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  ChevronRight,
  Flame,
  Layers,
  NotebookPen,
  SquarePlus,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { useId, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { usePreferences } from '@/app/preferences';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import { pendingOrders, type MyCourseLessonsResult } from '@/data/catalog/myCourses';
import type { CalendarDate } from '@/data/catalog/studentDates';
import type { CounterKind, DailyCounters } from '@/engines/counters';
import { CARD_KINDS } from '@/features/review/cardKinds';
import { startReviewState } from '@/features/review/reviewPreset';
import { StackedBar } from '@/features/review/StackedBar';
import {
  defaultLoadCourseLessons,
  defaultLoadOrders,
  type LoadCourseLessons,
  type LoadOrders,
} from '@/features/store/loaders';
import { courseProgress } from '@/features/store/myCoursesView';
import { catalogPath, lessonPath, myCoursesPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { useResolvedSubjects } from '@/features/store/useResolvedSubjects';
import { t } from '@/i18n/es-MX';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { PlayMark } from '@/ui/components/play-mark';
import { ProgressBar } from '@/ui/components/progress-bar';
import { ProgressRing } from '@/ui/components/progress-ring';
import { Skeleton } from '@/ui/components/skeleton';
import { SUBJECT_TONE_CLASSES, subjectTone } from '@/ui/tones';
import { continueView, homeClasses, homeDates, type HomeClass } from './boardModel';
import { titleDay } from './dayFormat';
import { NextEventCard } from './NextEventCard';
import { buildTimeline, nextLiveSupport, timelineSessions } from './timelineModel';
import { UpcomingTimeline } from './UpcomingTimeline';
import { useMySupport, type LoadMySupport } from './useMySupport';

const text = t.lanes.homeStudent;
/** Las de hoy de todos sus mazos, sin pasar por lo de elegir. El botón ya dijo cuántas son */
const START_TODAY = startReviewState();
const accessPaths = t.lanes.access.paths;

/** Lo que Inicio cuenta de las herramientas del alumno */
export interface StudyCounts {
  /** Tarjetas de sus mazos */
  cards: number;
  /** Mazos suyos, sin contar los que cuelgan de otro */
  decks: number;
  outlines: number;
  /** Materias distintas de sus apuntes */
  outlineSubjects: number;
}

/** Las fechas y los pendientes que el alumno anotó en su Calendario */
export interface OwnDates {
  dates: readonly CalendarDate[];
  loading: boolean;
  /** No se pudieron leer. Las fechas son las últimas que este equipo conoce */
  failed: boolean;
  retry: () => void;
}

/** Lo que toca repasar hoy. Las tres cifras de mix suman due */
export interface TodayReviewData {
  due: number;
  /** null mientras no se sabe de qué tipo es cada una */
  mix: DailyCounters | null;
  /** Cuánto tomaría, y si sale de su propio ritmo o del estimado general */
  time: { minutes: number; measured: boolean } | null;
}

/** Lo que lleva desde que empezó */
export interface StudyTotals {
  streakDays: number;
  cards: number;
  minutes: number;
}

export interface StudentBoardProps {
  review: TodayReviewData;
  totals: StudyTotals;
  /** Repasos ya programados por día, AAAA-MM-DD */
  scheduled: Readonly<Record<string, number>>;
  counts: StudyCounts;
  /** El día de estudio de hoy, AAAA-MM-DD */
  today: string;
  /** null con la bandera studentDates apagada. Entonces solo salen los vencimientos de sus cursos */
  ownDates?: OwnDates | null;
  /** El Pomodoro compacto, ya armado por el Inicio. Solo mientras hay uno andando */
  focusTimer?: ReactNode;
  /** La invitación a un amigo, ya armada por el Inicio */
  invite?: ReactNode;
  loadCourseLessons?: LoadCourseLessons;
  /** Sus compras. Solo se piden sin cursos, para decir si hay un pago en espera */
  loadOrders?: LoadOrders;
  loadSupport?: LoadMySupport;
  /** La última clase que abrió el alumno en este navegador, para que Continuar vuelva a ella */
  lastLessonId?: string | null;
  now?: () => Date;
}

/** Lo que dice la carga de los cursos del alumno, ya sin las ramas de error de la nube */
type CoursesStatus = 'loading' | 'error' | 'device' | 'signedOut' | 'ok';

export function StudentBoard({
  review,
  totals,
  scheduled,
  counts,
  today,
  ownDates = null,
  focusTimer = null,
  invite = null,
  loadCourseLessons = defaultLoadCourseLessons,
  loadOrders = defaultLoadOrders,
  loadSupport,
  lastLessonId = null,
  now = () => new Date(),
}: StudentBoardProps) {
  const { state: loaded, retry: retryCourses } = useLoaded(loadCourseLessons);
  const supports = useMySupport(loadSupport);
  const current = now();

  const result: MyCourseLessonsResult | null = loaded.status === 'ready' ? loaded.value : null;
  const status: CoursesStatus =
    loaded.status !== 'ready'
      ? loaded.status
      : loaded.value.ok
        ? 'ok'
        : loaded.value.reason === 'device'
          ? 'device'
          : loaded.value.reason === 'unauthorized'
            ? 'signedOut'
            : 'error';
  const serverSubjects = useMemo(() => (result?.ok ? result.courses.subjects : []), [result]);
  // El avance del servidor, completado con lo que guardó este dispositivo
  const subjects = useResolvedSubjects(serverSubjects);
  const classes = useMemo(() => homeClasses(subjects, lastLessonId), [subjects, lastLessonId]);
  const allSeen = useMemo(() => continueView(subjects).kind === 'done', [subjects]);
  const { dates, live, liveSoon, timeline } = useMemo(
    () => {
      const rows = homeDates(ownDates?.dates ?? [], subjects, today, current);
      const sessions = timelineSessions(supports, today, current);
      return {
        dates: rows,
        live: nextLiveSupport(supports, sessions),
        liveSoon: (sessions[0]?.days ?? Infinity) <= 1,
        timeline: buildTimeline({ today, dates: rows, sessions, reviews: scheduled }),
      };
    },
    // El reloj cambia en cada render, pero los días solo importan al cargar los cursos o las fechas
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el reloj cambia en cada pintura y no debe recalcular
    [ownDates?.dates, subjects, supports, scheduled, today],
  );
  const nextOwn = dates.find((date) => date.kind === 'own') ?? null;
  const nextExam = dates.find((date) => date.exam) ?? null;
  const hasEvent = live !== null || nextOwn !== null;
  // Si la tarjeta del siguiente evento ya es ese examen, en computadora no se repite junto a la fecha. En el teléfono esa
  // tarjeta queda muy abajo, así que ahí es la que no sale
  const examInCard = live === null && nextOwn !== null && nextOwn.id === nextExam?.id;
  const [first] = classes;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DayRow
        today={today}
        exam={
          nextExam
            ? (nextExam.named ? text.today.namedExam : text.today.exam)(
                nextExam.days,
                nextExam.title,
              )
            : null
        }
        examInCard={examInCard}
        totals={totals}
      />
      {focusTimer}
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12">
        {first ? (
          <ContinueCard entry={first} counts={counts} className="lg:col-span-7" />
        ) : (
          <ClassesState
            status={status}
            allSeen={allSeen}
            canAddDates={ownDates !== null}
            retry={retryCourses}
            loadOrders={loadOrders}
            now={current}
            className="lg:col-span-7"
          />
        )}
        <ReviewCard review={review} counts={counts} className="lg:col-span-5" />
      </div>
      {/* Siempre está, para que la invitación no se vuelva a montar cuando llegan los cursos. Sin nada adentro no ocupa lugar */}
      <div
        className={cn(
          'grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:items-stretch [&:not(:has(>*:not(:empty)))]:hidden',
          // Sus tarjetas entran al orden de toda la pantalla, para que la sesión en vivo pueda subir
          liveSoon && 'max-lg:contents',
        )}
      >
        {classes.length > 0 ? (
          <CoursesCard
            classes={classes}
            besideLive={live !== null}
            className={cn('max-lg:order-last', hasEvent ? 'lg:col-span-7' : 'lg:col-span-12')}
          />
        ) : null}
        <NextEventCard
          live={live}
          date={nextOwn}
          now={current}
          className={cn(
            classes.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12',
            liveSoon && 'max-lg:-order-1',
            examInCard && 'max-lg:hidden',
          )}
        />
        {/* En el teléfono queda entre el siguiente evento y Tus cursos, y no al fondo de la pantalla */}
        <div className="min-w-0 empty:hidden lg:col-span-12">{invite}</div>
      </div>
      <UpcomingTimeline
        timeline={timeline}
        state={
          status === 'loading' || ownDates?.loading
            ? 'loading'
            : status === 'error'
              ? 'coursesFailed'
              : 'ready'
        }
        canAddDates={ownDates !== null}
        onRetryDates={ownDates?.failed ? ownDates.retry : null}
        inCard={live === null && nextOwn && !examInCard ? nextOwn.id : null}
        className={liveSoon ? 'max-lg:order-last' : undefined}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------
// El día y lo que lleva
// ---------------------------------------------------------------------------------------------------

function DayRow({
  today,
  exam,
  examInCard,
  totals,
}: {
  today: string;
  /** Cuánto falta para el siguiente examen */
  exam: string | null;
  examInCard: boolean;
  totals: StudyTotals;
}) {
  const copy = text.today;
  const stats: { key: string; icon: LucideIcon; value: number; label: string }[] = [
    {
      key: 'streak',
      icon: Flame,
      value: totals.streakDays,
      label: copy.streak(totals.streakDays),
    },
    { key: 'cards', icon: Layers, value: totals.cards, label: copy.cards(totals.cards) },
    { key: 'minutes', icon: Timer, value: totals.minutes, label: copy.minutes(totals.minutes) },
  ];
  return (
    <section
      aria-label={copy.label}
      className="flex min-w-0 flex-col gap-3 max-lg:-order-2 lg:flex-row lg:items-center lg:justify-between lg:gap-8"
    >
      <div className="flex min-w-0 flex-col gap-1.5 lg:items-start">
        <p className="m-0 text-2xl font-bold text-heading">{titleDay(today)}</p>
        {exam ? (
          <div
            data-exam
            className={cn(
              'flex min-w-0 items-center justify-between gap-3 rounded-lg bg-primary-soft py-1 pr-1 pl-3',
              examInCard && 'lg:hidden',
            )}
          >
            <p className="m-0 min-w-0 text-base font-semibold break-words text-heading">{exam}</p>
            <Button asChild size="sm" variant="light" className="min-h-touch shrink-0 lg:min-h-9">
              <Link to={screenPath('calendar')}>
                <CalendarDays aria-hidden />
                {copy.examCta}
              </Link>
            </Button>
          </div>
        ) : null}
      </div>
      <ul
        aria-label={copy.stats}
        className="m-0 grid list-none grid-cols-3 gap-2 p-0 lg:w-[30rem] lg:shrink-0"
      >
        {stats.map(({ key, icon: Icon, value, label }) => (
          <li key={key} className="min-w-0">
            <Link
              to={screenPath('progress')}
              className="press flex min-h-touch items-start gap-2.5 rounded-md px-1 py-1 hover:bg-muted lg:px-2"
            >
              <Icon aria-hidden className="mt-2 hidden size-5 shrink-0 text-primary-ink lg:block" />
              <span className="flex min-w-0 flex-col">
                <span className="min-w-0 text-3xl leading-tight font-extrabold break-words text-fg tabular-nums">
                  {value.toLocaleString('es-MX')}
                </span>{' '}
                <span className="text-xs text-fg-muted">{label}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Un enlace de apoyo con lo que hay del otro lado, por ejemplo cuántos mazos */
function SideLink({
  to,
  label,
  detail,
  icon: Icon,
}: {
  to: string;
  label: string;
  detail?: string;
  icon?: LucideIcon;
}) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-fg-muted">
      <Link
        to={to}
        className="inline-flex min-h-touch items-center gap-1.5 font-semibold text-primary-ink hover:underline lg:min-h-9"
      >
        {Icon ? <Icon aria-hidden className="size-4" /> : null}
        {label}
      </Link>
      {detail ? <span>{detail}</span> : null}
    </span>
  );
}

// ---------------------------------------------------------------------------------------------------
// Sigue donde te quedaste
// ---------------------------------------------------------------------------------------------------

// En el teléfono el cuadro va junto al título, y el avance y los botones van debajo a todo el ancho. Desde sm el cuadro
// ocupa toda la altura, y entre lg y xl se angosta porque la tarjeta comparte el renglón con el repaso
const CLASS_GRID =
  'grid h-full min-w-0 grid-cols-[auto_minmax(0,1fr)] grid-rows-[auto_1fr] gap-x-4 gap-y-3 sm:gap-x-5';
const CLASS_ACTIONS = 'flex min-w-0 flex-col gap-3 max-sm:col-span-2';
const TILE_WIDTH = 'sm:w-44 lg:w-24 xl:w-36';

function ContinueCard({
  entry,
  counts,
  className,
}: {
  entry: HomeClass;
  counts: StudyCounts;
  className?: string;
}) {
  const { lesson, block, subject, after } = entry;
  const id = useId();
  const titleId = useId();
  const copy = text.classes;
  // Abrirla sin ver nada deja 0. Para el alumno es lo mismo que no haberla empezado
  const percent = Math.round(lesson.watchedPercent ?? 0) || null;
  const minutes = lesson.durationSeconds ? Math.max(1, Math.round(lesson.durationSeconds / 60)) : 0;
  return (
    <Card aria-labelledby={id} className={cn('min-w-0', className)}>
      <article aria-labelledby={titleId} className={CLASS_GRID}>
        {/* No hay miniatura por clase, así que va el tinte de su materia, sin dibujo inventado */}
        <span
          aria-hidden
          className={cn(
            'grid size-[4.5rem] place-content-center justify-items-center gap-2 self-start rounded-md sm:row-span-2 sm:h-auto sm:self-stretch',
            TILE_WIDTH,
            SUBJECT_TONE_CLASSES[subjectTone(subject.slug)].tile,
          )}
        >
          <PlayMark className="size-8 sm:size-14" />
          {minutes > 0 ? (
            <span className="hidden text-sm font-semibold sm:block">{copy.minutes(minutes)}</span>
          ) : null}
        </span>
        <div className="flex min-w-0 flex-col gap-1 max-sm:self-center">
          <h2 id={id} className="m-0 text-lg font-bold text-fg">
            {percent === null ? copy.freshTitle : copy.title}
          </h2>
          <h3
            id={titleId}
            className="m-0 text-3xl leading-tight font-extrabold tracking-tight text-balance break-words text-fg max-sm:hyphens-auto sm:text-4xl"
          >
            {lesson.title}
          </h3>
          <p className="m-0 text-base break-words text-fg-muted max-sm:hyphens-auto">
            <span className="font-semibold text-fg">{subject.title}</span>
            {', '}
            <span>{block.title}</span>
          </p>
        </div>
        <div data-class-actions className={CLASS_ACTIONS}>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <ProgressBar
              value={percent ?? 0}
              max={100}
              label={copy.progressLabel(lesson.title, percent ?? 0)}
              className="min-w-24 flex-1"
            />
            <span className="shrink-0 text-sm text-fg-muted tabular-nums">
              {percent === null ? copy.notStarted : copy.progress(percent)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Button asChild>
              <Link to={lessonPath(lesson.id)}>
                {percent === null ? copy.freshCta : copy.cta}
                <span className="sr-only"> {lesson.title}</span>
              </Link>
            </Button>
            {isFeatureEnabled('courseArea') ? (
              <SideLink
                to={screenPath('outlines')}
                icon={NotebookPen}
                label={
                  counts.outlines === 0 ? text.study.outlines.ctaFirst : text.study.outlines.cta
                }
                {...(counts.outlines === 0
                  ? {}
                  : { detail: text.study.outlines.line(counts.outlines, counts.outlineSubjects) })}
              />
            ) : null}
          </div>
          {after ? (
            <Link
              to={lessonPath(after.id)}
              className="mt-auto inline-flex min-h-touch items-center self-start text-sm font-semibold text-primary-ink hover:underline lg:min-h-9"
            >
              {copy.after} {after.title}
            </Link>
          ) : null}
        </div>
      </article>
    </Card>
  );
}

/** Sin clases por continuar. Cargando, con todo visto, sin cursos, sin sesión de la nube, en otro equipo o con error */
function ClassesState({
  status,
  allSeen,
  canAddDates,
  retry,
  loadOrders,
  now,
  className,
}: {
  status: CoursesStatus;
  allSeen: boolean;
  canAddDates: boolean;
  retry: () => void;
  loadOrders: LoadOrders;
  now: Date;
  className?: string;
}) {
  const id = useId();
  // Quien da cursos casi nunca compró uno. Lo suyo está en su panel, así que eso va primero y el catálogo después
  const teaches = usePreferences((state) => state.role === 'instructor');
  const copy = text.classes;
  if (status === 'loading') {
    return (
      <Card aria-labelledby={id} className={cn('min-w-0', className)}>
        <h2 id={id} className="sr-only">
          {copy.title}
        </h2>
        <div role="status" aria-live="polite" className={CLASS_GRID}>
          <span className="sr-only">{text.loading}</span>
          <Skeleton
            className={cn(
              'size-[4.5rem] rounded-md sm:row-span-2 sm:h-full sm:min-h-44',
              TILE_WIDTH,
            )}
          />
          <div className="flex min-w-0 flex-col gap-3">
            <Skeleton className="w-1/3" />
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="w-1/2" />
          </div>
          <div className={CLASS_ACTIONS}>
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-11 w-40 rounded-full" />
          </div>
        </div>
      </Card>
    );
  }
  const failed = status === 'error';
  const done = status === 'ok' && allSeen;
  const shown = failed
    ? { title: copy.errorTitle, body: copy.errorBody, cta: null }
    : status === 'device'
      ? {
          title: copy.deviceTitle,
          body: copy.deviceBody,
          cta: { label: copy.deviceCta, to: accessPaths.devices },
        }
      : done
        ? {
            title: copy.doneTitle,
            body: copy.doneBody,
            cta: { label: copy.doneCta, to: catalogPath },
          }
        : teaches
          ? {
              title: copy.teacherTitle,
              body: copy.teacherBody,
              cta: { label: copy.teacherCta, to: panelsNav.paths.instructor },
            }
          : {
              title: copy.emptyTitle,
              body: copy.emptyBody,
              cta: { label: copy.emptyCta, to: catalogPath },
            };
  const toPanel = shown.cta?.to === panelsNav.paths.instructor;
  return (
    <Card aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-4', className)}>
      <div className="flex flex-col gap-1.5">
        <h2 id={id} className="m-0 text-3xl font-extrabold tracking-tight text-balance text-fg">
          {failed ? <span role="alert">{shown.title}</span> : shown.title}
        </h2>
        <p className="m-0 max-w-reading text-base leading-relaxed text-fg-muted">{shown.body}</p>
        {status === 'ok' && !allSeen ? <PendingPayment load={loadOrders} now={now} /> : null}
      </div>
      {shown.cta ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Button asChild>
            <Link to={shown.cta.to}>
              {shown.cta.label}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
          {/* Con todo visto no sale Tus cursos, así que por aquí se vuelve a sus clases */}
          {done ? <SideLink to={myCoursesPath} label={text.courses.seeAll} /> : null}
          {toPanel ? <SideLink to={catalogPath} label={copy.emptyCta} /> : null}
        </div>
      ) : (
        <Button className="self-start" onClick={retry}>
          {text.retry}
        </Button>
      )}
      {failed || status === 'device' || done ? null : <Meanwhile canAddDates={canAddDates} />}
    </Card>
  );
}

/**
 * El pago que sigue en espera, con la misma lectura y la misma regla que Mis cursos. Mientras carga, si no hay ninguno o
 * si la lectura falla no pinta nada, y la tarjeta queda como estaba
 */
function PendingPayment({ load, now }: { load: LoadOrders; now: Date }) {
  const { state } = useLoaded(load);
  if (state.status !== 'ready' || !state.value.ok) return null;
  if (pendingOrders(state.value.orders, now).length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <p className="m-0 max-w-reading text-base leading-relaxed font-semibold text-fg">
        {text.classes.pendingPayment}
      </p>
      <SideLink to={shellNavText.paths.purchases} label={text.classes.pendingCta} />
    </div>
  );
}

function Meanwhile({ canAddDates }: { canAddDates: boolean }) {
  const copy = text.meanwhile;
  const rows: { to: string; label: string; icon: LucideIcon }[] = [
    { to: screenPath('decks'), label: copy.cards, icon: SquarePlus },
    ...(isFeatureEnabled('courseArea')
      ? [{ to: screenPath('outlines'), label: copy.outlines, icon: NotebookPen }]
      : []),
    ...(canAddDates ? [{ to: screenPath('calendar'), label: copy.dates, icon: CalendarPlus }] : []),
  ];
  return (
    <div className="mt-auto flex flex-col gap-1 border-t border-line pt-3">
      <h3 className="m-0 text-sm font-semibold text-fg">{copy.title}</h3>
      <ul className="m-0 flex list-none flex-col gap-x-6 p-0 sm:flex-row sm:flex-wrap">
        {rows.map((row) => (
          <li key={row.to}>
            <SideLink {...row} />
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------
// Tu repaso de hoy
// ---------------------------------------------------------------------------------------------------

function ReviewCard({
  review,
  counts,
  className,
}: {
  review: TodayReviewData;
  counts: StudyCounts;
  className?: string;
}) {
  const { due, mix, time } = review;
  const id = useId();
  const copy = text.study.review;
  return (
    <Card aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-3', className)}>
      <h2 id={id} className="m-0 text-lg font-bold text-fg">
        {text.study.title}
      </h2>
      {/* Antes de lg es un renglón, la cifra a la izquierda y Repasar a la derecha. La mezcla y el tiempo salen en Repasar */}
      <div
        className={cn(
          'flex gap-x-4 gap-y-3',
          due > 0
            ? 'items-center justify-between lg:flex-col lg:items-stretch lg:justify-start'
            : 'flex-col items-stretch',
        )}
      >
        {due > 0 ? (
          <>
            <p className="m-0 flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span className="text-4xl font-extrabold tracking-tight text-fg tabular-nums lg:text-6xl">
                {due.toLocaleString('es-MX')}
              </span>{' '}
              <span className="text-base text-fg-muted">{copy.due(due)}</span>
            </p>
            {mix ? (
              <div className="max-lg:hidden">
                <Mix mix={mix} />
              </div>
            ) : null}
          </>
        ) : (
          <p className="m-0 max-w-reading text-base text-fg-muted">
            {counts.cards === 0 ? copy.noCards : copy.none}
          </p>
        )}
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1">
          <Button asChild variant="tint">
            <Link to={screenPath('review')} {...(due > 0 ? { state: START_TODAY } : {})}>
              <Layers aria-hidden />
              <span>
                {copy.start}{' '}
                {due > 0 ? <span className="max-lg:sr-only">{copy.count(due)}</span> : null}
              </span>
            </Link>
          </Button>
          {due > 0 && time ? (
            <span className="text-sm text-fg-muted max-lg:hidden">
              {copy.time(
                reviewStudyText.hero.minutes(time.minutes),
                time.measured ? reviewStudyText.hero.measured : reviewStudyText.hero.reference,
              )}
            </span>
          ) : null}
        </div>
      </div>
      <div className="mt-auto max-lg:-my-1.5">
        <SideLink
          to={screenPath('decks')}
          label={text.study.decks.cta}
          detail={text.study.decks.line(counts.cards, counts.decks)}
        />
      </div>
    </Card>
  );
}

/** De qué tipo son, con los mismos nombres y colores de Repasar */
function Mix({ mix }: { mix: Record<CounterKind, number> }) {
  return (
    <div className="flex flex-col gap-2">
      <StackedBar
        className="h-2.5"
        parts={CARD_KINDS.map(({ key, fill }) => ({ key, fill, value: mix[key] }))}
      />
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm text-fg-muted">
        {CARD_KINDS.map(({ key, fill }) => (
          <li key={key} className="flex items-center gap-1.5">
            <span aria-hidden className={cn('size-2.5 rounded-full', fill)} />
            <span className="font-bold text-fg tabular-nums">
              {mix[key].toLocaleString('es-MX')}
            </span>{' '}
            {t.review.counters[key]}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------
// Tus cursos
// ---------------------------------------------------------------------------------------------------

function CoursesCard({
  classes,
  besideLive,
  className,
}: {
  classes: readonly HomeClass[];
  /** En computadora va junto a la sesión en vivo, que es más alta. Los cursos se reparten ese alto para no dejar un hueco */
  besideLive: boolean;
  className?: string;
}) {
  const id = useId();
  const copy = text.courses;
  // Con un solo curso sobra ancho, y su siguiente clase va como botón al extremo
  const only = classes.length === 1;
  return (
    <Card aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id={id} className="m-0 text-lg font-bold text-fg">
          {copy.title}
        </h2>
        <Link
          to={myCoursesPath}
          className="-my-2.5 inline-flex min-h-touch items-center gap-1 text-sm font-semibold text-primary-ink hover:underline lg:-my-1.5 lg:min-h-9"
        >
          {copy.seeAll}
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
      <ul
        className={cn(
          'm-0 grid list-none grid-cols-1 gap-4 p-0 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none',
          besideLive && 'lg:flex-1 lg:grid-flow-row lg:content-evenly lg:gap-3',
        )}
      >
        {classes.map(({ subject, lesson }) => {
          const percent = courseProgress(subject);
          return (
            <li
              key={subject.id}
              className={cn('flex min-w-0 items-center gap-3', only && 'flex-wrap gap-x-4')}
            >
              <div className={cn('shrink-0', only && besideLive && 'lg:[zoom:1.6]')}>
                <ProgressRing
                  percent={percent}
                  label={copy.ring(subject.title, percent)}
                  size={60}
                />
              </div>
              <div
                className={cn(
                  'flex min-w-0 flex-col',
                  only && 'flex-[1_1_10rem]',
                  besideLive &&
                    !only &&
                    'lg:grid lg:flex-1 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-x-4',
                )}
              >
                <span
                  className={cn(
                    'flex items-center gap-1.5 text-base font-semibold text-fg',
                    only && besideLive && 'lg:text-lg',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'size-2.5 shrink-0 rounded-full',
                      SUBJECT_TONE_CLASSES[subjectTone(subject.slug)].solid,
                    )}
                  />
                  {subject.title}
                </span>
                <span aria-hidden className="text-xs text-fg-muted">
                  {copy.scope}
                </span>
                {only ? null : (
                  <Link
                    to={lessonPath(lesson.id)}
                    className={cn(
                      'inline-flex min-h-touch items-center text-sm font-semibold text-primary-ink hover:underline lg:min-h-8',
                      // En su propio renglón del curso, al extremo y a media altura
                      besideLive && 'lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-w-70',
                    )}
                  >
                    {copy.next(lesson.title)}
                  </Link>
                )}
              </div>
              {only ? (
                <Button
                  asChild
                  variant="light"
                  size="sm"
                  className="h-auto min-h-touch max-w-full whitespace-normal max-sm:w-full lg:min-h-9"
                >
                  <Link to={lessonPath(lesson.id)}>{copy.next(lesson.title)}</Link>
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
