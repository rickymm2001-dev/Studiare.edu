// Tarjeta de un curso del catálogo. Toda la tarjeta es un enlace a su ficha (el enlace del título se estira sobre
// ella). Lleva portada con el nombre de la materia, título a dos líneas, número de clases y el precio fuerte en marino.
// Con el curso ya suyo lleva Ya es tuyo en la portada y el enlace Ir a Mis cursos junto al precio
import { Link } from 'react-router';
import { MyCoursesLink } from '@/features/store/parts';
import { blockPath } from '@/features/store/paths';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Skeleton } from '@/ui/components/skeleton';
import { CourseCover } from './CourseCover';
import type { Course } from './model';

const text = t.lanes.catalog.card;

export function CoursePrice({
  priceMxn,
  className,
}: {
  priceMxn: number | null;
  className?: string;
}) {
  return priceMxn === null ? (
    <span className={cn('text-sm font-semibold text-fg-muted', className)}>{text.notForSale}</span>
  ) : (
    <span
      className={cn(
        'font-display text-2xl font-extrabold tracking-tight text-fg tabular-nums',
        className,
      )}
    >
      {t.billing.price(priceMxn)}
    </span>
  );
}

export function CourseCard({ course, owned }: { course: Course; owned: boolean }) {
  const { block, subject, tone } = course;
  return (
    <li className="flex">
      <article
        className="relative flex w-full flex-col overflow-hidden rounded-[10px] border border-line bg-surface shadow-card transition-shadow duration-200 hover:shadow-raised has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-focus"
        data-course-card
      >
        <CourseCover subjectTitle={subject.title} tone={tone}>
          {owned ? (
            <Badge variant="success" className="absolute top-3 right-3">
              {text.owned}
            </Badge>
          ) : null}
        </CourseCover>
        <div className="flex flex-1 flex-col gap-3 p-5">
          <h3 className="m-0 line-clamp-2 min-h-[2.6rem] text-lg leading-snug font-bold text-fg">
            <Link
              to={blockPath(subject.slug, block.slug)}
              className="outline-none after:absolute after:inset-0 after:content-['']"
            >
              {block.title}
            </Link>
          </h3>
          <p className="m-0 text-sm text-fg-muted">{text.lessons(block.lessons.length)}</p>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-1">
            <CoursePrice priceMxn={block.offer?.priceMxn ?? null} />
            {/* Con el curso ya suyo, Ir a Mis cursos queda encima del enlace estirado de la tarjeta, que lleva a la ficha */}
            {owned ? (
              <MyCoursesLink className="relative z-10 inline-flex min-h-11 items-center text-sm" />
            ) : null}
          </div>
        </div>
      </article>
    </li>
  );
}

/** Esqueleto con la misma forma que la tarjeta, para que al cargar no salte el diseño */
export function CourseCardSkeleton() {
  return (
    <li className="flex">
      <div className="flex w-full flex-col overflow-hidden rounded-[10px] border border-line bg-surface shadow-card">
        <div
          aria-hidden
          className="aspect-video w-full animate-pulse bg-muted motion-reduce:animate-none"
        />
        <div className="flex flex-col gap-3 p-5">
          <Skeleton className="h-6 w-1/3 rounded-full" />
          <Skeleton className="h-5 w-5/6" />
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-4 w-1/4" />
          <Skeleton className="mt-2 h-7 w-1/3" />
        </div>
      </div>
    </li>
  );
}
