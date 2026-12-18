// Cambiar contraseña (A1). Para quien ya entró. Pide la actual y la nueva. La actual se comprueba con el
// servidor antes de cambiar nada, para que una sesión abierta y olvidada no baste para quitarle la cuenta a su dueño.
// Quien no la recuerda, o entró con Google y nunca eligió una, tiene aquí mismo la salida. Recuperar contraseña manda
// un código a su correo, que es la otra prueba de que la cuenta es suya, y ahí elige la nueva.
import { useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { useCloud } from '@/app/cloudState';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { loadCloud } from '@/data/cloud/client';
import { PASSWORD_MIN, changePassword, passwordProblem } from '@/data/cloud/password';
import { accessLaneText } from '@/i18n/lanes/access';
import { Button } from '@/ui/components/button';
import { Card, CardHeader, CardTitle } from '@/ui/components/card';
import { PasswordField } from '@/ui/components/password-field';

const text = accessLaneText;

export function ChangePasswordScreen() {
  const cloud = useCloud((store) => store.state);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  if (cloud.status !== 'linked') {
    return (
      <>
        <ScreenHeader title={text.changePassword.title} />
        <Card aria-labelledby="cambiar-sin-sesion">
          <CardHeader>
            <CardTitle id="cambiar-sin-sesion">{text.changePassword.signedOut}</CardTitle>
          </CardHeader>
          <Button asChild className="self-start">
            <Link to={text.paths.signIn}>{text.signIn.submit}</Link>
          </Button>
        </Card>
      </>
    );
  }
  const { email } = cloud.identity;
  // Una cuenta que nació con Google puede no tener contraseña, y entonces no hay contraseña actual que escribir
  const fromGoogle = cloud.identity.provider === 'google';
  const recover = (label: string) => (
    <Link
      to={text.paths.forgot}
      state={{ email }}
      className="font-semibold text-primary-ink underline underline-offset-4"
    >
      {label}
    </Link>
  );

  const problem = passwordProblem(next, email);
  const nextError = problem
    ? problem === 'short'
      ? text.password.problems.short(PASSWORD_MIN)
      : text.password.problems[problem]
    : null;
  const currentError = current === '' ? text.password.required : null;

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (currentError || nextError) return;
    setBusy(true);
    setMessage(null);
    try {
      const client = await loadCloud();
      if (!client) {
        setMessage({ tone: 'error', text: text.changePassword.errors.failed });
        return;
      }
      const result = await changePassword(client, { email, current, next });
      if (!result.ok) {
        setMessage({ tone: 'error', text: text.changePassword.errors[result.reason] });
        return;
      }
      setCurrent('');
      setNext('');
      setSubmitted(false);
      setMessage({ tone: 'ok', text: text.changePassword.done });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ScreenHeader
        title={text.changePassword.title}
        description={text.changePassword.description}
      />
      <Card aria-labelledby="cambiar-titulo">
        <CardHeader>
          <CardTitle id="cambiar-titulo">{text.changePassword.title}</CardTitle>
        </CardHeader>
        {fromGoogle ? (
          <p role="note" className="m-0 text-sm text-fg-muted">
            {text.changePassword.googleNote} {recover(text.changePassword.googleRecover)}
          </p>
        ) : null}
        <form
          className="flex flex-col gap-4"
          noValidate
          aria-labelledby="cambiar-titulo"
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <PasswordField
            label={text.changePassword.current}
            autoComplete="current-password"
            value={current}
            error={submitted ? currentError : null}
            onChange={(event) => {
              setCurrent(event.target.value);
            }}
          />
          <p className="m-0 -mt-2 text-sm">{recover(text.changePassword.forgotCurrent)}</p>
          <PasswordField
            label={text.changePassword.next}
            hint={text.password.hint(PASSWORD_MIN)}
            autoComplete="new-password"
            value={next}
            error={submitted ? nextError : null}
            onChange={(event) => {
              setNext(event.target.value);
            }}
          />
          <p
            role="status"
            className={`min-h-5 text-sm ${message?.tone === 'error' ? 'text-danger' : 'text-fg-muted'}`}
          >
            {message?.text}
          </p>
          <Button type="submit" disabled={busy} className="self-start">
            {busy ? text.changePassword.saving : text.changePassword.submit}
          </Button>
        </form>
      </Card>
    </>
  );
}
