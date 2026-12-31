// El resumen de un curso en Mis cursos. Qué tiene y hasta cuándo, cuánto lleva, en qué clase va y Continuar. Lo que se usa
// de vez en cuando, como Mis calificaciones, la página del curso y Simular un parcial, va en Más opciones. Las clases
// viven aparte, en la tabla Tus clases. El aviso de vencimiento no ofrece renovar, porque el servidor no deja comprar
// un curso con acceso vigente
import {
  BookOpen,
  CalendarClock,
  Dna,
  Ellipsis,
  FlaskConical,
  GraduationCap,
  HeartPulse,
  ListChecks,
  Microscope,
  PersonStanding,
  Play,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import type { MySubject } from '@/data/catalog/myCourses';
import type { BookingLink } from '@/data/catalog/reviews';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import { longDate } from '@/features/billing/planState';
import { examBlockPath } from '@/features/partialExam/paths';
import { quizGradesPath } from '@/features/quiz/paths';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { examLaneText } from '@/i18n/lanes/exam';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Menu, MenuItem } from '@/ui/components/menu';
import { ProgressRing } from '@/ui/components/progress-ring';
import { SubjectTile } from '@/ui/components/subject-tile';
import { subjectTone } from '@/ui/tones';
import { daysLeft, EXPIRY_WARNING_DAYS } from './expiry';
import {
  continueLessonOf,
  courseProgress,
  endsVary,
  examUnitOf,
  lessonMinutes,
  lessonStage,
  progressScope,
  subjectFirstEnd,
  subjectLessons,
} from './myCoursesView';
import { coursePath, lessonPath } from './paths';

const text = contentLaneText.myCourses;

/** El icono por cómo empieza el slug. Una materia que no conocemos lleva un libro */
const ICONS: readonly (readonly [string, LucideIcon])[] = [
  ['anatomia', PersonStanding],
  ['bioquimica', FlaskConical],
  ['biologia', Dna],
  ['fisiologia', HeartPulse],
  ['investigacion', Microscope],
];
const iconOf = (slug: string): LucideIcon =>
  ICONS.find(([prefix]) => slug.startsWith(prefix))?.[1] ?? BookOpen;

/**
 * El aviso cuando faltan 30 días o menos. Dice que se puede comprar otra vez al vencer y lleva a la página de ese
 * curso, salvo que ya no se venda
 */
function ExpiryNote({
  endsAt,
  now,
  course,
  removed,
}: {
  endsAt: string;
  now: Date;
  course: Pick<MySubject, 'slug' | 'title'>;
  removed: boolean;
}) {
  return (
    <p
      role="note"
      className="m-0 flex flex-wrap items-center gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-fg"
    >
      <CalendarClock aria-hidden className="size-4 shrink-0 text-warning" />
      <Badge variant="warning">{text.soonBadge}</Badge>
      <span>{text.expiresSoon(Math.max(daysLeft(endsAt, now), 0), longDate(endsAt))}</span>
      {removed ? null : (
        <>
          <span>{text.buyAgainWhenExpired}</span>
          <Link
            to={coursePath(course.slug)}
            aria-label={text.seeCourseFor(course.title)}
            className="font-semibold underline underline-offset-4"
          >
            {text.seeCourse}
          </Link>
        </>
      )}
    </p>
  );
}

/** Agendar asesoría (G3). Abre la página de citas en otra pestaña. La base solo da la dirección con acceso vigente */
function BookingButton({ link }: { link: BookingLink }) {
  return (
    <Button asChild variant="secondary">
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={contentLaneText.booking.buttonFor(link.instructorName)}
      >
        {contentLaneText.booking.button}
      </a>
    </Button>
  );
}

