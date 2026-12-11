// Entrar con correo y contraseña (A1). La sesión se recuerda. Solo en un equipo nuevo pide, además, un código
// que llega al correo, y con dos equipos ya registrados rechaza un tercero (migración 20261201000001). Mientras
// pide el código la sesión de contraseña no se queda abierta en este equipo.
import { useState, type SyntheticEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { useAccess } from '@/app/accessState';
import { screenPath } from '@/app/screens';
import { signOutCloud } from '@/data/cloud/account';
import { loadCloud } from '@/data/cloud/client';
import {
  DEVICE_TEXT_MAX,
  deviceLabel,
  getDeviceId,
  reportRejectedClaim,
} from '@/data/cloud/device';
import { readDeviceStatus } from '@/data/cloud/devices';
import { requestDeviceCode, signInWithPassword } from '@/data/cloud/password';
import { beginSignInCheck, endSignInCheck } from '@/data/cloud/signInHold';
import { accessLaneText } from '@/i18n/lanes/access';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { TextField } from '@/ui/components/field';
import {
  cleanEmail,
  emailFromState,
  isValidEmail,
  redirectUrl,
  returnPathFromState,
} from './accessHelpers';
import { AuthFrame } from './AuthFrame';
import { CodeStep } from './CodeStep';

const text = accessLaneText;

type Step = 'password' | 'code' | 'full';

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

  const sendCode = async (): Promise<boolean> => {
    const cloud = await loadCloud();
    if (!cloud) return false;
    return (await requestDeviceCode(cloud, { email: cleanEmail(email), redirectTo: redirectUrl() }))
      .ok;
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
      setMessage(text.signIn.errors[result.reason]);
      return false;
    }
    setPassword('');
    // El servidor dice si este equipo es nuevo. Sin respuesta se sigue, y el puente de la nube vuelve a revisar
    const status = await readDeviceStatus(cloud, getDeviceId());
    if (status === 'needs_code') {
      await signOutCloud(cloud);
      setStep('code');
      if (!(await sendCode())) setMessage(text.newDevice.sendFailed);
      return false;
    }
    if (status === 'full') {
      // Con la sesión todavía abierta, el servidor deja el aviso del tercer equipo para el administrador
      await reportRejectedClaim(cloud, getDeviceId(), deviceLabel().slice(0, DEVICE_TEXT_MAX));
      await signOutCloud(cloud);
      setStep('full');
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
    void navigate(returnPathFromState(location.state) ?? screenPath('home'));
  };

  if (step === 'full') {
    return (
      <>
        <ScreenHeader title={text.signIn.title} />
        <Card aria-labelledby="entrar-lleno">
          <CardHeader>
            <CardTitle id="entrar-lleno">{text.newDevice.full.title}</CardTitle>
            <CardDescription>{text.newDevice.full.body}</CardDescription>
          </CardHeader>
          <Button
            variant="secondary"
            className="self-start"
            onClick={() => {
              setStep('password');
            }}
          >
            {text.newDevice.full.back}
          </Button>
        </Card>
      </>
    );
  }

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
            onVerified={() => {
              void navigate(returnPathFromState(location.state) ?? screenPath('home'));
            }}
          />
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
      </Card>
    </AuthFrame>
  );
}
