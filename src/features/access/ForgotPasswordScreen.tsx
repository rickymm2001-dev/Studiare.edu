// Olvidé mi contraseña (A1). Pide el correo, manda un código, y con el código abre una sesión de recuperación
// donde se elige la contraseña nueva. Quien abre el ENLACE del mismo correo llega directo al paso de la contraseña
// nueva (RecoveryRedirect), porque el enlace ya abrió la sesión y gastó el código. Es una de las dos veces que se pide código por correo, junto con el
// equipo nuevo. Responde igual exista o no la cuenta, para no revelar quién la tiene.
import { useEffect, useState, type SyntheticEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAccess } from '@/app/accessState';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { loadCloud } from '@/data/cloud/client';
import { beginPasswordRecovery, endPasswordRecovery, hasRecoveryLink } from '@/data/cloud/recovery';
import {
  PASSWORD_MIN,
  passwordProblem,
  requestPasswordReset,
  updatePassword,
} from '@/data/cloud/password';
import { accessLaneText } from '@/i18n/lanes/access';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { TextField } from '@/ui/components/field';
import { cleanEmail, emailFromState, isValidEmail, redirectUrl } from './accessHelpers';
import { CodeStep } from './CodeStep';

const text = accessLaneText;

type Step = 'email' | 'code' | 'password';

export function ForgotPasswordScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  // Llegó por el enlace del correo. La sesión ya está abierta y solo falta elegir la contraseña
  const [fromLink] = useState(() => hasRecoveryLink());
  const [step, setStep] = useState<Step>(fromLink ? 'password' : 'email');
  const [email, setEmail] = useState(() => emailFromState(location.state));
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Desde que se pide el código hasta que se guarda la contraseña, el puente de la nube no reclama el
  // dispositivo con la sesión de recuperación. Al salir de la pantalla se quita y se revisa de nuevo
  const recovering = step !== 'email';
  useEffect(() => {
    if (!recovering) return;
    beginPasswordRecovery();
    return () => {
      endPasswordRecovery();
      useAccess.getState().recheck?.();
    };
  }, [recovering]);

  // Con el enlace se comprueba que la sesión exista. Si el enlace no abrió nada, se vuelve a pedir el correo
  useEffect(() => {
    if (!fromLink) return;
    let stopped = false;
    void loadCloud()
      .then(async (cloud) => {
        if (!cloud) return;
        const { data } = await cloud.auth.getSession();
        if (stopped) return;
        if (!data.session) {
          setStep('email');
          setMessage(text.forgot.linkExpired);
        } else {
          const known = data.session.user.email;
          if (known) setEmail((current) => current || known);
        }
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [fromLink]);

  const emailError = isValidEmail(email) ? null : text.email.invalid;
  const problem = passwordProblem(password, email);
  const passwordError = problem
    ? problem === 'short'
      ? text.password.problems.short(PASSWORD_MIN)
      : text.password.problems[problem]
    : null;

  const send = async (): Promise<boolean> => {
    const cloud = await loadCloud();
    if (!cloud) return false;
    const result = await requestPasswordReset(cloud, {
      email: cleanEmail(email),
      redirectTo: redirectUrl(),
    });
    if (!result.ok && result.reason === 'rate_limited') setMessage(text.forgot.errors.rate_limited);
    return result.ok;
  };

  const sendFirst = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (emailError) return;
    setBusy(true);
    setMessage(null);
    try {
      if (await send()) setStep('code');
      else setMessage((current) => current ?? text.forgot.errors.failed);
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (passwordError) return;
    setBusy(true);
    setMessage(null);
    try {
      const cloud = await loadCloud();
      if (!cloud) {
        setMessage(text.forgot.errors.failed);
        return;
      }
      const result = await updatePassword(cloud, password);
      if (!result.ok) {
        setMessage(text.forgot.errors[result.reason]);
        return;
      }
      setPassword('');
      void navigate(screenPath('home'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ScreenHeader title={text.forgot.title} description={text.forgot.description} />
      {step === 'email' ? (
        <Card aria-labelledby="recuperar-titulo">
          <CardHeader>
            <CardTitle id="recuperar-titulo">{text.forgot.title}</CardTitle>
          </CardHeader>
          <form
            className="flex flex-col gap-4"
            noValidate
            aria-labelledby="recuperar-titulo"
            onSubmit={(event) => {
              void sendFirst(event);
            }}
          >
            <TextField
              label={text.email.label}
              type="email"
              autoComplete="email"
              value={email}
              error={submitted ? emailError : null}
              onChange={(event) => {
                setEmail(event.target.value);
              }}
            />
            <p role="status" className="min-h-5 text-sm text-danger">
              {message}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={busy}>
                {busy ? text.forgot.sending : text.forgot.sendSubmit}
              </Button>
              <Button asChild variant="link">
                <Link to={text.paths.signIn}>{text.forgot.back}</Link>
              </Button>
            </div>
          </form>
        </Card>
      ) : null}
      {step === 'code' ? (
        <Card aria-labelledby="recuperar-codigo">
          <CardHeader>
            <CardTitle id="recuperar-codigo">{text.code.label}</CardTitle>
            <CardDescription>{text.forgot.sent(cleanEmail(email))}</CardDescription>
          </CardHeader>
          <CodeStep
            email={cleanEmail(email)}
            purpose="recovery"
            onResend={send}
            onVerified={() => {
              setStep('password');
            }}
          />
        </Card>
      ) : null}
      {step === 'password' ? (
        <Card aria-labelledby="recuperar-nueva">
          <CardHeader>
            <CardTitle id="recuperar-nueva">{text.forgot.newPassword}</CardTitle>
            {fromLink ? <CardDescription>{text.forgot.fromLink}</CardDescription> : null}
          </CardHeader>
          <form
            className="flex flex-col gap-4"
            noValidate
            aria-labelledby="recuperar-nueva"
            onSubmit={(event) => {
              void save(event);
            }}
          >
            <TextField
              label={text.forgot.newPassword}
              hint={text.password.hint(PASSWORD_MIN)}
              type="password"
              autoComplete="new-password"
              value={password}
              error={submitted ? passwordError : null}
              onChange={(event) => {
                setPassword(event.target.value);
              }}
            />
            <p role="status" className="min-h-5 text-sm text-danger">
              {message}
            </p>
            <Button type="submit" disabled={busy} className="self-start">
              {busy ? text.forgot.saving : text.forgot.submit}
            </Button>
          </form>
        </Card>
      ) : null}
    </>
  );
}