export function CourseSummaryCard({
  subject,
  total,
  catalog,
  examEnabled,
  now,
  booking,
  removed,
  primary,
}: {
  subject: MySubject;
  /** Clases publicadas del curso. null si no se pudo leer el catálogo */
  total: number | null;
  /** El catálogo dice qué clases tiene cada unidad. null si no se pudo leer */
  catalog: StoreCatalog | null;
  examEnabled: boolean;
  now: Date;
  booking: BookingLink | undefined;
  /** El curso se eliminó. Se conserva hasta que venza, con una marca */
  removed: boolean;
  /** El primer curso lleva el botón principal. Los demás van en contorno, para que solo uno resalte */
  primary: boolean;
}) {
  const lessons = subjectLessons(subject);
  const end = subjectFirstEnd(subject);
  const varies = endsVary(subject);
  const next = continueLessonOf(subject);
  const stage = next ? lessonStage(next) : 'done';
  const minutes = next ? lessonMinutes(next) : null;
  // El servidor solo arma el simulador con la unidad completa. Sin ella la opción no sale
  const examBlock = examEnabled ? examUnitOf(subject, catalog) : null;
  const units = subject.blocks.filter((block) => block.lessons.length > 0);
  // El avance es de las clases que tiene. Con una sola unidad también llega al 100 %, y el anillo dice de qué es
  const percent = courseProgress(subject);
  const whole = progressScope(subject, total) === 'course';
  const known = total !== null && total >= lessons.length;
  const date = longDate(end);
  const access = known
    ? (varies ? text.accessOfFirst : text.accessOf)(lessons.length, total, date)
    : (varies ? text.accessCountFirst : text.accessCount)(lessons.length, date);
  return (
    <Card aria-labelledby={`mi-materia-${subject.id}`} className="flex h-full flex-col gap-4">
      <div className="flex items-start gap-3">
        <SubjectTile tone={subjectTone(subject.slug)} icon={iconOf(subject.slug)} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2
            id={`mi-materia-${subject.id}`}
            className="m-0 text-lg leading-tight font-bold break-words text-fg"
          >
            {subject.title}
          </h2>
          <p className="m-0 text-sm text-fg-muted">{access}</p>
          {removed ? (
            <Badge className="self-start">{courseDeletionText.student.badge}</Badge>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1">
          <ProgressRing
            size={60}
            percent={percent}
            label={(whole ? text.ringLabel : text.ringLabelOwned)(subject.title, percent)}
          />
          <span className="text-xs text-fg-muted">
            {whole ? text.ringBottom : text.ringBottomOwned}
          </span>
        </div>
      </div>
      {daysLeft(end, now) <= EXPIRY_WARNING_DAYS ? (
        <ExpiryNote endsAt={end} now={now} course={subject} removed={removed} />
      ) : null}
      {next ? (
        <p className="m-0 text-base text-fg-muted">
          {stage === 'done' ? (
            text.allSeen
          ) : (
            <>
              {stage === 'started' ? text.goingOn : text.upNext}{' '}
              <strong className="font-semibold text-heading">{next.title}</strong>
              {minutes ? (
                <span className="tabular-nums">
                  , {text.minuteOf(minutes.minute, minutes.total)}
                </span>
              ) : null}
            </>
          )}
        </p>
      ) : null}
      <div className="mt-auto flex items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {next ? (
            <Button asChild variant={primary ? 'primary' : 'secondary'}>
              <Link to={lessonPath(next.id)} aria-label={text.continueFor(subject.title)}>
                <Play aria-hidden className="fill-current" />
                {text.continueShort}
              </Link>
            </Button>
          ) : null}
          {booking ? <BookingButton link={booking} /> : null}
        </div>
        <Menu
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={text.moreOptionsFor(subject.title)}
            >
              <Ellipsis aria-hidden />
            </Button>
          }
        >
          {/* Las calificaciones se guardan por unidad. Con una sola, una opción. Con varias, una por unidad */}
          {units.map((unit) => (
            <MenuItem key={unit.id} asChild>
              <Link to={quizGradesPath(unit.id)}>
                <ListChecks aria-hidden />
                {units.length === 1 ? text.grades : text.gradesOfUnit(unit.title)}
              </Link>
            </MenuItem>
          ))}
          {examBlock ? (
            <MenuItem asChild>
              <Link to={examBlockPath(examBlock.id)}>
                <Timer aria-hidden />
                {examLaneText.blockLink}
              </Link>
            </MenuItem>
          ) : null}
          {removed ? null : (
            <MenuItem asChild>
              <Link to={coursePath(subject.slug)}>
                <GraduationCap aria-hidden />
                {text.seeCourse}
              </Link>
            </MenuItem>
          )}
        </Menu>
      </div>
    </Card>
  );
}
