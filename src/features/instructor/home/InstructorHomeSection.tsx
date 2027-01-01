// Resumen del Panel del instructor. Su encabezado, sus cifras, lo que tiene por atender, la actividad por semana, sus cursos,
// donde peor les va a sus alumnos, sus reseñas y los exámenes que se acercan. Cada lectura va por su lado y una que falla se
// queda en su tarjeta. En el teléfono el orden es cifras, por atender, gráfica y lo demás. Las columnas son independientes,
// para que cada tarjeta mida lo que trae. En computadora las reseñas y los exámenes van donde las columnas terminen parejas
// (balance.ts). Sin gráfica y en pantallas angostas toman su lugar en la columna ancha
import { ChevronRight, Star, Video } from 'lucide-react';
import { lazy, Suspense, use, useState } from 'react';
import { Link } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { subjectLook } from '@/features/catalog/next/subjectLook';
import { Muted } from '@/features/shared/panels/HomeCard';
import { sectionPath } from '@/features/shared/panels/panelSections';
import { coursePath } from '@/features/store/paths';
import { boardsText } from '@/i18n/lanes/boards';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav, TAB_PARAM } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { useCardNesting } from '@/ui/components/cardNesting';
import { SubjectTile } from '@/ui/components/subject-tile';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { CalibratingNote } from '@/ui/states/states';
import { openCourseForm } from '../courseList';
import { fromInstructor } from '../courseOrigin';
import { StatusBadge } from '../InstructorShared';
import { text as panelText } from '../instructorState';
import type { Spot } from './balance';
import { Figures } from './Figures';
import type { HomeCourse, HomeDates, HomeQuizzes, HomeReviews, HomeStudents } from './homeData';
import { InstructorHomeContext } from './homeContext';
import { InstructorHeader } from './InstructorHeader';
import { SummaryCard } from './SummaryCard';
import { SURFACE } from './surface';
import { toAttend, type ToAttend } from './toAttend';
import { ToAttendCard } from './ToAttendCard';
import { useBalance } from './useBalance';
import { useReading, type ReadingState } from './useReading';

// La gráfica solo se descarga cuando hay de dónde leer la actividad
const ActivityChart = lazy(async () => ({
  default: (await import('./ActivityChart')).ActivityChart,
}));

const text = panelHomeText.instructor;
const ids = panelsNav.instructorPanels;
const studentTabs = panelsNav.instructorTabs.students;
const to = (id: string) => sectionPath(panelsNav.paths.instructor, id);
const studentsTab = (tab: string) => `${to(ids.students)}?${TAB_PARAM}=${tab}`;
const livePath = `${to(ids.profile)}?${TAB_PARAM}=${panelsNav.instructorTabs.profile.support}`;

/** Cuántos cursos caben en la tarjeta. Los demás están en Mis cursos */
const COURSES_ON_CARD = 6;

/** Desde aquí Resumen tiene dos columnas, el xl de Tailwind */
const WIDE_QUERY = '(min-width: 80rem)';

