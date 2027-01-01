// /proximamente/:slug. La página pública del registro anticipado de un curso próximo. Sin cuenta y sin pago. Muestra
// el curso, las condiciones tal como las fijó el servidor (el texto terms y el porcentaje) y el formulario. Si el servidor no devuelve el
// curso (bandera apagada, curso no listado, sin servidor) dice que no está disponible. Si no se pudo leer, por la
// conexión, lo dice y deja volver a intentar. Con sesión, nombre y correo ya
// van llenos
import { Link, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { useCloud } from '@/app/cloudState';
import { readSupportEmail, supportMailto } from '@/config/support';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { useLoaded } from '@/features/store/useLoaded';
import { Badge } from '@/ui/components/badge';
import { EmptyState, ErrorState, LoadingState } from '@/ui/states/states';
import {
  defaultJoinWaitlist,
  loadUpcomingOrThrow,
  readArrivalCode,
  type JoinWaitlist,
  type LoadUpcoming,
} from './loaders';
import { WaitlistForm } from './WaitlistForm';

const text = waitlistLaneText;

export interface WaitlistScreenProps {
  loadUpcoming?: LoadUpcoming;
  join?: JoinWaitlist;
  readCode?: () => Promise<string | null>;
  /** El correo de ayuda para la baja. Por omisión el de VITE_SUPPORT_EMAIL, o ninguno */
  supportEmail?: string | null;
}

/**
 * Las condiciones del registro, con el texto y el porcentaje del servidor. Sin texto de condiciones no hay bloque.
 * Debajo, siempre, cómo pedir la baja
 */
export function WaitlistConditions({
  course,
  supportEmail,
}: {
  course: UpcomingCourse;
  supportEmail: string | null;
}) {
  const terms = course.terms.trim();
  return (
    <>
      {terms ? (
        <section
          aria-labelledby="condiciones-registro"
          className="flex flex-col gap-2 border-t border-line pt-5"
        >
          <h2 id="condiciones-registro" className="m-0 text-lg font-bold text-heading">
            {text.page.conditionsTitle}
          </h2>
          {course.discountPct > 0 ? (
            <p className="m-0 text-sm font-semibold text-fg">
              {text.page.offerLine(course.discountPct)}
            </p>
          ) : null}
          <p className="m-0 max-w-prose whitespace-pre-line text-sm leading-relaxed text-fg">
            {terms}
          </p>
        </section>
      ) : null}
      <p className="m-0 text-sm text-fg-muted">
        {supportEmail ? (
          <>
            {text.page.removalWithEmail}{' '}
            <a
              href={supportMailto(supportEmail, text.page.removalMailSubject)}
              className="underline underline-offset-4"
            >
              {supportEmail}
            </a>
            .
          </>
        ) : (
          text.page.removal
        )}
      </p>
    </>
  );
}

export function WaitlistScreen({
  loadUpcoming = loadUpcomingOrThrow,
  join = defaultJoinWaitlist,
  readCode = readArrivalCode,
  supportEmail = readSupportEmail(),
}: WaitlistScreenProps) {
  const { slug = '' } = useParams();
  const { state, retry } = useLoaded(loadUpcoming);
  const identity = useCloud((store) =>
    store.state.status === 'linked' ? store.state.identity : null,
  );
  const prefill = { name: identity?.alias ?? '', email: identity?.email ?? '' };

  if (state.status === 'loading') return <LoadingState label={text.page.loading} />;
  if (state.status === 'error') {
    return (
      <div className="mx-auto flex w-full max-w-reading flex-col gap-4 px-5 py-8">
        <ErrorState
          title={text.page.failedTitle}
          description={text.page.failedBody}
          onRetry={retry}
        />
      </div>
    );
  }
  const course = state.value.find((item) => item.slug === slug);
  if (!course) {
    return (
      <div className="mx-auto flex w-full max-w-reading flex-col gap-4 px-5 py-8">
        <EmptyState title={text.page.notFoundTitle} description={text.page.notFoundBody} />
        <Link to={screenPath('home')} className="self-start underline underline-offset-4">
          {text.page.backHome}
        </Link>
      </div>
    );
  }
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-6 px-5 py-8">
      <Badge variant="info" className="self-start">
        {text.page.badge}
      </Badge>
      <ScreenHeader
        title={`${course.title}. ${text.page.titleSuffix}`}
        description={course.blurb}
      />
      <p className="m-0 text-fg">{text.page.intro}</p>
      <WaitlistConditions course={course} supportEmail={supportEmail} />
      <WaitlistForm
        slug={course.slug}
        join={join}
        readCode={readCode}
        prefill={prefill}
        codeByEmail={course.discountPct > 0}
      />
    </div>
  );
}

/** Lo que carga la ruta, con los cargadores de verdad */
export function WaitlistRoute() {
  return <WaitlistScreen />;
}
