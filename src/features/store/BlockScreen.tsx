// Ficha de bloque (C2). Las clases del bloque en orden, cada una con su enlace a la página de clase, el panel
// de compra del bloque (con oferta y sin estar cubierto) y la nota de que también se compra la materia
// completa o una sola clase. Rediseño de marca. En escritorio la compra queda fija a la derecha y las clases van
// numeradas, porque son una secuencia

import { Link, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { coveringAccess } from '@/data/catalog/coverage';
import { findBlock } from '@/data/catalog/storeCatalog';
import { PurchasePanel } from '@/features/purchase/PurchasePanel';
import { contentLaneText } from '@/i18n/lanes/content';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { defaultLoadAccess, defaultLoadCatalog } from './loaders';
import { BackToStore, LoadFailed, OwnedBadge, PriceLine, PurchaseIncludes } from './parts';
import { lessonPath, subjectPath } from './paths';
import type { StoreScreenProps } from './StoreScreen';
import { useStoreData } from './useStoreData';
import { PlayMark } from '@/ui/components/play-mark';

const store = contentLaneText.store;
const subjectText = contentLaneText.subject;
const text = contentLaneText.block;

export function BlockScreen({
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  now = () => new Date(),
  subjectSlug,
  blockSlug,
}: StoreScreenProps & { subjectSlug?: string; blockSlug?: string }) {
  const params = useParams();
  const subjectKey = subjectSlug ?? params.subjectSlug ?? '';
  const blockKey = blockSlug ?? params.blockSlug ?? '';
  const { state, retry } = useStoreData(loadCatalog, loadAccess);

  if (state.status === 'loading') {
    return (
      <>
        <ScreenHeader title={store.title} />
        <LoadingState label={store.loading} />
      </>
    );
  }
  if (state.status === 'error') {
    return (
      <>
        <ScreenHeader title={store.title} />
        <LoadFailed title={store.errorTitle} body={store.errorBody} onRetry={retry} />
      </>
    );
  }
  const found = findBlock(state.value.catalog, subjectKey, blockKey);
  if (!found) {
    return (
      <>
        <ScreenHeader title={text.notFoundTitle} />
        <EmptyState
          title={text.notFoundTitle}
          description={text.notFoundBody}
          action={<BackToStore />}
        />
      </>
    );
  }
  const { subject, block } = found;
  const { access } = state.value;
  const current = now();
  const owned = coveringAccess(access, { subjectId: subject.id, blockId: block.id }, current);
  const subjectOwned = coveringAccess(access, { subjectId: subject.id }, current);

  return (
    <>
      <ScreenHeader
        title={block.title}
        description={block.description}
        kicker={subject.title}
        actions={
          <Button asChild variant="secondary">
            <Link to={subjectPath(subject.slug)}>{text.backToSubject(subject.title)}</Link>
          </Button>
        }
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] lg:items-start">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:order-2">
          {owned ? (
            <OwnedBadge endsAt={owned.endsAt} />
          ) : block.offer ? (
            <PurchasePanel
              productId={block.offer.productId}
              title={block.title}
              priceMxn={block.offer.priceMxn}
            />
          ) : (
            <PriceLine priceMxn={null} />
          )}
          {!owned ? (
            <section
              aria-labelledby="otras-formas"
              className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-5 text-sm"
            >
              <h2 id="otras-formas" className="m-0 text-base font-bold text-fg">
                {text.alsoTitle}
              </h2>
              {subject.offer && !subjectOwned ? (
                <p className="m-0">
                  <Link
                    to={subjectPath(subject.slug)}
                    className="inline-flex min-h-11 items-center font-semibold text-primary-ink underline underline-offset-4"
                  >
                    {text.alsoSubject(subject.title)}
                  </Link>
                </p>
              ) : null}
              <p className="m-0 text-fg-muted">{text.alsoLesson}</p>
            </section>
          ) : null}
          {owned ? null : <PurchaseIncludes accessMonths={block.offer?.accessMonths ?? null} />}
        </aside>
        <section aria-labelledby="clases-bloque" className="flex flex-col gap-3 lg:order-1">
          <h2
            id="clases-bloque"
            className="font-display text-2xl font-extrabold tracking-tight text-fg"
          >
            {text.lessonsTitle}
          </h2>
          {block.lessons.length === 0 ? (
            <p className="text-sm text-fg-muted">{subjectText.blockLessonsEmpty}</p>
          ) : null}
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {block.lessons.map((lesson, index) => (
              <li key={lesson.id}>
                <Card lift={false} className="flex items-start gap-4 p-4 sm:p-5">
                  <span
                    aria-hidden
                    className="grid size-10 shrink-0 place-items-center rounded-full border border-line font-display text-lg font-extrabold text-primary-ink"
                  >
                    {index + 1}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <CardHeader className="mb-0">
                      <CardTitle as="h3" className="text-base">
                        <Link
                          to={lessonPath(lesson.id)}
                          className="inline-flex min-h-11 items-center rounded-sm underline underline-offset-4"
                        >
                          {lesson.title}
                        </Link>
                      </CardTitle>
                      {lesson.description ? (
                        <CardDescription>{lesson.description}</CardDescription>
                      ) : null}
                    </CardHeader>
                    <p className="m-0 flex flex-wrap items-center gap-3 text-sm text-fg-muted">
                      {lesson.durationSeconds !== null ? (
                        <span className="inline-flex items-center gap-1.5 tabular-nums">
                          <PlayMark tone="brand" className="size-4" />
                          {store.duration(lesson.durationSeconds)}
                        </span>
                      ) : null}
                      {lesson.isFreeSample ? <Badge variant="info">{store.sample}</Badge> : null}
                    </p>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
