// Inicio del Panel del instructor. Sus cursos con lo que les falta, sus alumnos, lo que vendió y lo que le toca este mes,
// sus cuestionarios, sus reseñas, los exámenes que se acercan y los accesos directos. Cada tarjeta lee por su lado, dice
// de qué periodo es y enlaza al apartado donde se resuelve
import { BookOpen, CalendarDays, ChartColumn, Receipt, Star, Users } from 'lucide-react';
import { use } from 'react';
import { Link } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { formatMxn } from '@/data/admin/courses/money';
import { Figure, Headline, HomeCard, Muted, Rows } from '@/features/shared/panels/HomeCard';
import { sectionPath } from '@/features/shared/panels/panelSections';
import { ShortcutsCard } from '@/features/shared/panels/ShortcutsCard';
import { coursePath } from '@/features/store/paths';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { Button } from '@/ui/components/button';
import { useCardNesting } from '@/ui/components/cardNesting';
import { CalibratingNote } from '@/ui/states/states';
import { fromInstructor } from '../courseOrigin';
import { StatusBadge } from '../InstructorShared';
import { text as panelText } from '../instructorState';
import { type HomeCourse, type HomeQuizzes, type HomeSales } from './homeData';
import { InstructorHomeContext } from './homeContext';

const text = panelHomeText.instructor;
const ids = panelsNav.instructorPanels;
const to = (id: string) => sectionPath(panelsNav.paths.instructor, id);

