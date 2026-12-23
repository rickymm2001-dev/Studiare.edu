// Repasar cuando no hay nada que mostrar. Sin tarjetas dice de dónde salen, con un botón principal, y explica en tres
// pasos cómo funciona el repaso. Con todas suspendidas lleva a Buscar tarjetas, que es donde se reanudan
import { Link } from 'react-router';
import type { ReactNode } from 'react';
import { screenPath } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import { isFeatureEnabled } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { CardPile } from './CardPile';
import { HowItWorks } from './HowItWorks';

export function ReviewEmpty({
  allSuspended,
  noDecksBody,
}: {
  /** Tiene tarjetas, pero todas están suspendidas */
  allSuspended: boolean;
  /** El texto sin mazos de la construcción del ENARM, que depende del plan */
  noDecksBody: ReactNode;
}) {
  const pregrado = isPregradoBuild();
  const copy = allSuspended
    ? {
        title: t.review.allSuspendedTitle,
        body: t.review.allSuspendedBody,
        cta: t.review.goToExplore,
        to: screenPath('explore'),
      }
    : pregrado
      ? {
          title: t.review.noCardsTitle,
          body: t.review.noCardsBody,
          cta: t.review.goToOutlines,
          to: screenPath('outlines'),
        }
      : {
          title: t.review.noDecksTitle,
          body: noDecksBody,
          cta: t.review.goToDecks,
          to: screenPath('decks'),
        };
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
      <CardPile behind={2}>
        <Card
          lift={false}
          aria-labelledby="sin-mazos"
          className="flex flex-col gap-3 rounded-xl p-5 sm:p-8"
        >
          <h2
            id="sin-mazos"
            className="text-4xl leading-tight font-bold tracking-tight text-heading sm:text-5xl"
          >
            {copy.title}
          </h2>
          <p className="max-w-prose text-fg-muted">{copy.body}</p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button asChild size="lg">
              <Link to={copy.to}>{copy.cta}</Link>
            </Button>
            {pregrado && !allSuspended ? (
              <Button asChild size="lg" variant="secondary">
                <Link to={screenPath('decks')}>{reviewStudyText.empty.decks}</Link>
              </Button>
            ) : null}
          </div>
          {pregrado && !allSuspended && isFeatureEnabled('fileCards') ? (
            <Button asChild variant="link" className="self-start px-0">
              <Link to={t.lanes.fileCards.paths.index}>{reviewStudyText.empty.files}</Link>
            </Button>
          ) : null}
        </Card>
      </CardPile>
      {allSuspended ? null : (
        <section aria-labelledby="como-funciona" className="flex flex-col gap-4 lg:pt-6">
          <h2 id="como-funciona" className="text-lg font-bold">
            {reviewStudyText.how.title}
          </h2>
          <HowItWorks />
        </section>
      )}
    </div>
  );
}
