// Ficha de materia (C2). Descripción, sus bloques en orden y las clases de cada bloque con su duración y la
// insignia de clase de muestra. El panel de compra de la materia aparece si tiene oferta y el alumno no la
// tiene cubierta. Un slug desconocido muestra no encontrado con la vuelta a la tienda. Rediseño de marca. En
// escritorio el panel de compra queda fijo a la derecha con lo que trae la compra, y los bloques van numerados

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
import { lessonCount } from './counts';
import {
  BackToStore,
  LoadFailed,
  OwnedBadge,
  PriceLine,
  PriceTag,
  PurchaseIncludes,
} from './parts';
import { blockPath, lessonPath } from './paths';
import type { StoreScreenProps } from './StoreScreen';
import { SubjectReviews, type SubjectReviewsProps } from './SubjectReviews';
import { useStoreData } from './useStoreData';
import { PlayMark } from '@/ui/components/play-mark';

const store = contentLaneText.store;
const text = contentLaneText.subject;

export function LessonTitles({ lessons }: { lessons: readonly StoreLesson[] }) {
  return (
    <ol className="m-0 flex list-none flex-col divide-y divide-line p-0">
      {lessons.map((lesson) => (
        <li key={lesson.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
          <PlayMark tone="brand" className="size-4" />
          <span className="min-w-0 flex-1 font-medium text-fg">{lesson.title}</span>
          {lesson.isFreeSample ? <Badge variant="info">{store.sample}</Badge> : null}
          {lesson.isFreeSample ? (
            <Link
              to={lessonPath(lesson.id)}
              aria-label={store.seeFreeFor(lesson.title)}
              className="inline-flex min-h-11 items-center font-semibold text-primary-ink underline underline-offset-4"
            >
              {store.seeFree}
            </Link>
          ) : null}
          {lesson.durationSeconds !== null ? (
            <span className="text-fg-muted tabular-nums">
              {store.duration(lesson.durationSeconds)}
            </span>
          ) : null}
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

  const hasSample = subject.blocks.some((block) =>
    block.lessons.some((lesson) => lesson.isFreeSample),
  );

  return (
    <>
      <ScreenHeader
        title={subject.title}
        description={subject.description}
        badges={
          <>
            <Badge variant="neutral">
              {store.counts(subject.blocks.length, lessonCount(subject))}
            </Badge>
            {hasSample ? <Badge variant="info">{text.sampleAvailable}</Badge> : null}
          </>
        }
        actions={<BackToStore label={text.backToStore} />}
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] lg:items-start">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:order-2">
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
          {owned ? null : <PurchaseIncludes accessMonths={subject.offer?.accessMonths ?? null} />}
        </aside>
        <section aria-labelledby="bloques-materia" className="flex flex-col gap-4 lg:order-1">
          <h2
            id="bloques-materia"
            className="font-display text-2xl font-extrabold tracking-tight text-fg"
          >
            {text.blocksTitle}
          </h2>
          {subject.blocks.length === 0 ? (
            <EmptyState title={text.blocksEmpty} description="" />
          ) : null}
          <ol className="m-0 flex list-none flex-col gap-4 p-0">
            {subject.blocks.map((block, index) => {
              const blockOwned = coveringAccess(
                access,
                { subjectId: subject.id, blockId: block.id },
                current,
              );
              const titleId = `bloque-${block.id}`;
              return (
                <li key={block.id}>
                  <Card aria-labelledby={titleId} className="flex flex-col gap-4 p-6" lift={false}>
                    <CardHeader className="mb-0">
                      <span className="text-xs font-semibold text-primary-ink">
                        {text.blockNumber(index + 1)}
                      </span>
                      <CardTitle
                        id={titleId}
                        as="h3"
                        className="font-display text-xl font-extrabold tracking-tight"
                      >
                        {block.title}
                      </CardTitle>
                      <CardDescription>{block.description}</CardDescription>
                    </CardHeader>
                    {block.lessons.length === 0 ? (
                      <p className="text-sm text-fg-muted">{text.blockLessonsEmpty}</p>
                    ) : (
                      <LessonTitles lessons={block.lessons} />
                    )}
                    <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line pt-4">
                      {blockOwned ? (
                        <p className="m-0 text-sm font-semibold text-fg">{text.ownedBlock}</p>
                      ) : (
                        <PriceTag
                          label={store.wholeBlockLabel}
                          priceMxn={block.offer?.priceMxn ?? null}
                        />
                      )}
                      <Button asChild variant="secondary">
                        <Link to={blockPath(subject.slug, block.slug)} aria-describedby={titleId}>
                          {text.seeBlock}
                        </Link>
                      </Button>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
      {reviewsEnabled ? <SubjectReviews subjectId={subject.id} {...reviewLoaders} /> : null}
    </>
  );
}