export function InstructorHomeSection() {
  const readers = use(InstructorHomeContext);
  const visit = useCardNesting()?.visit ?? 0;
  const withProfile = isFeatureEnabled('instructorProfiles');
  const withDates = isFeatureEnabled('studentDates');
  const withReviews = isFeatureEnabled('courseReviews');
  const courses = useReading(readers.courses, visit);
  const students = useReading(readers.students, visit);
  const sales = useReading(readers.sales, visit);
  const quizzes = useReading(readers.quizzes, visit);
  const profile = useReading(withProfile ? readers.profile : undefined, visit);
  const reviews = useReading(withReviews ? readers.reviews : undefined, visit);
  const dates = useReading(withDates ? readers.dates : undefined, visit);
  const activity = useReading(readers.activity, visit);

  // Mientras carga por primera vez no sale, para no aparecer y luego irse si falta la función. Al reintentar se queda
  const [hasChart, setHasChart] = useState(false);
  const charted =
    activity.state.status === 'loading' ? hasChart : activity.state.status !== 'missing';
  if (charted !== hasChart) setHasChart(charted);

  // Espera también al perfil, para que la lista no crezca después de leerla. Si el perfil falla, salen los cursos
  const attend: ReadingState<ToAttend> =
    courses.state.status !== 'ready'
      ? courses.state
      : profile.state.status === 'loading'
        ? { status: 'loading' }
        : {
            status: 'ready',
            value: toAttend(
              courses.state.value,
              profile.state.status === 'ready' ? profile.state.value : null,
            ),
          };

  const wide = useMediaQuery(WIDE_QUERY);
  const { at, setGrid } = useBalance(wide);

  const reviewsCard = withReviews ? (
    <SummaryCard card="reviews" title={text.reviews.title} reading={reviews}>
      {(value) => <Reviews reviews={value} />}
    </SummaryCard>
  ) : null;
  const datesCard = withDates ? (
    <SummaryCard
      card="dates"
      title={text.dates.title}
      note={text.dates.period}
      link={{
        to: studentsTab(studentTabs.dates),
        label: text.dates.link,
        fullLabel: text.dates.linkLabel,
      }}
      reading={dates}
    >
      {(value) => <Dates dates={value} />}
    </SummaryCard>
  ) : null;

  // Dónde va cada una. En computadora lo dice balance, y en lo angosto lo de siempre, según haya gráfica
  const spots = wide
    ? at
    : ({
        reviews: hasChart ? 'side' : 'courses',
        dates: hasChart ? 'side' : 'quizzes',
      } as const);
  const extras = (spot: Spot) => (
    <>
      {spots.reviews === spot ? reviewsCard : null}
      {spots.dates === spot ? datesCard : null}
    </>
  );
  const aside = [
    spots.reviews === 'side' ? reviewsCard : null,
    spots.dates === 'side' ? datesCard : null,
  ].some((one) => one !== null);

  return (
    <>
      <InstructorHeader
        state={profile.state}
        courses={courses.state.status === 'ready' ? courses.state.value.courses.length : null}
      />
      <Figures students={students} sales={sales} />
      {isFeatureEnabled('courseSupport') ? <LiveLine /> : null}
      <div
        ref={setGrid}
        className="grid items-start gap-5 xl:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)] xl:grid-rows-[auto_1fr]"
      >
        <ToAttendCard
          reading={{ state: attend, retry: courses.retry }}
          pricesUnread={courses.state.status === 'ready' && courses.state.value.pricesUnread}
          onRetryProfile={profile.state.status === 'failed' ? profile.retry : undefined}
          className="min-w-0 xl:col-start-2 xl:row-start-1"
        />
        <div className="flex min-w-0 flex-col gap-5 xl:col-start-1 xl:row-span-2 xl:row-start-1">
          {hasChart ? (
            <Suspense fallback={null}>
              <ActivityChart reading={activity} />
            </Suspense>
          ) : null}
          <div className="grid items-start gap-5 md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-5">
              <SummaryCard
                card="courses"
                title={text.courses.title}
                link={{
                  to: to(ids.courses),
                  label: text.courses.link,
                  fullLabel: text.courses.linkLabel,
                }}
                reading={courses}
              >
                {(value) => (
                  <Courses
                    courses={value.courses}
                    students={students.state.status === 'ready' ? students.state.value : null}
                  />
                )}
              </SummaryCard>
              {extras('courses')}
            </div>
            <div className="flex min-w-0 flex-col gap-5">
              <SummaryCard
                card="quizzes"
                title={text.quizzes.title}
                link={{
                  to: studentsTab(studentTabs.results),
                  label: text.quizzes.link,
                  fullLabel: text.quizzes.linkLabel,
                }}
                reading={quizzes}
              >
                {(value) => <Quizzes quizzes={value} />}
              </SummaryCard>
              {extras('quizzes')}
            </div>
          </div>
        </div>
        {aside ? (
          <div className="grid items-start gap-5 md:grid-cols-2 xl:col-start-2 xl:row-start-2 xl:grid-cols-1">
            {extras('side')}
          </div>
        ) : null}
      </div>
    </>
  );
}

/** La sesión en vivo no se lee aquí. Solo se dice dónde se cambia, con el nombre que lleva su pestaña */
function LiveLine() {
  return (
    <Link
      to={livePath}
      className={cn(
        SURFACE,
        'flex min-h-touch items-center gap-3 py-2 hover:bg-muted sm:px-4 sm:py-2',
      )}
    >
      <Video aria-hidden className="size-5 shrink-0 text-primary-ink" />
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 text-base">
        <span className="font-semibold text-fg">{boardsText.instructor.tabs.support}</span>
        <span className="text-sm text-fg-muted">{text.live}</span>
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-primary-ink" />
    </Link>
  );
}

/** Cuánto tiene un curso y cuántos entran. Lo que le falta ya lo dice Por atender, y aquí no se repite */
function sizeOf({ id, status, lessons }: HomeCourse, students: HomeStudents | null): string {
  if (lessons === null) return text.courses.unread;
  const size = lessons.total === 0 ? text.courses.noLessons : text.courses.lessons(lessons.total);
  if (!students) return size;
  const accesses = students.byCourse.find((course) => course.id === id)?.students ?? 0;
  // Uno que no se vende casi nunca tiene accesos. Con la lista cortada, cero no es un dato
  const known = accesses > 0 || (status === 'published' && !students.more);
  return known ? `${size}, ${text.courses.accesses(accesses, students.more)}` : size;
}

