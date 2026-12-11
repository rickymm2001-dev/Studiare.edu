// Tienda (C2). Lista las materias publicadas con lo que traen y su precio, o la insignia Ya es tuya si el
// alumno ya las tiene. Sirve con y sin sesión. Los precios salen de la oferta de cada materia, nunca del código.
// Rediseño de marca. Tres datos de la compra bajo el título y tarjetas con la inicial de la materia en la fuente de
// títulos de la app (Plus Jakarta Sans por omisión), sus conteos y el precio grande al pie. Con la bandera courseWaitlist
// prendida en el servidor, al final van los cursos próximos, sin precio y con su registro anticipado
import { Layers } from 'lucide-react';
import { Link } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isPregradoBuild } from '@/config/audience';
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
import { LoadFailed, OwnedBadge, PriceTag } from './parts';
import { subjectPath } from './paths';
import { useStoreData } from './useStoreData';
import { defaultLoadUpcoming, type LoadUpcoming } from '@/features/waitlist/loaders';
import { StoreUpcomingCourses } from '@/features/waitlist/UpcomingCourses';
import { useUpcomingCourses } from '@/features/waitlist/useUpcomingCourses';

const text = contentLaneText.store;

export interface StoreScreenProps extends PlansSectionProps {
  loadCatalog?: LoadCatalog;
  loadAccess?: LoadAccess;
  /** Los cursos próximos con registro anticipado. Llegan vacíos con la bandera apagada o sin servidor */
  loadUpcoming?: LoadUpcoming;
  now?: () => Date;
}

/** La inicial de la materia en un cuadro, como el lomo de un libro */
export function SubjectMonogram({ title }: { title: string }) {
  return (
    <span
      aria-hidden
      className="grid size-12 shrink-0 place-items-center rounded-md bg-primary-soft font-display text-2xl font-extrabold text-primary-ink"
    >
      {title.trim().charAt(0).toUpperCase()}
    </span>
  );
}

const loadNoUpcoming: LoadUpcoming = () => Promise.resolve([]);

export function StoreScreen({
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  loadUpcoming = defaultLoadUpcoming,
  now = () => new Date(),
  ...plans
}: StoreScreenProps) {
  const { state, retry } = useStoreData(loadCatalog, loadAccess);
  // Los cursos próximos son solo de la construcción de pregrado. En las demás ni se pregunta al servidor
  const upcoming = useUpcomingCourses(isPregradoBuild() ? loadUpcoming : loadNoUpcoming);
  return (
    <>
      <ScreenHeader title={text.title} description={text.description} />
      <div className="rounded-lg border border-line bg-surface px-5 py-4">
        <ul
          aria-label={text.factsLabel}
          className="m-0 flex list-none flex-wrap gap-x-8 gap-y-2 p-0 text-sm font-medium text-fg"
        >
          {text.facts.map((fact) => (
            <li key={fact} className="flex items-center gap-2">
              <span aria-hidden className="size-1.5 rounded-full bg-primary-ink" />
              {fact}
            </li>
          ))}
        </ul>
      </div>
      {state.status === 'loading' ? <LoadingState label={text.loading} /> : null}
      {state.status === 'error' ? (
        <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />
      ) : null}
      {state.status === 'ready' && state.value.catalog.subjects.length === 0 ? (
        <EmptyState title={text.emptyTitle} description={text.emptyBody} />
      ) : null}
      {state.status === 'ready' && state.value.catalog.subjects.length > 0 ? (
        <section aria-label={text.regionLabel}>
          <ul className="grid list-none gap-5 p-0 sm:grid-cols-2 xl:grid-cols-3">
            {state.value.catalog.subjects.map((subject) => {
              const owned = coveringAccess(state.value.access, { subjectId: subject.id }, now());
              const titleId = `materia-${subject.id}`;
              return (
                <li key={subject.id}>
                  <Card aria-labelledby={titleId} className="flex h-full flex-col gap-4 p-6">
                    <div className="flex items-start gap-4">
                      <SubjectMonogram title={subject.title} />
                      <CardHeader className="mb-0 min-w-0">
                        <CardTitle
                          id={titleId}
                          className="font-display text-2xl font-extrabold tracking-tight"
                        >
                          <Link
                            to={subjectPath(subject.slug)}
                            className="rounded-sm underline-offset-4 hover:underline"
                          >
                            {subject.title}
                          </Link>
                        </CardTitle>
                        <p className="m-0 flex items-center gap-1.5 text-sm text-fg-muted">
                          <Layers aria-hidden className="size-4" />
                          {text.counts(subject.blocks.length, lessonCount(subject))}
                        </p>
                      </CardHeader>
                    </div>
                    <CardDescription className="text-[0.9375rem]">
                      {subject.description}
                    </CardDescription>
                    <div className="mt-auto flex flex-wrap items-end justify-between gap-4 border-t border-line pt-4">
                      {owned ? (
                        <OwnedBadge endsAt={owned.endsAt} />
                      ) : (
                        <PriceTag
                          label={text.wholeSubjectLabel}
                          priceMxn={subject.offer?.priceMxn ?? null}
                        />
                      )}
                      <Button asChild>
                        <Link to={subjectPath(subject.slug)} aria-describedby={titleId}>
                          {text.seeDetails}
                        </Link>
                      </Button>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      <StoreUpcomingCourses courses={upcoming} />
      <PlansSection {...plans} />
    </>
  );
}
