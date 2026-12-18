// Cambiar el correo de la cuenta. Para quien ya entró con contraseña. Pide el correo nuevo y la contraseña actual, que
// se comprueba con el servidor antes de pedir nada, y explica que el cambio vale hasta confirmar desde el correo.
// Vive detrás de la bandera accountEmailChange, apagada mientras no se resuelva lo que en el servidor depende del
// correo (ver la bandera). Apagada, la pantalla solo dice que todavía no está disponible y lleva a Ayuda
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { useCloud } from '@/app/cloudState';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import { loadCloud } from '@/data/cloud/client';
import { changeEmail } from '@/data/cloud/password';
import { accessLaneText } from '@/i18n/lanes/access';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { TextField } from '@/ui/components/field';
import { PasswordField } from '@/ui/components/password-field';
import { cleanEmail, isValidEmail, redirectUrl } from './accessHelpers';

const text = accessLaneText;
const copy = text.changeEmail;

function Notice({
  id,
  title,
  body,
  action,
}: {
  id: string;
  title: string;
  body?: string;
  action: ReactNode;
}) {
  return (
    <>
      <ScreenHeader title={copy.title} />
      <Card aria-labelledby={id}>
        <CardHeader>
          <CardTitle id={id}>{title}</CardTitle>
          {body ? <CardDescription>{body}</CardDescription> : null}
        </CardHeader>
        {action}
      </Card>
    </>
  );
}

const helpLink = (
  <Button asChild variant="secondary" className="self-start">
    <Link to={shellNavText.paths.help}>{copy.off.action}</Link>
  </Button>
);

export function ChangeEmailScreen() {
  const cloud = useCloud((store) => store.state);
  const [next, setNext] = useState('');
  const [current, setCurrent] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  if (!isFeatureEnabled('accountEmailChange')) {
    return (
      <Notice id="correo-apagado" title={copy.off.title} body={copy.off.body} action={helpLink} />
    );
  }
  if (cloud.status !== 'linked') {
    return (
      <Notice
        id="correo-sin-sesion"
        title={copy.signedOut}
        action={
          <Button asChild className="self-start">
            <Link to={text.paths.signIn}>{text.signIn.submit}</Link>
          </Button>
        }
      />
    );
  }
  // Una cuenta de Google no tiene contraseña que comprobar y su correo es el de Google
  if (cloud.identity.provider === 'google') {
    return (
      <Notice
        id="correo-google"
        title={copy.provider.title}
        body={copy.provider.body}
        action={helpLink}
      />
    );
  }
  const { email } = cloud.identity;

  const cleaned = cleanEmail(next);
  const nextError = !isValidEmail(next)
    ? text.email.invalid
    : cleaned === cleanEmail(email)
      ? copy.errors.same_email
      : null;
  const currentError = current === '' ? text.password.required : null;

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (nextError || currentError) return;
    setBusy(true);
    setMessage(null);
    try {
      const client = await loadCloud();
      if (!client) {
        setMessage({ tone: 'error', text: copy.errors.failed });
        return;
      }
      const result = await changeEmail(client, {
        email,
        current,
        next: cleaned,
        redirectTo: redirectUrl(),
      });
      if (!result.ok) {
        setMessage({ tone: 'error', text: copy.errors[result.reason] });
        return;
      }
      setCurrent('');
      setNext('');
      setSubmitted(false);
      setMessage({ tone: 'ok', text: result.pending ? copy.sent(cleaned) : copy.changed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ScreenHeader title={copy.title} description={copy.description} />
      <Card aria-labelledby="correo-titulo">
        <CardHeader>
          <CardTitle id="correo-titulo">{copy.title}</CardTitle>
          <CardDescription>{copy.currentEmail(email)}</CardDescription>
        </CardHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm text-fg-muted">
          {copy.before.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <form
          className="flex flex-col gap-4"
          noValidate
          aria-labelledby="correo-titulo"
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <TextField
            label={copy.next}
            hint={copy.nextHint}
            type="email"
            autoComplete="email"
            value={next}
            error={submitted ? nextError : null}
            onChange={(event) => {
              setNext(event.target.value);
            }}
          />
          <PasswordField
            label={copy.password}
            autoComplete="current-password"
            value={current}
            error={submitted ? currentError : null}
            onChange={(event) => {
              setCurrent(event.target.value);
            }}
          />
          <p
            role="status"
            className={`min-h-5 text-sm ${message?.tone === 'error' ? 'text-danger' : 'text-fg-muted'}`}
          >
            {message?.text}
          </p>
          <Button type="submit" disabled={busy} className="self-start">
            {busy ? copy.saving : copy.submit}
          </Button>
        </form>
      </Card>
    </>
  );
}
