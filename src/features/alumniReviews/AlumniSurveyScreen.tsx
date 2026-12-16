// /resena. La encuesta que Paco manda a los exalumnos. Pública, sin cuenta y pensada para el teléfono. Arriba avisa de la
// página nueva, luego van las preguntas y al enviar da las gracias. La abre el servidor (bandera alumniReviews), y si
// está cerrada lo dice. Fuera de producción y sin nube es un prototipo que no envía nada, con su etiqueta
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { alumniReviewsApi, isAlumniDemo } from '@/data/alumniReviews/api';
import type { AlumniReviewsApi, ResearchOutcome } from '@/data/alumniReviews/alumniReviews';
import { useLoaded } from '@/features/store/useLoaded';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { t } from '@/i18n/core';
import { alumniLaneText } from '@/i18n/lanes/alumniReviews';
import { alumniPaths } from '@/i18n/lanes/publicPaths';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { AlumniSurveyForm } from './AlumniSurveyForm';

const text = alumniLaneText;
const RESEARCH_SLUG = 'investigacion';

function MovedNotice() {
  return (
    <p className="m-0 flex flex-col gap-0.5 rounded-lg bg-primary px-5 py-4 text-primary-fg">
      <strong className="text-xl">{text.page.movedTitle}</strong>
      <span>
        {text.page.movedBody}{' '}
        <a
          href={text.page.movedUrl}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-primary-fg underline underline-offset-4"
        >
          {text.page.movedLink}
        </a>
      </span>
    </p>
  );
}

function Thanks({
  name,
  research,
  offer,
  demo,
}: {
  name: string;
  research: ResearchOutcome;
  offer: boolean;
  demo: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // El mensaje reemplaza a toda la encuesta, así que el foco y la vista pasan a él
  useEffect(() => {
    window.scrollTo({ top: 0 });
    ref.current?.focus();
  }, []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="status"
      className="flex flex-col items-start gap-4 outline-none"
    >
      <h1 className="screen-title break-words">{text.done.title(name)}</h1>
      <p className="m-0 text-fg">{text.done.body}</p>
      {research === 'joined' ? (
        <p className="m-0 text-fg">{offer ? text.done.researchOffer : text.done.researchNoOffer}</p>
      ) : null}
      {research === 'failed' ? (
        <p className="m-0 text-fg">
          {text.done.researchFailed}{' '}
          <Link to={waitlistPath(RESEARCH_SLUG)} className="underline underline-offset-4">
            {text.done.researchLink}
          </Link>
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {demo ? (
          <Button asChild>
            <Link to={alumniPaths.prototype}>{text.demo.next}</Link>
          </Button>
        ) : null}
        <Button asChild variant={demo ? 'secondary' : 'primary'}>
          <Link to={screenPath('home')}>{text.done.visit}</Link>
        </Button>
      </div>
    </div>
  );
}

export function AlumniSurveyScreen({
  api = alumniReviewsApi,
  demo = isAlumniDemo(),
}: {
  api?: Pick<AlumniReviewsApi, 'options' | 'submit'>;
  demo?: boolean;
}) {
  const load = useCallback(() => api.options(), [api]);
  const { state } = useLoaded(load);
  const [done, setDone] = useState<{ name: string; research: ResearchOutcome } | null>(null);
  const options = state.status === 'ready' ? state.value : null;

  if (state.status === 'loading') return <LoadingState label={text.page.loading} />;
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-7 px-5 py-8">
      <title>{t.app.documentTitle(text.page.documentTitle)}</title>
      {done ? (
        <Thanks {...done} offer={(options?.researchDiscountPct ?? 0) > 0} demo={demo} />
      ) : !options || options.subjects.length === 0 ? (
        <div className="flex flex-col items-start gap-4">
          <h1 tabIndex={-1} className="screen-title outline-none">
            {text.page.closedTitle}
          </h1>
          <p className="m-0 text-fg">{text.page.closedBody}</p>
          <Button asChild>
            <Link to={screenPath('home')}>{text.page.closedLink}</Link>
          </Button>
        </div>
      ) : (
        <>
          <MovedNotice />
          <header className="flex flex-col gap-2">
            <h1 tabIndex={-1} className="screen-title outline-none">
              {text.page.title}
            </h1>
            <p className="m-0 text-fg-muted">{text.page.lead}</p>
            {demo ? (
              <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
                <Badge variant="simulated">{text.demo.badge}</Badge>
                {text.demo.formNote}
              </p>
            ) : null}
          </header>
          <AlumniSurveyForm options={options} submit={api.submit} onDone={setDone} />
        </>
      )}
    </div>
  );
}

/** Lo que carga la ruta, con la capa de datos de verdad */
export function AlumniSurveyRoute() {
  return <AlumniSurveyScreen />;
}
