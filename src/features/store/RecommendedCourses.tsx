// Recomendados para ti, al final de Mis cursos (lámina 11). Antes era un panel de Inicio, y Ricardo pidió moverlo el 28 de
// diciembre de 2026. Sin nada que recomendar no ocupa lugar
import { LibraryBig } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import type { Course } from '@/features/catalog/model';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { Button } from '@/ui/components/button';
import { PillCard } from '@/ui/components/pill-card';
import { blockPath, catalogPath, OPEN_UNIT_STATE } from './paths';

const text = contentLaneText.myCourses.recommended;

export function RecommendedCourses({ courses }: { courses: readonly Course[] }) {
  const id = useId();
  if (courses.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="m-0 text-base leading-tight font-semibold text-heading">
          {text.title}
        </h2>
        <Link
          to={catalogPath}
          className="inline-flex min-h-6 items-center text-xs font-semibold text-primary-ink"
        >
          <span aria-hidden>+&nbsp;&nbsp;</span>
          <span className="underline underline-offset-4">{text.seeAll}</span>
        </Link>
      </div>
      <ul className="m-0 grid min-w-0 list-none grid-cols-1 gap-3 p-0 lg:grid-cols-2">
        {courses.map((course) => (
          <li key={course.block.id} className="flex min-w-0">
            <RecommendedCard course={course} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function RecommendedCard({ course }: { course: Course }) {
  const { block, subject } = course;
  const id = useId();
  const price = block.offer?.priceMxn ?? null;
  return (
    <PillCard
      id={id}
      as="article"
      title={block.title}
      icon={<LibraryBig />}
      line={
        <>
          {text.line(subject.title, block.lessons.length)}
          {price === null ? null : (
            <strong className="ml-2 font-bold whitespace-nowrap text-fg">
              {t.billing.price(price)}
            </strong>
          )}
        </>
      }
      actions={
        <Button
          asChild
          size="sm"
          variant="approve"
          className="px-5 text-xs max-lg:min-h-touch lg:min-w-[7.8rem]"
        >
          {/* La unidad recomendada se ve abierta en la ficha, para no tener que buscarla */}
          <Link to={blockPath(subject.slug, block.slug)} state={OPEN_UNIT_STATE}>
            {text.see}
            <span className="sr-only"> {block.title}</span>
          </Link>
        </Button>
      }
      className="w-full"
    />
  );
}
