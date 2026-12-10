// Crear contraseña para el alumno migrado (M3). Es la página a la que lleva el correo de migración, pública y sin
// compuerta de acceso. Canjea el enlace con verifyWelcomeLink al guardar, no al abrir, para que un revisor de
// enlaces del correo que solo hace GET no lo gaste. Si el enlace venció o ya se usó, la misma página pide el
// correo y manda el código de recuperación de A1, y responde igual exista o no la cuenta. Con la contraseña
// guardada lleva a Mis cursos.
import { useEffect, useState, type SyntheticEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAccess } from '@/app/accessState';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { loadCloud } from '@/data/cloud/client';
import {
  PASSWORD_MIN,
  passwordProblem,
  requestPasswordReset,
  updatePassword,
} from '@/data/cloud/password';
import { beginPasswordRecovery, endPasswordRecovery } from '@/data/cloud/recovery';
import { verifyWelcomeLink } from '@/data/cloud/welcome';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { migrationLaneText } from '@/i18n/lanes/migration';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { TextField } from '@/ui/components/field';
import { cleanEmail, isValidEmail, redirectUrl } from '@/features/access/accessHelpers';
import { CodeStep } from '@/features/access/CodeStep';

const text = migrationLaneText;
const access = accessLaneText;

type Step = 'password' | 'email' | 'code';

export function CreatePasswordScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // El token se copia al montar y se quita de la dirección, para que no quede en el historial ni en un
  // marcador. Sale de la URL con replaceState, sin recargar
  const [tokenHash] = useState(() => params.get('token_hash'));
  useEffect(() => {
    if (!params.has('token_hash')) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('token_hash');
    window.history.replaceState(window.history.state, '', url.toString());
  }, [params]);
  // Sin enlace en la dirección se pide uno nuevo desde el principio
  const [step, setStep] = useState<Step>(tokenHash ? 'password' : 'email');
  // Con el enlace canjeado o con el código verificado ya hay sesión de recuperación
  const [verified, setVerified] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // La sesión de recuperación solo sirve para elegir la contraseña. El puente de la nube no reclama el
  // dispositivo con ella, y al salir se vuelve a revisar con las reglas de siempre (A1)
  useEffect(() => {
    beginPasswordRecovery();
    return () => {
      endPasswordRecovery();
      useAccess.getState().recheck?.();
    };
  }, []);

  const emailError = isValidEmail(email) ? null : text.expired.emailInvalid;
  const problem = passwordProblem(password);
  const passwordError = problem
    ? problem === 'short'
      ? access.password.problems.short(PASSWORD_MIN)
      : access.password.problems[problem]
    : null;
  const confirmError = confirm === password ? null : text.createPassword.errors.mismatch;

  const sendCode = async (): Promise<boolean> => {
    const cloud = await loadCloud();
    if (!cloud) return false;
    const result = await requestPasswordReset(cloud, {
      email: cleanEmail(email),
      redirectTo: redirectUrl(),
    });
    if (!result.ok && result.reason === 'rate_limited')
      setMessage(text.expired.errors.rate_limited);
    return result.ok;
  };

  const requestNew = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (emailError) return;
    setBusy(true);
    setMessage(null);
    try {
      if (await sendCode()) {
        setSubmitted(false);
        setStep('code');
      } else setMessage((current) => current ?? text.expired.errors.failed);
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (passwordError || confirmError) return;
    setBusy(true);
    setMessage(null);
    try {
      const cloud = await loadCloud();
      if (!cloud) {
        setMessage(text.createPassword.errors.no_cloud);
        return;
      }
      if (!verified) {
        if (!tokenHash) {
          setStep('email');
          return;
        }
        const link = await verifyWelcomeLink(cloud, tokenHash);
        if (!link.ok) {
          if (link.reason === 'invalid') {
            // Vencido o ya usado. La misma página pide uno nuevo
            setStep('email');
            setSubmitted(false);
          } else {
            setMessage(
              link.reason === 'rate_limited'
                ? text.createPassword.errors.rate_limited
                : text.createPassword.errors.failed,
            );
          }
          return;
        }
        setVerified(true);
      }
      const result = await updatePassword(cloud, password);
      if (!result.ok) {
        setMessage(text.createPassword.errors[result.reason]);
        return;
      }
      setPassword('');
      setConfirm('');
      void navigate(contentLaneText.paths.myCourses);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ScreenHeader
        title={step === 'email' ? text.expired.title : text.createPassword.title}
        description={step === 'email' ? text.expired.description : text.createPassword.description}
      />
      {step === 'email' ? (
        <Card aria-labelledby="migrado-correo">
          <CardHeader className="mb-0">
            <CardTitle id="migrado-correo" className="sr-only">
              {text.expired.title}
            </CardTitle>
          </CardHeader>
          <form
            className="flex flex-col gap-4"
            noValidate
            aria-labelledby="migrado-correo"
            onSubmit={(event) => {
              void requestNew(event);
            }}
          >
            <TextField
              label={text.expired.email}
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
            <Button type="submit" disabled={busy} className="self-start">
              {busy ? text.expired.sending : text.expired.submit}
            </Button>
          </form>
        </Card>
      ) : null}
      {step === 'code' ? (
        <Card aria-labelledby="migrado-codigo">
          <CardHeader>
            <CardTitle id="migrado-codigo">{access.code.label}</CardTitle>
            <CardDescription>{text.expired.sent(cleanEmail(email))}</CardDescription>
          </CardHeader>
          <CodeStep
            email={cleanEmail(email)}
            purpose="recovery"
            onResend={sendCode}
            onVerified={() => {
              setVerified(true);
              setStep('password');
            }}
          />
        </Card>
      ) : null}
      {step === 'password' ? (
        <Card aria-labelledby="migrado-contrasena">
          <CardHeader>
            <CardTitle id="migrado-contrasena" className="sr-only">
              {text.createPassword.title}
            </CardTitle>
            {/* Solo si la persona pasó por el código, que es cuando la pantalla conoce su correo */}
            {verified && email !== '' ? (
              <CardDescription>{text.createPassword.forEmail(cleanEmail(email))}</CardDescription>
            ) : null}
          </CardHeader>
          <form
            className="flex flex-col gap-4"
            noValidate
            aria-labelledby="migrado-contrasena"
            onSubmit={(event) => {
              void save(event);
            }}
          >
            <TextField
              label={text.createPassword.password}
              hint={access.password.hint(PASSWORD_MIN)}
              type="password"
              autoComplete="new-password"
              value={password}
              error={submitted ? passwordError : null}
              onChange={(event) => {
                setPassword(event.target.value);
              }}
            />
            <TextField
              label={text.createPassword.confirm}
              type="password"
              autoComplete="new-password"
              value={confirm}
              error={submitted ? confirmError : null}
              onChange={(event) => {
                setConfirm(event.target.value);
              }}
            />
            <p role="status" className="min-h-5 text-sm text-danger">
              {message}
            </p>
            <Button type="submit" disabled={busy} className="self-start">
              {busy ? text.createPassword.saving : text.createPassword.submit}
            </Button>
          </form>
        </Card>
      ) : null}
    </>
  );
}
