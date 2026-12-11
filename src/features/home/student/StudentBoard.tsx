// El tablero del Inicio del alumno de pregrado (replanteo del 10 de diciembre de 2026). Se adelanta a lo que sigue,
// en este orden: Continuar, Tu repaso de hoy, Lo que sigue, Mis cursos, Recomendados para ti y el mapa de actividad.
// Cada bloque carga, se vacía y falla por su cuenta, así que un fallo de la nube no tumba la pantalla. Sin nube o
// sin sesión de la nube, los bloques de cursos invitan al catálogo y el repaso sigue funcionando con los datos locales.
// Nada aquí pronostica calificaciones ni resultados de examen
import { CalendarClock, CalendarDays, Layers, ListChecks, type LucideIcon } from 'lucide-react';
import { useId, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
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

export interface StudentBoardProps {
  /** Las tarjetas que tocan hoy, del Inicio */
  dueCards: number;
  /** null si todavía no se puede pronosticar */
  cards: NextUpCards | null;
  /** Las tarjetas de estado, meta y carga, ya armadas por el Inicio */
  reviewDetails: ReactNode;
  /** El mapa de actividad, al final */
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
  reviewDetails,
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

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <ContinueBlock view={view} where={where} retry={retryCourses} />
      <TodayReview dueCards={dueCards}>{reviewDetails}</TodayReview>
      <NextUpBlock view={view} rows={rows} retry={retryCourses} />
      <CoursesBlock view={view} courses={courses} retry={retryCourses} />
      <RecommendedBlock
        view={view}
        store={store}
        subjects={subjects}
        now={current}
        retry={retryStore}
      />
      {heatmap}
    </div>
  );
}

