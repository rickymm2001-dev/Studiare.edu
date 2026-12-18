// Ayuda (/ayuda). Las preguntas que más se repiten, cada una con el enlace a la pantalla donde se resuelve, y el
// contacto. Se lee con sesión y sin ella. El correo y el WhatsApp de ayuda salen de la configuración de la página
// publicada (src/config/support.ts). Sin el dato esa línea no sale, y sin ninguno de los dos se dice a quién pedir
// ayuda sin inventar una dirección
import { Mail, MessageCircle } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { readSupportEmail, readSupportWhatsapp, supportMailto } from '@/config/support';
import { whatsappChatLink } from '@/engines/courseSupport';
import { helpLaneText } from '@/i18n/lanes/help';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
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
  // Un enlace con ancla, como el Contacto del pie (/ayuda#contacto), lleva a esa tarjeta. El enrutador no lo hace solo
  const { hash } = useLocation();
  useEffect(() => {
    if (hash.length < 2) return;
    const timer = setTimeout(() => {
      const target = document.getElementById(hash.slice(1));
      // jsdom no implementa scrollIntoView, por eso se revisa que exista
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ block: 'start' });
      }
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [hash]);
  return (
    <>
      <ScreenHeader title={text.title} description={text.description} />
      <div className="flex w-full max-w-reading flex-col gap-4">
        <section aria-label={text.topicsLabel} className="flex flex-col gap-4">
          {text.topics.map((topic) => (
            <Card
              key={topic.id}
              id={topic.id}
              lift={false}
              aria-labelledby={`ayuda-${topic.id}`}
              className="flex scroll-mt-24 flex-col gap-2"
            >
              <CardTitle id={`ayuda-${topic.id}`}>{topic.question}</CardTitle>
              {topic.answer.map((paragraph) => (
                <p key={paragraph} className="m-0">
                  {paragraph}
                </p>
              ))}
              <p className="m-0 flex flex-wrap gap-x-5 gap-y-1">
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
            </Card>
          ))}
        </section>

        <Card id="contacto" lift={false} aria-labelledby="ayuda-contacto" className="scroll-mt-24">
          <CardHeader>
            <CardTitle id="ayuda-contacto">{text.contact.title}</CardTitle>
            <CardDescription>{hasContact ? text.contact.intro : text.contact.none}</CardDescription>
          </CardHeader>
          {hasContact ? (
            <div className="flex flex-wrap gap-2">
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
            <p className="mt-3 mb-0 text-sm text-fg-muted">{text.contact.emailLine(email)}</p>
          ) : null}
        </Card>
      </div>
    </>
  );
}