function Courses({
  courses,
  students,
}: {
  courses: readonly HomeCourse[];
  /** null mientras no se sabe cuántos entran */
  students: HomeStudents | null;
}) {
  if (courses.length === 0) {
    return (
      <>
        <Muted>{text.courses.empty}</Muted>
        <Button asChild className="self-start">
          <Link to={to(ids.courses)} state={openCourseForm}>
            {text.header.createFirst}
          </Link>
        </Button>
      </>
    );
  }
  const rest = courses.length - COURSES_ON_CARD;
  return (
    <>
      <ul aria-label={text.courses.title} className="m-0 flex list-none flex-col gap-1 p-0">
        {courses.slice(0, COURSES_ON_CARD).map((course) => (
          <li
            key={course.id}
            className="relative -mx-2 flex min-h-touch items-center gap-3 rounded-md px-2 py-1 hover:bg-muted"
          >
            <SubjectTile {...subjectLook(course.slug)} size="sm" />
            <span className="flex min-w-0 flex-1 flex-col">
              <Link
                to={panelText.subjectPath(course.id)}
                state={{ ...fromInstructor, slug: course.slug }}
                className="text-base font-semibold break-words text-fg after:absolute after:inset-0 after:rounded-md after:content-['']"
              >
                {course.title}
              </Link>
              <Muted>{sizeOf(course, students)}</Muted>
            </span>
            <StatusBadge status={course.status} masculine />
          </li>
        ))}
      </ul>
      {rest > 0 ? <Muted>{text.courses.more(rest)}</Muted> : null}
    </>
  );
}

function Quizzes({ quizzes }: { quizzes: HomeQuizzes }) {
  if (quizzes.quizzes === 0) return <Muted>{text.quizzes.noQuizzes}</Muted>;
  if (quizzes.attempts === 0) return <Muted>{text.quizzes.noAttempts}</Muted>;
  return (
    <>
      {quizzes.hardest.length === 0 ? (
        <CalibratingNote
          current={quizzes.closest}
          target={quizzes.minAttempts}
          unit={text.quizzes.unit}
        />
      ) : (
        <ul aria-label={text.quizzes.title} className="m-0 flex list-none flex-col gap-3 p-0">
          {quizzes.hardest.map((quiz) => (
            <li key={quiz.id} className="flex flex-col gap-1.5">
              <span className="text-base font-semibold break-words text-fg">{quiz.title}</span>
              <span className="flex items-center gap-3">
                {/* El porcentaje va escrito a un lado, así que la barra es adorno */}
                <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-indicator"
                    style={{ width: `${String(Math.min(100, Math.max(0, quiz.average)))}%` }}
                  />
                </span>
                <span className="shrink-0 text-sm text-fg-muted tabular-nums">
                  {text.quizzes.average(quiz.average)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Muted>{text.quizzes.attempts(quizzes.attempts)}</Muted>
    </>
  );
}

function Reviews({ reviews: { latest, partial } }: { reviews: HomeReviews }) {
  return (
    <>
      {latest.length === 0 && !partial ? <Muted>{text.reviews.empty}</Muted> : null}
      {latest.length > 0 ? (
        <ul
          aria-label={text.reviews.title}
          className="m-0 flex list-none flex-col divide-y divide-line p-0"
        >
          {latest.map((review) => (
            <li key={review.key} className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
              <span className="flex items-start justify-between gap-3 text-sm">
                <span className="min-w-0 break-words text-fg-muted">
                  {text.reviews.by(review.name)}{' '}
                  <Link
                    to={coursePath(review.slug)}
                    className="font-semibold text-primary-ink underline-offset-4 hover:underline"
                  >
                    {review.course}
                  </Link>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-fg tabular-nums">
                  <Star aria-hidden className="size-3.5 fill-indicator stroke-indicator" />
                  {text.reviews.stars(review.rating)}
                </span>
              </span>
              {review.body === '' ? null : (
                <span className="line-clamp-3 text-base break-words text-fg">{review.body}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {latest.length > 0 ? (
        <Muted>
          {text.reviews.noReply}{' '}
          <Link
            to={shellNavText.paths.helpContact}
            className="font-semibold text-primary-ink underline underline-offset-4"
          >
            {text.reviews.report}
          </Link>
        </Muted>
      ) : null}
      {partial ? <Muted>{text.reviews.partial}</Muted> : null}
    </>
  );
}

const shortMonth = new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' });

function Dates({ dates: { groups, today } }: { dates: HomeDates }) {
  if (groups.length === 0) return <Muted>{text.dates.empty}</Muted>;
  return (
    <ul aria-label={text.dates.title} className="m-0 flex list-none flex-col gap-2.5 p-0">
      {groups.map((group) => (
        <li key={group.key} className="flex items-center gap-3">
          {/* La hoja de calendario, como en Fechas. El día completo se lee antes del título */}
          <span
            aria-hidden
            className="grid size-11 shrink-0 place-content-center rounded-md bg-primary-soft text-center leading-none text-heading"
          >
            <span className="text-lg font-extrabold tabular-nums">
              {Number(group.day.slice(8, 10))}
            </span>
            <span className="text-xs font-semibold">
              {shortMonth.format(new Date(`${group.day}T12:00:00Z`))}
            </span>
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-base font-semibold break-words text-fg">
              <span className="sr-only">{`${studentDatesText.dayLabel(group.day, today)}, `}</span>
              {group.title}
            </span>
            <span className="text-sm text-fg-muted">
              {group.other
                ? studentDatesText.instructor.dates(group.students)
                : studentDatesText.instructor.students(group.students)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
