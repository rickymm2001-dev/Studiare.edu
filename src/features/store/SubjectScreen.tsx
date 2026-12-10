// Ficha de materia (C2). Descripción, sus bloques en orden y las clases de cada bloque con su duración y la
// insignia de clase de muestra. El panel de compra de la materia aparece si tiene oferta y el alumno no la
// tiene cubierta. Un slug desconocido muestra no encontrado con la vuelta a la tienda
import { Link, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import { coveringAccess } from '@/data/catalog/coverage';
import { findSubject, type StoreLesson } from '@/data/catalog/storeCatalog';
import { PurchasePanel } from '@/features/purchase/PurchasePanel';
import { contentLaneText } from '@/i18n/lanes/content';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { defaultLoadAccess, defaultLoadCatalog } from './loaders';
import { BackToStore, LoadFailed, OwnedBadge, PriceLine } from './parts';
import { blockPath } from './paths';
import type { StoreScreenProps } from './StoreScreen';
import { SubjectReviews, type SubjectReviewsProps } from './SubjectReviews';
import { useStoreData } from './useStoreData';

const store = contentLaneText.store;
const text = contentLaneText.subject;

export function LessonTitles({ lessons }: { lessons: readonly StoreLesson[] }) {
  return (
    <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
      {lessons.map((lesson) => (
        <li key={lesson.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="min-w-0 font-medium text-fg">{lesson.title}</span>
          {lesson.durationSeconds !== null ? (
            <span className="text-fg-muted">{store.duration(lesson.durationSeconds)}</span>
          ) : null}
          {lesson.isFreeSample ? <Badge variant="info">{store.sample}</Badge> : null}
        </li>
      ))}
    </ol>
  );
}

export function SubjectScreen({
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  now = () => new Date(),
  subjectSlug,
  reviewsEnabled = isFeatureEnabled('courseReviews'),
  reviewLoaders,
}: StoreScreenProps & {
  subjectSlug?: string;
  /** Las reseñas de G3. Por omisión las manda la bandera courseReviews, apagada no se pide nada */
  reviewsEnabled?: boolean;
  reviewLoaders?: Omit<SubjectReviewsProps, 'subjectId'>;
}) {
  const params = useParams();
  const slug = subjectSlug ?? params.subjectSlug ?? '';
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
  const subject = findSubject(state.value.catalog, slug);
  if (!subject) {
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
  const { access } = state.value;
  const current = now();
  const owned = coveringAccess(access, { subjectId: subject.id }, current);

  return (
    <>
      <ScreenHeader
        title={subject.title}
        description={subject.description}
        actions={<BackToStore label={text.backToStoreShort} />}
      />
      {owned ? (
        <OwnedBadge endsAt={owned.endsAt} />
      ) : subject.offer ? (
        <PurchasePanel
          productId={subject.offer.productId}
          title={text.wholeSubject(subject.title)}
          priceMxn={subject.offer.priceMxn}
        />
      ) : (
        <PriceLine priceMxn={null} />
      )}
      <section aria-labelledby="bloques-materia" className="flex flex-col gap-4">
        <h2 id="bloques-materia" className="text-lg font-bold text-fg">
          {text.blocksTitle}
        </h2>
        {subject.blocks.length === 0 ? (
          <EmptyState title={text.blocksEmpty} description="" />
        ) : null}
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {subject.blocks.map((block) => {
            const blockOwned = coveringAccess(
              access,
              { subjectId: subject.id, blockId: block.id },
              current,
            );
            const titleId = `bloque-${block.id}`;
            return (
              <li key={block.id}>
                <Card aria-labelledby={titleId} className="flex flex-col gap-3" lift={false}>
                  <CardHeader>
                    <CardTitle id={titleId} as="h3">
                      {block.title}
                    </CardTitle>
                    <CardDescription>{block.description}</CardDescription>
                  </CardHeader>
                  {blockOwned ? (
                    <p className="text-sm font-semibold text-fg">{text.ownedBlock}</p>
                  ) : (
                    <PriceLine priceMxn={block.offer?.priceMxn ?? null} />
                  )}
                  {block.lessons.length === 0 ? (
                    <p className="text-sm text-fg-muted">{text.blockLessonsEmpty}</p>
                  ) : (
                    <LessonTitles lessons={block.lessons} />
                  )}
                  <Button asChild variant="secondary" className="self-start">
                    <Link to={blockPath(subject.slug, block.slug)} aria-describedby={titleId}>
                      {text.seeBlock}
                    </Link>
                  </Button>
                </Card>
              </li>
            );
          })}
        </ul>
      </section>
      {reviewsEnabled ? <SubjectReviews subjectId={subject.id} {...reviewLoaders} /> : null}
    </>
  );
}