export function InstructorHomeSection() {
  const { lines, sections, readers } = use(InstructorHomeContext);
  const visit = useCardNesting()?.visit ?? 0;
  return (
    <>
      <HomeCard
        title={text.courses.title}
        period={text.courses.period}
        icon={BookOpen}
        link={{ to: to(ids.courses), label: text.courses.link }}
        load={readers.courses}
        version={visit}
      >
        {({ courses, pricesUnread }) =>
          courses.length === 0 ? (
            <>
              <Muted>{text.courses.empty}</Muted>
              <Button asChild className="self-start">
                <Link to={to(ids.courses)}>{text.courses.create}</Link>
              </Button>
            </>
          ) : (
            <>
              <ul
                aria-label={text.courses.title}
                className="m-0 flex list-none flex-col divide-y divide-line p-0"
              >
                {courses.map((course) => (
                  <CourseRow key={course.id} course={course} />
                ))}
              </ul>
              {pricesUnread ? <Muted>{text.courses.pricesUnread}</Muted> : null}
            </>
          )
        }
      </HomeCard>
      <div className="grid gap-5 md:grid-cols-2">
        <HomeCard
          title={text.students.title}
          period={text.students.period}
          icon={Users}
          link={{ to: to(ids.students), label: text.students.link }}
          load={readers.students}
          version={visit}
        >
          {(students) =>
            students.total === 0 ? (
              <Muted>{text.students.empty}</Muted>
            ) : (
              <>
                <div>
                  <Headline>{text.students.total(students.total, students.more)}</Headline>
                  {students.ending > 0 ? (
                    <Muted>{text.students.ending(students.ending)}</Muted>
                  ) : null}
                </div>
                <Rows
                  label={text.students.title}
                  rows={students.byCourse.map((course) => ({
                    key: course.id,
                    name: course.title,
                    value: text.students.total(course.students, false),
                  }))}
                />
              </>
            )
          }
        </HomeCard>
        <HomeCard
          title={text.sales.title}
          period={text.sales.period}
          icon={Receipt}
          link={{ to: to(ids.sales), label: text.sales.link }}
          load={readers.sales}
          version={visit}
        >
          {(sales) => <Sales sales={sales} />}
        </HomeCard>
        <HomeCard
          title={text.quizzes.title}
          period={text.quizzes.period}
          icon={ChartColumn}
          link={{ to: to(ids.results), label: text.quizzes.link }}
          load={readers.quizzes}
          version={visit}
        >
          {(quizzes) => <Quizzes quizzes={quizzes} />}
        </HomeCard>
        {isFeatureEnabled('studentDates') ? (
          <HomeCard
            title={text.dates.title}
            period={text.dates.period}
            icon={CalendarDays}
            link={{ to: to(ids.dates), label: text.dates.link }}
            load={readers.dates}
            version={visit}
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
          </HomeCard>
        ) : null}
        {isFeatureEnabled('courseReviews') ? (
          <HomeCard
            title={text.reviews.title}
            period={text.reviews.period}
            icon={Star}
            load={readers.reviews}
            version={visit}
          >
            {({ latest, partial }) => (
              <>
                {latest.length === 0 && !partial ? <Muted>{text.reviews.empty}</Muted> : null}
                {latest.length > 0 ? (
                  <ul
                    aria-label={text.reviews.title}
                    className="m-0 flex list-none flex-col divide-y divide-line p-0 text-sm"
                  >
                    {latest.map((review) => (
                      <li key={review.key} className="flex flex-col gap-1 py-2">
                        <span className="flex items-baseline justify-between gap-3">
                          <Link
                            to={coursePath(review.slug)}
                            className="min-w-0 font-semibold text-primary-ink underline underline-offset-4"
                          >
                            {review.course}
                          </Link>
                          <span className="shrink-0 font-semibold">
                            {text.reviews.stars(review.rating)}
                          </span>
                        </span>
                        {review.body === '' ? null : (
                          <span className="line-clamp-3 break-words">{review.body}</span>
                        )}
                        <span className="text-fg-muted">{review.name}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {partial ? <Muted>{text.reviews.partial}</Muted> : null}
              </>
            )}
          </HomeCard>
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

/** Lo que le falta a un curso. Con todo en orden lo dice */
function pendingOf({ lessons, noPrice }: HomeCourse): { items: string[]; alert: boolean } {
  const copy = text.courses;
  const items = [
    noPrice ? copy.noPrice : null,
    lessons === null
      ? copy.unread
      : lessons.total === 0
        ? copy.noLessons
        : lessons.noMaterial > 0
          ? copy.noMaterial(lessons.noMaterial)
          : null,
    lessons !== null && lessons.drafts > 0 ? copy.drafts(lessons.drafts) : null,
    lessons !== null && lessons.waiting > 0 ? copy.waiting(lessons.waiting) : null,
  ].filter((item) => item !== null);
  return items.length > 0 ? { items, alert: true } : { items: [copy.complete], alert: false };
}

function CourseRow({ course }: { course: HomeCourse }) {
  const { items, alert } = pendingOf(course);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-fg">{course.title}</span>
          <StatusBadge status={course.status} masculine />
        </span>
        {items.map((item) => (
          <span
            key={item}
            className={alert ? 'text-sm font-semibold text-warning' : 'text-sm text-fg-muted'}
          >
            {item}
          </span>
        ))}
      </div>
      <Button asChild variant="secondary" size="sm">
        <Link
          to={panelText.subjectPath(course.id)}
          state={fromInstructor}
          aria-label={text.courses.editFor(course.title)}
        >
          {text.courses.edit}
        </Link>
      </Button>
    </li>
  );
}

function Sales({ sales }: { sales: HomeSales }) {
  if (sales.orders === 0 && sales.grossMxn === 0) return <Muted>{text.sales.empty}</Muted>;
  const { share } = sales;
  return (
    <>
      <Headline>{text.sales.orders(sales.orders)}</Headline>
      <dl className="m-0 grid grid-cols-2 gap-4">
        <Figure label={text.sales.gross} value={formatMxn(sales.grossMxn)} />
        {typeof share === 'object' ? (
          <Figure label={text.sales.balance} value={formatMxn(share.balanceMxn)} />
        ) : null}
      </dl>
      {typeof share === 'object' ? (
        <Muted>{`${text.sales.royalty}, ${formatMxn(share.royaltyMxn)}`}</Muted>
      ) : (
        <Muted>{share === 'pending' ? text.sales.pending : text.sales.onlyGross}</Muted>
      )}
    </>
  );
}

function Quizzes({ quizzes }: { quizzes: HomeQuizzes }) {
  if (quizzes.quizzes === 0) return <Muted>{text.quizzes.empty}</Muted>;
  if (quizzes.attempts === 0) return <Muted>{text.quizzes.noAttempts}</Muted>;
  return (
    <>
      <Headline>{text.quizzes.attempts(quizzes.attempts)}</Headline>
      {quizzes.hardest.length === 0 ? (
        <CalibratingNote
          current={quizzes.closest}
          target={quizzes.minAttempts}
          unit={text.quizzes.unit}
        />
      ) : (
        <div className="flex flex-col gap-1">
          <p className="m-0 text-sm font-semibold text-fg-muted">{text.quizzes.hardest}</p>
          <Rows
            label={text.quizzes.hardest}
            rows={quizzes.hardest.map((quiz) => ({
              key: quiz.id,
              name: quiz.title,
              value: text.quizzes.average(quiz.average),
            }))}
          />
        </div>
      )}
    </>
  );
}
