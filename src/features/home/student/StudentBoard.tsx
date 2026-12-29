// El Inicio del alumno de pregrado, de la lámina 9 que dibujó Ricardo el 28 de diciembre de 2026. A la izquierda Tus
// clases y Tus fechas importantes, a la derecha Tu estudio (tarjetas, mazos, apuntes y Modo enfoque) y Tu constancia,
// con el mapa siempre a la vista. En el teléfono van uno debajo del otro. Cada bloque carga, se vacía y falla por su
// cuenta, así que un fallo de la nube no tumba la pantalla. Nada aquí pronostica calificaciones.
// Las cuatro cifras, los accesos y los paneles de antes ya no van. Recomendados para ti vive en Mis cursos
import { ArrowRight, Check, Layers, LibraryBig, NotebookPen } from 'lucide-react';
import { useId, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { MyCourseLessonsResult } from '@/data/catalog/myCourses';
import type { StudentDate } from '@/data/catalog/studentDates';
import { defaultLoadCourseLessons, type LoadCourseLessons } from '@/features/store/loaders';
import { EXPIRY_WARNING_DAYS } from '@/features/store/expiry';
import { catalogPath, coursePath, lessonPath, myCoursesPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { useResolvedSubjects } from '@/features/store/useResolvedSubjects';
import { t } from '@/i18n/es-MX';
import { landingLaneText } from '@/i18n/lanes/landing';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { PillCard } from '@/ui/components/pill-card';
import { PlayMark } from '@/ui/components/play-mark';
import { ProgressBar } from '@/ui/components/progress-bar';
import { Skeleton } from '@/ui/components/skeleton';
import { continueView, homeClasses, homeDates, type HomeClass, type HomeDate } from './boardModel';

const text = t.lanes.homeStudent;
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

/** Las fechas que el alumno anotó en su Calendario */
export interface OwnDates {
  dates: readonly StudentDate[];
  loading: boolean;
  /** No se pudieron leer. Las fechas son las últimas que este equipo conoce */
  failed: boolean;
  retry: () => void;
}

export interface StudentBoardProps {
  /** Las tarjetas que tocan hoy, del Inicio */
  dueCards: number;
  counts: StudyCounts;
  /** El día de estudio de hoy, AAAA-MM-DD */
  today: string;
  /** null con la bandera studentDates apagada. Entonces solo salen los vencimientos de sus cursos */
  ownDates?: OwnDates | null;
  /** El Pomodoro compacto, ya armado por el Inicio con la sesión */
  focusTimer?: ReactNode;
  /** El mapa de actividad */
  heatmap: ReactNode;
  loadCourseLessons?: LoadCourseLessons;
  /** La última clase que abrió el alumno en este navegador, para que Continuar vuelva a ella */
  lastLessonId?: string | null;
  now?: () => Date;
}

/** Lo que dice la carga de los cursos del alumno, ya sin las ramas de error de la nube */
interface CoursesView {
  status: 'loading' | 'error' | 'device' | 'signedOut' | 'ok';
}

export function StudentBoard({
  dueCards,
  counts,
  today,
  ownDates = null,
  focusTimer = null,
  heatmap,
  loadCourseLessons = defaultLoadCourseLessons,
  lastLessonId = null,
  now = () => new Date(),
}: StudentBoardProps) {
  const { state: loaded, retry: retryCourses } = useLoaded(loadCourseLessons);
  const current = now();

  const result: MyCourseLessonsResult | null = loaded.status === 'ready' ? loaded.value : null;
  const view: CoursesView = {
    status:
      loaded.status !== 'ready'
        ? loaded.status
        : loaded.value.ok
          ? 'ok'
          : loaded.value.reason === 'device'
            ? 'device'
            : loaded.value.reason === 'unauthorized'
              ? 'signedOut'
              : 'error',
  };
  const serverSubjects = useMemo(() => (result?.ok ? result.courses.subjects : []), [result]);
  // El avance del servidor, completado con lo que guardó este dispositivo
  const subjects = useResolvedSubjects(serverSubjects);
  const classes = useMemo(() => homeClasses(subjects, lastLessonId), [subjects, lastLessonId]);
  const allSeen = useMemo(() => continueView(subjects).kind === 'done', [subjects]);
  const dates = useMemo(
    () => homeDates(ownDates?.dates ?? [], subjects, today, current),
    // El reloj cambia en cada render, pero los días solo importan al cargar los cursos o las fechas
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el reloj cambia en cada pintura y no debe recalcular
    [ownDates?.dates, subjects, today],
  );

  return (
    <div className="grid min-w-0 grid-cols-1 gap-y-8 lg:grid-cols-[minmax(0,435fr)_1px_minmax(0,480fr)] lg:gap-x-7 lg:gap-y-6">
      <Block
        title={text.classes.title}
        link={
          view.status === 'ok' && subjects.length > 0
            ? { to: myCoursesPath, label: text.classes.seeAll }
            : null
        }
      >
        {classes.length > 0 ? (
          classes.map((entry) => <ClassCard key={entry.lesson.id} entry={entry} />)
        ) : (
          <ClassesState view={view} allSeen={allSeen} retry={retryCourses} />
        )}
      </Block>
      <div aria-hidden className="row-span-2 mt-12 hidden bg-line lg:block" />
      <Block title={text.study.title}>
        <TodayReview dueCards={dueCards} />
        <Tools counts={counts} />
        {focusTimer}
      </Block>
      <Block
        title={text.dates.title}
        link={{ to: screenPath('calendar'), label: text.dates.seeAll }}
      >
        <Dates
          rows={dates}
          loading={view.status === 'loading' || (ownDates?.loading ?? false)}
          own={ownDates}
          coursesFailed={view.status === 'error'}
        />
      </Block>
      <Block title={text.constancy.title}>{heatmap}</Block>
    </div>
  );
}

/** Un bloque de la lámina, con su título en marino y su enlace al final */
function Block({
  title,
  link = null,
  children,
}: {
  title: string;
  link?: { to: string; label: string } | null;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-4">
      <h2 id={id} className="m-0 text-base leading-tight font-semibold text-heading">
        {title}
      </h2>
      {children}
      {link ? (
        <Link
          to={link.to}
          className="-mt-2 inline-flex min-h-6 items-center self-end text-xs font-semibold text-primary-ink"
        >
          <span aria-hidden>+&nbsp;&nbsp;</span>
          <span className="underline underline-offset-4">{link.label}</span>
        </Link>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------
// Tus clases
// ---------------------------------------------------------------------------------------------------

function ClassCard({ entry }: { entry: HomeClass }) {
  const { lesson, subject, after } = entry;
  const id = useId();
  const copy = text.classes;
  const percent = lesson.watchedPercent === null ? null : Math.round(lesson.watchedPercent);
  return (
    <PillCard
      id={id}
      as="article"
      title={lesson.title}
      icon={<PlayMark />}
      line={subject.title}
      className="lg:gap-3"
    >
      <div className="flex min-w-0 items-center gap-2">
        <ProgressBar
          value={percent ?? 0}
          max={100}
          label={copy.progressLabel(lesson.title, percent ?? 0)}
          className="min-w-0 flex-1"
        />
        <span className="shrink-0 text-[0.6875rem] text-fg-muted">
          {percent === null ? copy.notStarted : copy.progress(percent)}
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          asChild
          size="sm"
          variant="approve"
          className="shrink-0 px-5 text-xs max-lg:min-h-touch"
        >
          <Link to={lessonPath(lesson.id)}>
            {copy.cta}
            <span className="sr-only"> {lesson.title}</span>
          </Link>
        </Button>
        {after ? (
          <Link
            to={lessonPath(after.id)}
            className="min-w-0 flex-1 basis-40 truncate py-1 text-xs font-bold text-primary-ink hover:underline"
          >
            {copy.after} {after.title}
          </Link>
        ) : null}
      </div>
    </PillCard>
  );
}

/** Sin clases por continuar. Cargando, con todo visto, sin cursos, sin sesión de la nube, en otro equipo o con error */
function ClassesState({
  view,
  allSeen,
  retry,
}: {
  view: CoursesView;
  allSeen: boolean;
  retry: () => void;
}) {
  const id = useId();
  const copy = text.classes;
  if (view.status === 'loading') {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-4">
        <span className="sr-only">{text.loading}</span>
        {[0, 1].map((row) => (
          <Skeleton key={row} className="h-[9.4rem] w-full rounded-[1.6rem] lg:rounded-[2.5rem]" />
        ))}
      </div>
    );
  }
  if (view.status === 'error') {
    return (
      <PillCard
        id={id}
        title={<span role="alert">{copy.errorTitle}</span>}
        icon={<PlayMark />}
        line={copy.errorBody}
      >
        <Button size="sm" className="self-start" onClick={retry}>
          {text.retry}
        </Button>
      </PillCard>
    );
  }
  const shown =
    view.status === 'device'
      ? {
          title: copy.deviceTitle,
          body: copy.deviceBody,
          cta: copy.deviceCta,
          to: accessPaths.devices,
        }
      : allSeen
        ? { title: copy.doneTitle, body: copy.doneBody, cta: copy.doneCta, to: catalogPath }
        : { title: copy.emptyTitle, body: copy.emptyBody, cta: copy.emptyCta, to: catalogPath };
  return (
    <PillCard id={id} title={shown.title} icon={<PlayMark />} line={shown.body}>
      {view.status !== 'device' && !allSeen ? (
        // Lo mismo que promete la portada, para que el primer Inicio también venda
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0 text-xs">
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
      <Button asChild size="sm" className="self-start max-lg:min-h-touch">
        <Link to={shown.to}>
          {shown.cta}
          <ArrowRight aria-hidden />
        </Link>
      </Button>
    </PillCard>
  );
}

// ---------------------------------------------------------------------------------------------------
// Tu estudio
// ---------------------------------------------------------------------------------------------------

const toolButton = 'px-5 text-xs max-lg:min-h-touch';

function TodayReview({ dueCards }: { dueCards: number }) {
  const copy = text.study.review;
  const id = useId();
  return (
    <PillCard
      id={id}
      title={copy.title}
      icon={<Layers />}
      line={dueCards === 0 ? copy.none : copy.due(dueCards)}
      actions={
        <Button asChild size="sm" variant="approve" className={cn(toolButton, 'min-w-[7.8rem]')}>
          <Link to={screenPath('review')}>{copy.start}</Link>
        </Button>
      }
    />
  );
}

/** Tus mazos y Tus apuntes, lado a lado y sin borde */
function Tools({ counts }: { counts: StudyCounts }) {
  const decksId = useId();
  const outlinesId = useId();
  const { decks, outlines } = text.study;
  const withOutlines = isFeatureEnabled('courseArea');
  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 px-4 sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-line lg:px-5">
      <PillCard
        plain
        id={decksId}
        title={decks.title}
        icon={<LibraryBig />}
        line={decks.line(counts.cards, counts.decks)}
        className={withOutlines ? 'sm:pr-7' : undefined}
      >
        <Button asChild size="sm" variant="approve" className={toolButton}>
          <Link to={screenPath('decks')}>{decks.cta}</Link>
        </Button>
      </PillCard>
      {withOutlines ? (
        <PillCard
          plain
          id={outlinesId}
          title={outlines.title}
          icon={<NotebookPen />}
          line={outlines.line(counts.outlines, counts.outlineSubjects)}
          className="sm:pl-7"
        >
          <Button asChild size="sm" variant="approve" className={toolButton}>
            <Link to={screenPath('outlines')}>{outlines.cta}</Link>
          </Button>
        </PillCard>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------
// Tus fechas importantes
// ---------------------------------------------------------------------------------------------------

const longDay = (day: string): string =>
  new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));

function Dates({
  rows,
  loading,
  own,
  coursesFailed,
}: {
  rows: readonly HomeDate[];
  loading: boolean;
  own: OwnDates | null;
  /** Sin los cursos no se sabe cuándo vencen. Reintentar está en Mis cursos, en esta misma pantalla */
  coursesFailed: boolean;
}) {
  const copy = text.dates;
  return (
    <>
      {rows.length > 0 ? (
        <ul aria-label={copy.listLabel} className="m-0 flex list-none flex-col gap-1 p-0">
          {rows.map((row) => (
            <DateRow key={row.id} row={row} />
          ))}
        </ul>
      ) : loading ? (
        <div role="status" aria-live="polite" className="flex flex-col gap-3">
          <span className="sr-only">{text.loading}</span>
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-9 w-full" />
          ))}
        </div>
      ) : own?.failed ? null : (
        <p className="m-0 max-w-prose text-sm text-fg-muted">
          {coursesFailed ? copy.coursesFailed : own ? copy.empty : copy.emptyExpiry}
        </p>
      )}
      {own?.failed ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="m-0 text-sm text-danger">
            {copy.failed}
          </p>
          <Button variant="ghost" size="sm" onClick={own.retry}>
            {text.retry}
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** Una fecha con su triángulo. Al abrirla dice cuánto falta, la nota del alumno y a dónde ir */
function DateRow({ row }: { row: HomeDate }) {
  const copy = text.dates;
  const soon = row.kind === 'expiry' && row.days <= EXPIRY_WARNING_DAYS;
  const what = row.kind === 'expiry' ? copy.expiry(row.title) : row.title;
  return (
    <li>
      <details className="group min-w-0">
        <summary className="flex cursor-pointer list-none gap-2 rounded-md py-1 outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-focus max-lg:min-h-touch [&::-webkit-details-marker]:hidden">
          <span
            aria-hidden
            className="mt-[0.3rem] h-0 w-0 shrink-0 border-y-[0.32rem] border-l-[0.6rem] border-y-transparent border-l-fg transition-transform group-open:rotate-90 motion-reduce:transition-none"
          />
          <span className="flex min-w-0 flex-col">
            <span className="text-[0.8125rem] leading-snug font-extrabold text-fg">
              {longDay(row.day)}
            </span>
            <span className={cn('text-xs', soon ? 'font-semibold text-warning' : 'text-fg-muted')}>
              {what}
            </span>
          </span>
        </summary>
        <div className="flex flex-col gap-1 pb-2 pl-[1.1rem] text-xs text-fg-muted">
          <span>{copy.days(row.days)}</span>
          {row.note ? <span className="break-words text-fg">{row.note}</span> : null}
          {row.slug ? (
            <span>
              {copy.buyAgain}{' '}
              <Link
                to={coursePath(row.slug)}
                aria-label={copy.seeCourseFor(row.title)}
                className="font-semibold text-primary-ink underline underline-offset-4"
              >
                {copy.seeCourse}
              </Link>
            </span>
          ) : null}
        </div>
      </details>
    </li>
  );
}
