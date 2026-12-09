// Ficha de bloque (C2). Las clases del bloque en orden, cada una con su enlace a la página de clase, el panel
// de compra del bloque (con oferta y sin estar cubierto) y la nota de que también se compra la materia
// completa o una sola clase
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
import { BackToStore, LoadFailed, OwnedBadge, PriceLine } from './parts';
import { lessonPath, subjectPath } from './paths';
import type { StoreScreenProps } from './StoreScreen';
import { useStoreData } from './useStoreData';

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
        <section aria-labelledby="otras-formas" className="flex flex-col gap-2 text-sm">
          <h2 id="otras-formas" className="text-base font-bold text-fg">
            {text.alsoTitle}
          </h2>
          {subject.offer && !subjectOwned ? (
            <p>
              <Link
                to={subjectPath(subject.slug)}
                className="font-semibold underline underline-offset-4"
              >
                {text.alsoSubject(subject.title)}
              </Link>
            </p>
          ) : null}
          <p className="text-fg-muted">{text.alsoLesson}</p>
        </section>
      ) : null}
      <section aria-labelledby="clases-bloque" className="flex flex-col gap-3">
        <h2 id="clases-bloque" className="text-lg font-bold text-fg">
          {text.lessonsTitle}
        </h2>
        {block.lessons.length === 0 ? (
          <p className="text-sm text-fg-muted">{subjectText.blockLessonsEmpty}</p>
        ) : null}
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {block.lessons.map((lesson) => (
            <li key={lesson.id}>
              <Card lift={false} className="flex flex-col gap-1 p-4">
                <CardHeader className="mb-0">
                  <CardTitle as="h3" className="text-base">
                    <Link
                      to={lessonPath(lesson.id)}
                      className="inline-flex min-h-11 items-center rounded-sm underline-offset-4 hover:underline"
                    >
                      {lesson.title}
                    </Link>
                  </CardTitle>
                  {lesson.description ? (
                    <CardDescription>{lesson.description}</CardDescription>
                  ) : null}
                </CardHeader>
                <p className="flex flex-wrap items-center gap-3 text-sm text-fg-muted">
                  {lesson.durationSeconds !== null ? (
                    <span>{store.duration(lesson.durationSeconds)}</span>
                  ) : null}
                  {lesson.isFreeSample ? <Badge variant="info">{store.sample}</Badge> : null}
                </p>
              </Card>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