/** Un grupo del tablero con su h2 y, a la derecha, un enlace a la sección completa */
function BoardGroup({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="group-title">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------
// 1. Continuar
// ---------------------------------------------------------------------------------------------------

const onNavy = 'bg-white text-primary hover:bg-white/90 active:bg-white/80';

function ContinueBlock({
  view,
  where,
  retry,
}: {
  view: CoursesView;
  where: ReturnType<typeof continueView>;
  retry: () => void;
}) {
  const id = useId();
  const copy = text.continue;

  if (view.status === 'loading') {
    // Misma altura que el bloque ya cargado, para que la pantalla no salte
    return (
      <Card tone="navy" aria-labelledby={id} lift={false} className="flex min-h-56 flex-col gap-4">
        <h2 id={id} className="text-sm font-bold text-primary-fg/80">
          {copy.title}
        </h2>
        <div role="status" aria-live="polite" className="flex flex-col gap-4">
          <span className="sr-only">{text.loading}</span>
          <Skeleton className="h-4 w-1/3 bg-primary-fg/20" />
          <Skeleton className="h-8 w-4/5 bg-primary-fg/20" />
          <Skeleton className="h-2.5 w-full bg-primary-fg/20" />
          <Skeleton className="h-11 w-44 rounded-full bg-primary-fg/20" />
        </div>
      </Card>
    );
  }

  if (view.status === 'ok' && where.kind === 'lesson') {
    const { lesson, block, subject } = where;
    const percent = lesson.watchedPercent === null ? null : Math.round(lesson.watchedPercent);
    return (
      <Card tone="navy" aria-labelledby={id} lift={false} className="flex min-h-56 flex-col gap-4">
        <h2 id={id} className="text-sm font-bold text-primary-fg/80">
          {copy.title}
        </h2>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm text-primary-fg/80">
            {subject.title}, {block.title}
          </p>
          <h3 className="font-display text-2xl leading-tight font-extrabold text-balance sm:text-3xl">
            {lesson.title}
          </h3>
        </div>
        <div className="flex max-w-xl flex-col gap-1.5">
          <ProgressBar
            value={percent ?? 0}
            max={100}
            label={copy.progressLabel(lesson.title, percent ?? 0)}
            // Sobre el marino el riel claro de siempre se lee como barra llena
            className="bg-white/25"
          />
          <p className="text-sm text-primary-fg/80">
            {percent === null ? copy.notStarted : copy.progress(percent)}
          </p>
        </div>
        <Button asChild className={cn('mt-auto self-start', onNavy)}>
          <Link to={lessonPath(lesson.id)}>
            {copy.cta}
            <span className="sr-only"> {lesson.title}</span>
          </Link>
        </Button>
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
    <Card tone="navy" aria-labelledby={id} lift={false} className="flex min-h-56 flex-col gap-3">
      <h2 id={id} className="text-sm font-bold text-primary-fg/80">
        {copy.title}
      </h2>
      {shown ? (
        <>
          <p className="font-display text-2xl leading-tight font-extrabold text-balance sm:text-3xl">
            {shown.title}
          </p>
          <p className="max-w-prose text-primary-fg/80">{shown.body}</p>
          <Button asChild className={cn('mt-auto self-start', onNavy)}>
            <Link to={shown.to}>{shown.cta}</Link>
          </Button>
        </>
      ) : (
        <>
          <p role="alert" className="font-display text-2xl leading-tight font-extrabold">
            {copy.errorTitle}
          </p>
          <p className="max-w-prose text-primary-fg/80">{copy.errorBody}</p>
          <Button className={cn('mt-auto self-start', onNavy)} onClick={retry}>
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

function TodayReview({ dueCards, children }: { dueCards: number; children: ReactNode }) {
  const copy = text.review;
  return (
    <BoardGroup title={copy.title}>
      <Card tone="cream" lift={false} role="group" aria-label={copy.dueLabel}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          {dueCards === 0 ? (
            <p className="m-0 text-lg font-bold text-heading">{copy.none}</p>
          ) : (
            <p className="m-0 flex min-w-0 items-baseline gap-3">
              <span className="font-display text-5xl leading-none font-extrabold tracking-tight text-heading tabular-nums">
                {dueCards.toLocaleString('es-MX')}
              </span>
              <span className="text-base font-semibold text-fg">{copy.dueWord(dueCards)}</span>
            </p>
          )}
          <Button asChild variant={dueCards === 0 ? 'secondary' : 'primary'}>
            <Link to={screenPath('review')}>{dueCards === 0 ? copy.startEmpty : copy.start}</Link>
          </Button>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-4 sm:gap-6">
          {children}
        </div>
      </Card>
    </BoardGroup>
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
}: {
  view: CoursesView;
  rows: NextUpRow[];
  retry: () => void;
}) {
  const copy = text.next;
  return (
    <BoardGroup title={copy.title}>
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
        <Card lift={false} className="p-2 sm:p-3">
          <ul className="m-0 flex list-none flex-col p-0">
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
    <li className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-2.5 sm:px-3">
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-ink [&_svg]:size-5"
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
}: {
  view: CoursesView;
  courses: ReturnType<typeof homeCourses>;
  retry: () => void;
}) {
  const copy = text.courses;
  const shown = courses.slice(0, HOME_COURSES_LIMIT);
  const extra = courses.length - shown.length;
  return (
    <BoardGroup
      title={copy.title}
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
            className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2"
          >
            {shown.map((course) => (
              <li key={course.id} className="flex min-w-0">
                <Card
                  lift={false}
                  className="relative flex w-full min-w-0 flex-col gap-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-focus"
                >
                  <p className="m-0 text-sm text-fg-muted">{course.subjectTitle}</p>
                  <h3 className="m-0 text-lg leading-snug font-bold text-fg">
                    <Link
                      to={lessonPath(course.lessonId)}
                      className="inline-flex min-h-11 items-center outline-none after:absolute after:inset-0 after:content-['']"
                    >
                      {course.title}
                    </Link>
                  </h3>
                  <ProgressBar
                    value={course.percent}
                    max={100}
                    label={copy.progressLabel(course.title, course.percent)}
                  />
                  <p className="m-0 flex flex-wrap justify-between gap-x-3 text-sm text-fg-muted">
                    <span>{copy.progress(course.percent)}</span>
                    <span>{copy.lessons(course.seen, course.total)}</span>
                  </p>
                </Card>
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
        <EmptyState title={copy.emptyTitle} description={copy.emptyBody} />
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
