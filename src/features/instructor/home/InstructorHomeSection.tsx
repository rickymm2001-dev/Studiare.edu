// Resumen del Panel del instructor. Su encabezado, sus cifras, lo que tiene por atender, la actividad por semana, sus cursos,
// donde peor les va a sus alumnos, sus reseñas y los exámenes que se acercan. Cada lectura va por su lado y una que falla se
// queda en su tarjeta. En el teléfono el orden es cifras, por atender, gráfica y lo demás
import { Star } from 'lucide-react';
import { lazy, Suspense, use } from 'react';
import { Link } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { Muted, Rows } from '@/features/shared/panels/HomeCard';
import { sectionPath } from '@/features/shared/panels/panelSections';
import { ShortcutsCard } from '@/features/shared/panels/ShortcutsCard';
import { coursePath } from '@/features/store/paths';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav, TAB_PARAM } from '@/i18n/lanes/panelsNav';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { Button } from '@/ui/components/button';
import { useCardNesting } from '@/ui/components/cardNesting';
import { SubjectTile } from '@/ui/components/subject-tile';
import { CalibratingNote } from '@/ui/states/states';
import { courseLook, openCourseForm } from '../courseList';
import { fromInstructor } from '../courseOrigin';
import { StatusBadge } from '../InstructorShared';
import { text as panelText } from '../instructorState';
import { Figures } from './Figures';
import type { HomeCourse, HomeQuizzes, HomeReviews } from './homeData';
import { InstructorHomeContext } from './homeContext';
import { InstructorHeader } from './InstructorHeader';
import { SummaryCard } from './SummaryCard';
import { toAttend, type ToAttend } from './toAttend';
import { ToAttendCard } from './ToAttendCard';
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

/** Cuántos cursos caben en la tarjeta. Los demás están en Mis cursos */
const COURSES_ON_CARD = 6;

export function InstructorHomeSection() {
  const { lines, sections, readers } = use(InstructorHomeContext);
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

  return (
    <>
      <InstructorHeader
        state={profile.state}
        hasCourses={courses.state.status !== 'ready' || courses.state.value.courses.length > 0}
      />
      <Figures students={students} sales={sales} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)] xl:grid-rows-[auto_1fr]">
        <ToAttendCard
          reading={{ state: attend, retry: courses.retry }}
          pricesUnread={courses.state.status === 'ready' && courses.state.value.pricesUnread}
          className="xl:col-start-2 xl:row-start-1"
        />
        <div className="flex min-w-0 flex-col gap-5 xl:col-start-1 xl:row-span-2 xl:row-start-1">
          {readers.activity ? (
            <Suspense fallback={null}>
              <ActivityChart load={readers.activity} version={visit} />
            </Suspense>
          ) : null}
          <div className="grid items-start gap-5 md:grid-cols-2">
            <SummaryCard
              title={text.courses.title}
              link={{
                to: to(ids.courses),
                label: text.courses.link,
                fullLabel: text.courses.linkLabel,
              }}
              reading={courses}
            >
              {(value) => <Courses courses={value.courses} />}
            </SummaryCard>
            <SummaryCard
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
          </div>
        </div>
        {withReviews || withDates ? (
          <div className="grid items-start gap-5 md:grid-cols-2 xl:col-start-2 xl:row-start-2 xl:grid-cols-1">
            {withReviews ? (
              <SummaryCard title={text.reviews.title} reading={reviews}>
                {(value) => <Reviews reviews={value} />}
              </SummaryCard>
            ) : null}
            {withDates ? (
              <SummaryCard
                title={text.dates.title}
                note={text.dates.period}
                link={{
                  to: studentsTab(studentTabs.dates),
                  label: text.dates.link,
                  fullLabel: text.dates.linkLabel,
                }}
                reading={dates}
              >
                {({ groups, today }) =>
                  groups.length === 0 ? (
                    <Muted>{text.dates.empty}</Muted>
                  ) : (
                    <Rows
                      label={text.dates.title}
                      rows={groups.map((group) => ({
                        key: group.key,
                        name: studentDatesText.dayAndTitle(
                          studentDatesText.dayLabel(group.day, today),
                          group.title,
                        ),
                        value: group.other
                          ? studentDatesText.instructor.dates(group.students)
                          : studentDatesText.instructor.students(group.students),
                      }))}
                    />
                  )
                }
              </SummaryCard>
            ) : null}
          </div>
        ) : null}
      </div>
      <ShortcutsCard
        title={text.shortcuts.title}
        period={text.shortcuts.period}
        base={panelsNav.paths.instructor}
        sections={sections}
        lines={lines}
      />
    </>
  );
}

function Courses({ courses }: { courses: readonly HomeCourse[] }) {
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
            <SubjectTile {...courseLook(course.slug)} size="sm" />
            <Link
              to={panelText.subjectPath(course.id)}
              state={fromInstructor}
              className="min-w-0 flex-1 font-semibold break-words text-fg after:absolute after:inset-0 after:rounded-md after:content-['']"
            >
              {course.title}
            </Link>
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
              <span className="font-semibold break-words text-fg">{quiz.title}</span>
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
                <span className="line-clamp-3 break-words text-fg">{review.body}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {partial ? <Muted>{text.reviews.partial}</Muted> : null}
    </>
  );
}
