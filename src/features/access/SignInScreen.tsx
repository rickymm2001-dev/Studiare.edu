// Entrar con correo y contraseña (A1). La sesión se recuerda. Solo en un equipo nuevo pide, además, un código
// que llega al correo (migración 20261201000001). Ya no hay tope de equipos: quien entra aquí cierra la sesión
// del otro (20261231000001), y por eso la pantalla lo dice antes de entrar. Mientras pide el código la sesión de contraseña no se queda abierta en este equipo.
// Debajo del formulario, Continuar con Google o con Apple si su bandera está prendida (ProviderButtons).
import { useState, type SyntheticEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { useAccess } from '@/app/accessState';
import { screenPath } from '@/app/screens';
import { signOutCloud } from '@/data/cloud/account';
import { loadCloud } from '@/data/cloud/client';
import { getDeviceId } from '@/data/cloud/device';
import { readDeviceStatus } from '@/data/cloud/devices';
import { requestDeviceCode, resendSignupCode, signInWithPassword } from '@/data/cloud/password';
import {
  originPath,
  peekReturnPath,
  rememberReturnPath,
  returnPathFromState,
} from '@/data/cloud/returnPath';
import { beginSignInCheck, endSignInCheck } from '@/data/cloud/signInHold';
import { accessLaneText } from '@/i18n/lanes/access';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { TextField } from '@/ui/components/field';
import { cleanEmail, emailFromState, isValidEmail, redirectUrl } from './accessHelpers';
import { AuthFrame } from './AuthFrame';
import { CodeStep } from './CodeStep';
import { ProviderButtons } from './ProviderButtons';

const text = accessLaneText;

type Step = 'password' | 'code' | 'verify';

export function SignInScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(() => emailFromState(location.state));
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [step, setStep] = useState<Step>('password');

  const emailError = isValidEmail(email) ? null : text.email.invalid;
  const passwordError = password === '' ? text.password.required : null;

  /** De dónde viene el alumno, para volver ahí al terminar. El estado de la navegación manda sobre lo que vio antes */
  const origin = () => returnPathFromState(location.state) ?? originPath();

  const sendCode = async (): Promise<boolean | 'rate_limited'> => {
    const cloud = await loadCloud();
    if (!cloud) return false;
    // El código puede llegar con un enlace que abra la app en otra pestaña, así que la ruta se guarda ya
    rememberReturnPath(origin());
    const result = await requestDeviceCode(cloud, {
      email: cleanEmail(email),
      redirectTo: redirectUrl(),
    });
    if (result.ok) return true;
    return result.reason === 'email_rate_limited' ? 'rate_limited' : false;
  };

  /** Una cuenta que nunca verificó su correo. Se manda otro código de registro y se pide aquí mismo */
  const sendSignupCode = async (): Promise<boolean | 'rate_limited'> => {
    const cloud = await loadCloud();
    if (!cloud) return false;
    rememberReturnPath(origin());
    const result = await resendSignupCode(cloud, {
      email: cleanEmail(email),
      redirectTo: redirectUrl(),
    });
    if (result.ok) return true;
    return result.reason === 'email_rate_limited' ? 'rate_limited' : false;
  };

  const goBack = () => {
    void navigate(peekReturnPath() ?? origin() ?? screenPath('home'));
  };

  /** Entra con la contraseña y pregunta al servidor por este equipo. Devuelve true solo si el equipo entra */
  const enterOnThisDevice = async (): Promise<boolean> => {
    const cloud = await loadCloud();
    if (!cloud) {
      setMessage(text.signIn.errors.no_cloud);
      return false;
    }
    const result = await signInWithPassword(cloud, { email: cleanEmail(email), password });
    if (!result.ok) {
      if (result.reason === 'email_not_confirmed') {
        // Sin verificar no hay sesión. En vez de mandarlo a crear la cuenta otra vez, se le manda el código
        setPassword('');
        const sent = await sendSignupCode();
        setStep('verify');
        if (sent !== true) {
          setMessage(
            sent === 'rate_limited' ? text.newDevice.sendLimited : text.signIn.verifyFailed,
          );
        }
        return false;
      }
      setMessage(text.signIn.errors[result.reason]);
      return false;
    }
    setPassword('');
    // El servidor dice si este equipo es nuevo. Sin respuesta se sigue, y el puente de la nube vuelve a revisar
    const status = await readDeviceStatus(cloud, getDeviceId());
    if (status === 'needs_code') {
      await signOutCloud(cloud);
      setStep('code');
      const sent = await sendCode();
      if (sent === 'rate_limited') setMessage(text.newDevice.sendLimited);
      else if (!sent) setMessage(text.newDevice.sendFailed);
      return false;
    }
    return true;
  };

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (emailError || passwordError) return;
    setBusy(true);
    setMessage(null);
    // Hasta saber si este equipo es nuevo, el puente de la nube no une la cuenta con la sesión de la contraseña
    beginSignInCheck();
    const entered = await enterOnThisDevice().finally(() => {
      endSignInCheck();
      setBusy(false);
    });
    if (!entered) return;
    // El equipo entra. El puente, que esperaba, une la cuenta ahora
    useAccess.getState().recheck?.();
    goBack();
  };

  if (step === 'code') {
    return (
      <>
        <ScreenHeader title={text.signIn.title} />
        <Card aria-labelledby="entrar-codigo">
          <CardHeader>
            <CardTitle id="entrar-codigo">{text.newDevice.title}</CardTitle>
            <CardDescription>{text.newDevice.body(cleanEmail(email))}</CardDescription>
          </CardHeader>
          <p role="status" className="mb-2 min-h-5 text-sm text-danger">
            {message}
          </p>
          <CodeStep
            email={cleanEmail(email)}
            purpose="email"
            onResend={sendCode}
            onVerified={goBack}
          />
        </Card>
      </>
    );
  }

  if (step === 'verify') {
    return (
      <>
        <ScreenHeader title={text.signIn.title} />
        <Card aria-labelledby="entrar-verificar">
          <CardHeader>
            <CardTitle id="entrar-verificar">{text.signIn.verifyTitle}</CardTitle>
            <CardDescription>{text.signIn.verifyBody(cleanEmail(email))}</CardDescription>
          </CardHeader>
          <p role="status" className="mb-2 min-h-5 text-sm text-danger">
            {message}
          </p>
          <CodeStep
            email={cleanEmail(email)}
            purpose="signup"
            onResend={sendSignupCode}
            onVerified={goBack}
          />
          <Button
            variant="link"
            className="mt-2 self-start"
            onClick={() => {
              setMessage(null);
              setStep('password');
            }}
          >
            {text.signIn.verifyBack}
          </Button>
        </Card>
      </>
    );
  }

  return (
    <AuthFrame variant="signIn">
      <ScreenHeader title={text.signIn.title} description={text.signIn.description} />
      <Card aria-labelledby="entrar-titulo" lift={false}>
        <CardHeader className="mb-0">
          {/* El h1 de arriba ya lo dice. Este título solo nombra el formulario para el lector de pantalla */}
          <CardTitle id="entrar-titulo" className="sr-only">
            {text.signIn.title}
          </CardTitle>
        </CardHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          aria-labelledby="entrar-titulo"
          onSubmit={(event) => {
            void submit(event);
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
          <TextField
            label={text.password.label}
            type="password"
            autoComplete="current-password"
            value={password}
            error={submitted ? passwordError : null}
            onChange={(event) => {
              setPassword(event.target.value);
            }}
          />
          <p role="status" className="min-h-5 text-sm text-danger">
            {message}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy}>
              {busy ? text.signIn.submitting : text.signIn.submit}
            </Button>
            <Button asChild variant="link">
              <Link to={text.paths.forgot}>{text.signIn.forgot}</Link>
            </Button>
            <Button asChild variant="link">
              <Link to={text.paths.signUp}>{text.signIn.create}</Link>
            </Button>
          </div>
        </form>
        <ProviderButtons onMessage={setMessage} />
      </Card>
    </AuthFrame>
  );
}
