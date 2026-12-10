// Tienda (C2). Lista las materias publicadas con lo que traen y su precio, o la insignia Ya es tuya si el
// alumno ya las tiene. Sirve con y sin sesión. Los precios salen de la oferta de cada materia, nunca del código
import { Link } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { coveringAccess } from '@/data/catalog/coverage';
import { contentLaneText } from '@/i18n/lanes/content';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { EmptyState, LoadingState } from '@/ui/states/states';
import {
  defaultLoadAccess,
  defaultLoadCatalog,
  type LoadAccess,
  type LoadCatalog,
} from './loaders';
import { lessonCount } from './counts';
import { PlansSection, type PlansSectionProps } from './PlansSection';
import { LoadFailed, OwnedBadge, PriceLine } from './parts';
import { subjectPath } from './paths';
import { useStoreData } from './useStoreData';

const text = contentLaneText.store;

export interface StoreScreenProps extends PlansSectionProps {
  loadCatalog?: LoadCatalog;
  loadAccess?: LoadAccess;
  now?: () => Date;
}

export function StoreScreen({
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  now = () => new Date(),
  ...plans
}: StoreScreenProps) {
  const { state, retry } = useStoreData(loadCatalog, loadAccess);
  return (
    <>
      <ScreenHeader title={text.title} description={text.description} />
      {state.status === 'loading' ? <LoadingState label={text.loading} /> : null}
      {state.status === 'error' ? (
        <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />
      ) : null}
      {state.status === 'ready' && state.value.catalog.subjects.length === 0 ? (
        <EmptyState title={text.emptyTitle} description={text.emptyBody} />
      ) : null}
      {state.status === 'ready' && state.value.catalog.subjects.length > 0 ? (
        <section aria-label={text.regionLabel}>
          <ul className="grid list-none gap-4 p-0 sm:grid-cols-2">
            {state.value.catalog.subjects.map((subject) => {
              const owned = coveringAccess(state.value.access, { subjectId: subject.id }, now());
              const titleId = `materia-${subject.id}`;
              return (
                <li key={subject.id}>
                  <Card aria-labelledby={titleId} className="flex h-full flex-col gap-3">
                    <CardHeader>
                      <CardTitle id={titleId}>
                        <Link
                          to={subjectPath(subject.slug)}
                          className="rounded-sm underline-offset-4 hover:underline"
                        >
                          {subject.title}
                        </Link>
                      </CardTitle>
                      <CardDescription>{subject.description}</CardDescription>
                    </CardHeader>
                    <p className="text-sm text-fg-muted">
                      {text.counts(subject.blocks.length, lessonCount(subject))}
                    </p>
                    {owned ? (
                      <OwnedBadge endsAt={owned.endsAt} />
                    ) : (
                      <PriceLine priceMxn={subject.offer?.priceMxn ?? null} />
                    )}
                    <Button asChild variant="secondary" className="mt-auto self-start">
                      <Link to={subjectPath(subject.slug)} aria-describedby={titleId}>
                        {text.seeDetails}
                      </Link>
                    </Button>
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      <PlansSection {...plans} />
    </>
  );
}
