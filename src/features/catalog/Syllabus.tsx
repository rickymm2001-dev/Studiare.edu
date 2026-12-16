// Temario de un curso. Las clases en orden, con duración, candado si el alumno no tiene acceso y enlace a la clase
// cuando sí lo tiene o es de muestra. Si la clase se vende suelta, su precio y un botón que abre el panel de compra
import { Lock } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { coveringAccess } from '@/data/catalog/coverage';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreBlock, StoreSubject } from '@/data/catalog/storeCatalog';
import { lessonPath } from '@/features/store/paths';
import { t } from '@/i18n/es-MX';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { BuyPanel, type PurchaseOverrides } from './BuyPanel';
import { CoursePrice } from './CourseCard';
import { PlayMark } from '@/ui/components/play-mark';

const text = t.lanes.catalog.detail;
const store = t.lanes.content.store;

export function Syllabus({
  subject,
  block,
  access,
  now,
  returnTo,
  purchase,
}: {
  subject: StoreSubject;
  block: StoreBlock;
  access: readonly AccessEntry[];
  now: Date;
  returnTo: string;
  purchase?: PurchaseOverrides;
}) {
  const [buying, setBuying] = useState<string | null>(null);
  if (block.lessons.length === 0) {
    return <p className="m-0 text-fg-muted">{text.syllabusEmpty}</p>;
  }
  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {block.lessons.map((lesson, index) => {
        const owned =
          coveringAccess(
            access,
            { subjectId: subject.id, blockId: block.id, lessonId: lesson.id },
            now,
          ) !== null;
        const open = owned || lesson.isFreeSample;
        const panelId = `compra-clase-${lesson.id}`;
        return (
          <li key={lesson.id} className="flex flex-col gap-3 border-b border-line py-4 first:pt-0">
            <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-full border border-line font-display text-lg font-extrabold text-heading"
              >
                {index + 1}
              </span>
              <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
                <h3 id={`clase-${lesson.id}`} className="m-0 text-base font-bold text-fg">
                  {open ? (
                    <Link
                      to={lessonPath(lesson.id)}
                      className="inline-flex min-h-11 items-center rounded-sm underline underline-offset-4"
                    >
                      {lesson.title}
                    </Link>
                  ) : (
                    lesson.title
                  )}
                </h3>
                {lesson.description ? (
                  <p className="m-0 text-sm text-fg-muted">{lesson.description}</p>
                ) : null}
                <p className="m-0 flex flex-wrap items-center gap-3 text-sm text-fg-muted">
                  {lesson.durationSeconds !== null ? (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <PlayMark tone="brand" className="size-4" />
                      {store.duration(lesson.durationSeconds)}
                    </span>
                  ) : null}
                  {lesson.isFreeSample ? <Badge variant="info">{store.sample}</Badge> : null}
                  {!open ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Lock aria-hidden className="size-4" />
                      {text.lockedLabel}
                    </span>
                  ) : null}
                </p>
              </div>
              {!owned && lesson.offer ? (
                <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                  <span className="text-xs font-semibold text-fg-muted">{text.singleLesson}</span>
                  <CoursePrice priceMxn={lesson.offer.priceMxn} className="text-xl" />
                  <Button
                    type="button"
                    variant="secondary"
                    aria-expanded={buying === lesson.id}
                    aria-controls={panelId}
                    aria-describedby={`clase-${lesson.id}`}
                    onClick={() => {
                      setBuying((current) => (current === lesson.id ? null : lesson.id));
                    }}
                  >
                    {buying === lesson.id ? text.closeLesson : text.buyLesson}
                  </Button>
                </div>
              ) : null}
            </div>
            {buying === lesson.id && lesson.offer ? (
              <div id={panelId} className="max-w-md sm:ml-14">
                <BuyPanel
                  returnTo={returnTo}
                  productId={lesson.offer.productId}
                  title={lesson.title}
                  priceMxn={lesson.offer.priceMxn}
                  {...purchase}
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
