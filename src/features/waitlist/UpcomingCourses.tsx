// Las tarjetas de los cursos próximos, en la portada y en la tienda. Solo se pintan si el servidor devuelve cursos
// (la bandera courseWaitlist prendida y el curso listado). Sin precio y sin botón de compra. El porcentaje sale del
// servidor, nunca de aquí. Reutilizan las clases de las tarjetas vecinas de cada lugar, sin estilos nuevos
import { CalendarClock } from 'lucide-react';
import { Link } from 'react-router';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { waitlistPath } from './waitlistPath';

const text = waitlistLaneText;

/** La tarjeta de la portada, con las clases de las materias del catálogo (ld-level) */
export function LandingUpcomingCourses({ courses }: { courses: readonly UpcomingCourse[] }) {
  if (courses.length === 0) return null;
  return (
    <ul
      className="ld-levels ld-subjects m-0 mt-6 list-none p-0"
      aria-label={text.card.sectionLabel}
      data-upcoming-courses=""
    >
      {courses.map((course) => (
        <li key={course.slug} className="ld-level">
          <Badge variant="info" className="self-start">
            <CalendarClock aria-hidden className="size-3.5" />
            {text.card.badge}
          </Badge>
          <h3>{course.title}</h3>
          <p>{course.blurb}</p>
          {course.discountPct > 0 ? (
            <p className="ld-level-price">
              <span>{text.card.discountLine(course.discountPct)}</span>
            </p>
          ) : null}
          <Link to={waitlistPath(course.slug)} className="ld-btn ld-btn--navy self-start">
            {text.card.cta}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** La tarjeta de la tienda, con la misma Card que las materias */
export function StoreUpcomingCourses({ courses }: { courses: readonly UpcomingCourse[] }) {
  if (courses.length === 0) return null;
  return (
    <section aria-label={text.card.sectionLabel} data-upcoming-courses="">
      <ul className="grid list-none gap-5 p-0 sm:grid-cols-2 xl:grid-cols-3">
        {courses.map((course) => {
          const titleId = `proximo-${course.slug}`;
          return (
            <li key={course.slug}>
              <Card aria-labelledby={titleId} className="flex h-full flex-col gap-4 p-6">
                <Badge variant="info" className="self-start">
                  <CalendarClock aria-hidden className="size-3.5" />
                  {text.card.badge}
                </Badge>
                <CardHeader className="mb-0 min-w-0">
                  <CardTitle
                    id={titleId}
                    className="font-display text-2xl font-extrabold tracking-tight"
                  >
                    {course.title}
                  </CardTitle>
                </CardHeader>
                <CardDescription className="text-[0.9375rem]">{course.blurb}</CardDescription>
                <div className="mt-auto flex flex-wrap items-end justify-between gap-4 border-t border-line pt-4">
                  {course.discountPct > 0 ? (
                    <p className="m-0 text-sm font-semibold text-primary-ink">
                      {text.card.discountLine(course.discountPct)}
                    </p>
                  ) : (
                    <span />
                  )}
                  <Button asChild>
                    <Link to={waitlistPath(course.slug)} aria-describedby={titleId}>
                      {text.card.cta}
                    </Link>
                  </Button>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
