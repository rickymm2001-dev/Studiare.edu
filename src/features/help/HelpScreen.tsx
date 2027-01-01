// Ayuda (/ayuda). Las preguntas que más se repiten, plegadas y con una abierta a la vez, cada una con el enlace a la
// pantalla donde se resuelve. A un lado van el recorrido, que solo ve quien ya entró, y el contacto. Se lee con sesión y
// sin ella. El correo y el WhatsApp de ayuda salen de la configuración de la página publicada (src/config/support.ts).
// Sin el dato esa línea no sale, y sin ninguno de los dos se dice a quién pedir ayuda sin inventar una dirección
import { ChevronDown, Compass, Mail, MessageCircle } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { usePreferences } from '@/app/preferences';
import { readSupportEmail, readSupportWhatsapp, supportMailto } from '@/config/support';
import { whatsappChatLink } from '@/engines/courseSupport';
import { requestTour } from '@/features/tour/tourRequest';
import { tourAvailable } from '@/features/tour/tourState';
import { helpLaneText, type HelpTopic } from '@/i18n/lanes/help';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { scrollToElement } from '@/ui/scroll';
import { HELP_PATHS } from './paths';

const text = helpLaneText;

export interface HelpScreenProps {
  /** Se pasan en pruebas. Por omisión salen de la configuración de la página publicada */
  email?: string | null;
  whatsapp?: string | null;
}

export function HelpScreen({
  email = readSupportEmail(),
  whatsapp = readSupportWhatsapp(),
}: HelpScreenProps) {
  const whatsappLink = whatsapp ? whatsappChatLink(whatsapp, text.contact.whatsappMessage) : null;
  const hasContact = email !== null || whatsappLink !== null;
  // Un enlace con ancla, como el Contacto del pie (/ayuda#contacto) o una pregunta (/ayuda#factura), la abre y la lleva a
  // la vista. El enrutador no lo hace solo
  const { hash } = useLocation();
  useEffect(() => {
    if (hash.length < 2) return;
    const timer = setTimeout(() => {
      const target = document.getElementById(hash.slice(1));
      if (target instanceof HTMLDetailsElement) target.open = true;
      scrollToElement(target);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [hash]);
  return (
    <>
      <ScreenHeader title={text.title} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
        <Card aria-labelledby="ayuda-preguntas" className="pb-2 sm:px-7 sm:pt-6">
          <CardTitle as="h2" id="ayuda-preguntas" className="mb-1 text-xl">
            {text.topicsLabel}
          </CardTitle>
          {text.topics.map((topic, index) => (
            <Question key={topic.id} topic={topic} defaultOpen={index === 0} />
          ))}
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          <TourCard />
          <Card id="contacto" aria-labelledby="ayuda-contacto" className="scroll-mt-4">
            <CardHeader>
              <CardTitle as="h2" id="ayuda-contacto" className="text-xl">
                {text.contact.title}
              </CardTitle>
              <CardDescription className="text-base">
                {hasContact ? text.contact.intro : text.contact.none}
              </CardDescription>
            </CardHeader>
            {hasContact ? (
              <div className="mt-3 flex flex-col gap-2">
                {email ? (
                  <Button asChild variant="secondary">
                    <a href={supportMailto(email, text.contact.mailSubject)}>
                      <Mail aria-hidden />
                      {text.contact.email}
                    </a>
                  </Button>
                ) : null}
                {whatsappLink ? (
                  <Button asChild variant="secondary">
                    <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                      <MessageCircle aria-hidden />
                      {text.contact.whatsapp}
                      <span className="sr-only"> ({text.contact.newTab})</span>
                    </a>
                  </Button>
                ) : null}
              </div>
            ) : null}
            {email ? (
              <p className="mt-3 mb-0 text-sm break-words text-fg-muted">
                {text.contact.emailLine(email)}
              </p>
            ) : null}
          </Card>
        </div>
      </div>
    </>
  );
}

/** Una pregunta con su respuesta. El nombre compartido hace que el navegador cierre la que estaba abierta */
function Question({ topic, defaultOpen }: { topic: HelpTopic; defaultOpen: boolean }) {
  return (
    <details
      id={topic.id}
      name="ayuda"
      open={defaultOpen}
      className="group border-b border-line last:border-b-0"
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-4 rounded-sm py-2 text-fg transition-colors group-open:text-primary-ink hover:text-primary-ink [&::-webkit-details-marker]:hidden">
        <h3 className="m-0 min-w-0 flex-1 text-xl font-semibold tracking-normal">
          {topic.question}
        </h3>
        <ChevronDown
          aria-hidden
          className="size-5 shrink-0 text-fg-muted transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="animate-rise flex max-w-[68ch] flex-col gap-2.5 pb-4 text-lg leading-relaxed">
        {topic.answer.map((paragraph) => (
          <p key={paragraph} className="m-0">
            {paragraph}
          </p>
        ))}
        <p className="m-0 flex flex-wrap gap-x-5">
          {topic.links.map((link) => (
            <Link
              key={link.target}
              to={HELP_PATHS[link.target]}
              className="inline-flex min-h-11 items-center font-semibold text-primary-ink underline underline-offset-4 hover:decoration-2"
            >
              {link.label}
            </Link>
          ))}
        </p>
      </div>
    </details>
  );
}

/** Volver a ver el recorrido. El recorrido vive en el marco de la app y solo corre con una cuenta abierta */
function TourCard() {
  const role = usePreferences((state) => state.role);
  const signedIn = usePreferences((state) => state.sessionUserId !== null);
  if (!signedIn || !tourAvailable(role)) return null;
  return (
    <Card tone="soft" aria-labelledby="ayuda-recorrido" className="flex flex-col gap-3">
      <CardTitle as="h2" id="ayuda-recorrido" className="text-xl text-heading">
        {text.tour.title}
      </CardTitle>
      <p className="m-0 text-base leading-relaxed">{text.tour.body}</p>
      {/* La marca le dice al recorrido a dónde regresar el foco cuando vuelve a esta pantalla */}
      <Button variant="light" onClick={requestTour} data-tour-request="">
        <Compass aria-hidden />
        {text.tour.button}
      </Button>
    </Card>
  );
}
