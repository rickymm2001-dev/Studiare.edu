// /resena. La encuesta que Paco manda a los exalumnos. Pública, sin cuenta y pensada para el teléfono. Arriba avisa de la
// página nueva, luego van las preguntas y al enviar da las gracias. La abre el servidor (bandera alumniReviews), y si
// está cerrada lo dice. Si no se pudo leer, por la conexión, también lo dice y deja volver a intentar. Fuera de producción y sin nube es un prototipo que no envía nada, con su etiqueta. /resena/noe es
// la misma encuesta solo para quien tomó clase con Noé, con sus cursos y sin preguntar quién dio la clase. La general ya no
// ofrece los cursos de un tutor con encuesta propia
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { alumniReviewsApi, isAlumniDemo } from '@/data/alumniReviews/api';
import {
  surveySubjects,
  type AlumniReviewsApi,
  type ResearchOutcome,
  type SurveyTeacher,
} from '@/data/alumniReviews/alumniReviews';
import { useLoaded } from '@/features/store/useLoaded';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { t } from '@/i18n/core';
import { alumniLaneText, surveyWording, type SurveyWording } from '@/i18n/lanes/alumniReviews';
import { alumniPaths } from '@/i18n/lanes/publicPaths';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { AlumniSurveyForm } from './AlumniSurveyForm';

const text = alumniLaneText;
const RESEARCH_SLUG = 'investigacion';

function MovedNotice({ words }: { words: SurveyWording }) {
  return (
    <p className="m-0 flex flex-col gap-0.5 rounded-lg bg-primary-soft px-5 py-4 text-fg">
      <strong className="text-xl text-heading">{words.noticeTitle}</strong>
      <span>
        {words.noticeBody}{' '}
        <a
          href={text.page.movedUrl}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-primary-ink underline underline-offset-4"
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
  words,
}: {
  name: string;
  research: ResearchOutcome;
  offer: boolean;
  demo: boolean;
  words: SurveyWording;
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
      <p className="m-0 text-fg">{words.doneBody}</p>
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
  teacher,
}: {
  api?: Pick<AlumniReviewsApi, 'options' | 'submit'>;
  demo?: boolean;
  /** La encuesta de un solo tutor (/resena/noe) */
  teacher?: SurveyTeacher | undefined;
}) {
  const load = useCallback(() => api.options(), [api]);
  const { state, retry } = useLoaded(load);
  const [done, setDone] = useState<{ name: string; research: ResearchOutcome } | null>(null);
  const options =
    state.status === 'ready' && state.value ? surveySubjects(state.value, teacher) : null;
  const words = surveyWording(teacher);

  if (state.status === 'loading') return <LoadingState label={text.page.loading} />;
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-7 px-5 py-8">
      <title>{t.app.documentTitle(words.documentTitle)}</title>
      {done ? (
        <Thanks
          {...done}
          offer={(options?.researchDiscountPct ?? 0) > 0}
          demo={demo}
          words={words}
        />
      ) : state.status === 'error' ? (
        <ErrorState
          title={text.page.failedTitle}
          description={text.page.failedBody}
          onRetry={retry}
        />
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
          <MovedNotice words={words} />
          <header className="flex flex-col gap-2">
            <h1 tabIndex={-1} className="screen-title outline-none">
              {words.title}
            </h1>
            <p className="m-0 text-fg-muted">{words.lead}</p>
            {demo ? (
              <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
                <Badge variant="simulated">{text.demo.badge}</Badge>
                {text.demo.formNote}
              </p>
            ) : null}
          </header>
          <AlumniSurveyForm
            options={options}
            submit={api.submit}
            onDone={setDone}
            teacher={teacher}
          />
        </>
      )}
    </div>
  );
}

/** Lo que carga la ruta, con la capa de datos de verdad */
export function AlumniSurveyRoute() {
  return <AlumniSurveyScreen />;
}

/** /resena/noe, la encuesta de los alumnos de Noé */
export function AlumniNoeSurveyRoute() {
  return <AlumniSurveyScreen teacher="noe_ceballos" />;
}
