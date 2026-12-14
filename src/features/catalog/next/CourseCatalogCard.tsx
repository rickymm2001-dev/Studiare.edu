// Tarjetas del catálogo nuevo (lámina 18), una por curso, que es la materia completa. Franja marina de 6 px arriba y
// esquinas de abajo redondas. A la izquierda el isotipo, el título con sus conteos y el texto de lo incluido. A la
// derecha el precio por clase y el del curso completo, y el enlace a la ficha. En el teléfono los precios bajan
// debajo del texto. La tarjeta de un curso próximo invita al registro anticipado con el descuento que fija el
// servidor. Ningún precio ni porcentaje se escribe aquí
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { coursePath } from '@/features/store/paths';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { t } from '@/i18n/es-MX';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Skeleton } from '@/ui/components/skeleton';
import { CourseCatalogMark } from './CourseCatalogMark';
import type { CatalogCourse } from './CourseCatalogModel';

const text = courseCatalogLaneText.card;
const soon = courseCatalogLaneText.upcoming;

/** El marco de la tarjeta. La franja va encima del borde, de orilla a orilla, como en la lámina */
const frame =
  "relative grid min-w-0 grid-cols-1 gap-y-4 rounded-b-[1.3rem] border border-line bg-surface pt-[1.73rem] pr-[1.23rem] pb-[1.61rem] pl-[1.23rem] max-lg:pb-3 before:absolute before:-inset-x-px before:-top-px before:h-1.5 before:bg-primary before:content-[''] lg:grid-cols-[minmax(0,1fr)_16.95rem] lg:gap-x-6 lg:pr-[1.94rem]";
const heading = 'm-0 inline text-[0.875rem] leading-[1.0625rem] font-bold text-fg';
const meta = 'text-[0.875rem] leading-[1.0625rem] font-normal text-fg';
const body =
  'm-0 mt-[1.3rem] max-w-[29.5rem] text-[0.8333rem] leading-4 tracking-normal text-fg-muted';
const big =
  'm-0 text-[1.125rem] leading-[1.3125rem] font-extrabold tracking-[-0.028rem] text-heading';
const small = 'm-0 mt-[0.05rem] text-[0.75rem] leading-[0.9375rem] text-heading';
const more =
  'm-0 mt-[0.62rem] text-[0.875rem] leading-[1.3125rem] tracking-[-0.014rem] text-primary-ink';

function TitleRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-[0.525rem] tracking-[-0.0175rem]">
      <CourseCatalogMark />
      <div className="min-w-0 text-[0.875rem] leading-[1.0625rem]">
        <h3 className={heading}>{title}</h3>
        <span className={meta}>{children}</span>
      </div>
    </div>
  );
}

function Price({ label, priceMxn }: { label: string; priceMxn: number }) {
  return (
    <div className="flex min-w-0 flex-col-reverse">
      <dt className={small}>{label}</dt>
      <dd className={cn(big, 'tabular-nums')}>{t.billing.price(priceMxn)}</dd>
    </div>
  );
}

export function CourseCatalogCard({ course, owned }: { course: CatalogCourse; owned: boolean }) {
  const { subject, prices } = course;
  const counts = [
    text.units(course.units),
    text.lessons(course.lessons),
    ...(course.quizzes !== null && course.quizzes > 0 ? [text.quizzes(course.quizzes)] : []),
  ];
  return (
    <li className="min-w-0">
      <article className={frame} data-course-card>
        <div className="min-w-0">
          <TitleRow title={subject.title}>
            {' · '}
            {counts.join(' · ')}
            {owned ? (
              <Badge variant="success" className="ml-2 align-middle tracking-normal">
                {text.owned}
              </Badge>
            ) : null}
          </TitleRow>
          <p className={body}>{text.included}</p>
        </div>
        <div className="min-w-0 lg:pt-[0.16rem]">
          {prices.any ? (
            <dl className="m-0 grid grid-cols-[minmax(0,10.43rem)_minmax(0,1fr)] gap-y-2">
              {prices.lesson ? (
                <Price
                  label={prices.lesson.from ? text.perLessonFrom : text.perLesson}
                  priceMxn={prices.lesson.priceMxn}
                />
              ) : null}
              {prices.full ? (
                <Price label={text.fullCourse} priceMxn={prices.full.priceMxn} />
              ) : prices.block ? (
                <Price label={text.perUnitFrom} priceMxn={prices.block.priceMxn} />
              ) : null}
            </dl>
          ) : (
            <p className="m-0 text-[0.875rem] leading-[2.3rem] font-semibold text-fg-muted">
              {t.lanes.catalog.card.notForSale}
            </p>
          )}
          <p className={more}>
            <Link
              to={coursePath(subject.slug)}
              aria-label={text.seeAllOf(subject.title)}
              className="inline-flex items-center rounded-xs text-primary-ink no-underline hover:underline max-lg:min-h-11"
            >
              {text.seeAll}
            </Link>
          </p>
        </div>
      </article>
    </li>
  );
}

/** Un curso próximo. El descuento solo se promete si el servidor fijó uno mayor que cero */
export function CourseCatalogUpcomingCard({ course }: { course: UpcomingCourse }) {
  return (
    <li className="min-w-0">
      <article className={frame} data-upcoming-course>
        <div className="min-w-0">
          <TitleRow title={course.title}>
            {' · '}
            {soon.soon}
          </TitleRow>
          <p className={body}>
            {soon.interest}
            <br />
            <Link
              to={waitlistPath(course.slug)}
              className="inline-flex flex-wrap items-center gap-x-[0.25em] rounded-xs font-extrabold tracking-[-0.028rem] text-heading no-underline hover:underline max-lg:min-h-11"
            >
              <span>
                {soon.earlyLead}
                {course.discountPct > 0 ? ` ${soon.earlyJoin}` : ''}
              </span>
              {course.discountPct > 0 ? (
                <>
                  {' '}
                  <span className="text-primary-ink">{soon.earlyDiscount(course.discountPct)}</span>
                </>
              ) : null}
            </Link>
          </p>
        </div>
        <div className="min-w-0 lg:pt-[0.16rem]">
          <p className={big}>{soon.working}</p>
          <p className={small}>{soon.boost}</p>
          <p className={more}>{soon.soon}</p>
        </div>
      </article>
    </li>
  );
}

/** Esqueleto con la forma de la tarjeta, para que al cargar no salte el diseño */
export function CourseCatalogCardSkeleton() {
  return (
    <li className="min-w-0" aria-hidden>
      <div className={frame}>
        <div className="flex min-w-0 flex-col gap-4">
          <Skeleton className="h-[1.0625rem] w-2/3" />
          <Skeleton className="h-8 w-full max-w-[29.5rem]" />
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </li>
  );
}
