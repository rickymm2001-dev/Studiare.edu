// Olvidé mi contraseña (A1). Pide el correo, manda un código, y con el código abre una sesión de recuperación
// donde se elige la contraseña nueva. Quien abre el ENLACE del mismo correo llega directo al paso de la contraseña
// nueva (RecoveryRedirect), porque el enlace ya abrió la sesión y gastó el código. Es una de las dos veces que se pide código por correo, junto con el
// equipo nuevo. Responde igual exista o no la cuenta, para no revelar quién la tiene.
import { useEffect, useRef, useState, useSyncExternalStore, type SyntheticEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAccess } from '@/app/accessState';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { loadCloud } from '@/data/cloud/client';
import { signOutCloud } from '@/data/cloud/account';
import {
  beginPasswordRecovery,
  endPasswordRecovery,
  getVerifiedRecoveryToken,
  hasRecoveryLapsed,
  hasRecoveryLink,
  isRecentRecoverySession,
  subscribeRecoveryLink,
} from '@/data/cloud/recovery';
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

type Step = 'email' | 'code' | 'password' | 'checking';

export function ForgotPasswordScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  // Llegó por el enlace del correo. La sesión ya está abierta y solo falta elegir la contraseña
  const [fromLink] = useState(() => hasRecoveryLink());
  // El token de la dirección nunca se verificó (venció, ya se usó o era inventado). Se explica al pedir otro
  const [linkFailed] = useState(() => hasRecoveryLapsed());
  const linked = useSyncExternalStore(subscribeRecoveryLink, hasRecoveryLink, () => false);
  // Guardar y cancelar terminan la recuperación a propósito, y no son un cierre de sesión inesperado
  const leaving = useRef(false);
  // El formulario de contraseña no se abre hasta comprobar que la sesión nació de una recuperación reciente
  const [step, setStep] = useState<Step>(fromLink ? 'checking' : 'email');
  const [email, setEmail] = useState(() => emailFromState(location.state));
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(() =>
    linkFailed ? text.forgot.linkExpired : null,
  );

  // Desde que se pide el código hasta que se guarda la contraseña, el puente de la nube no reclama el
  // dispositivo con la sesión de recuperación. Al salir de la pantalla se quita y se revisa de nuevo
  // La limpieza se difiere un turno y se cancela si el efecto vuelve a montarse, porque StrictMode desmonta y monta
  // de prueba en desarrollo y no debe borrar el token verificado del enlace
  const recovering = step !== 'email';
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!recovering) return;
    if (endTimer.current !== null) {
      clearTimeout(endTimer.current);
      endTimer.current = null;
    }
    beginPasswordRecovery();
    return () => {
      endTimer.current = setTimeout(() => {
        endTimer.current = null;
        endPasswordRecovery();
        useAccess.getState().recheck?.();
      }, 0);
    };
  }, [recovering]);

  // Un enlace que no sirvió ya se explicó. Se quita la marca para que nada más lo traiga aquí
  useEffect(() => {
    if (linkFailed) endPasswordRecovery();
  }, [linkFailed]);

  // Si se cierra la sesión del enlace con el formulario abierto, ya no hay con qué guardar
  useEffect(() => {
    if (fromLink && !linked && !leaving.current && step === 'password') {
      setStep('email');
      setMessage(text.forgot.linkExpired);
    }
  }, [fromLink, linked, step]);

  // Con el enlace se comprueba que la sesión nació de una recuperación reciente. La dirección sola no basta, porque
  // cualquiera puede escribirla sobre una sesión normal. Sin esa prueba se vuelve a pedir el correo
  useEffect(() => {
    if (!fromLink) return;
    let stopped = false;
    const reject = () => {
      if (stopped) return;
      endPasswordRecovery();
      setStep('email');
      setMessage(text.forgot.linkExpired);
    };
    void loadCloud()
      .then(async (cloud) => {
        if (!cloud) {
          reject();
          return;
        }
        const { data } = await cloud.auth.getSession();
        if (stopped) return;
        const sessionToken = data.session?.access_token;
        if (
          !data.session ||
          sessionToken !== getVerifiedRecoveryToken() ||
          !isRecentRecoverySession(sessionToken)
        ) {
          reject();
          return;
        }
        const known = data.session.user.email;
        if (known) setEmail((current) => current || known);
        setStep('password');
      })
      .catch(() => {
        reject();
      });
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

  const cancel = async () => {
    leaving.current = true;
    endPasswordRecovery();
    await signOutCloud(await loadCloud());
    void navigate(text.paths.signIn);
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
      // Con el enlace, la sesión debe seguir siendo la que el SDK validó. Si cambió, ya no se guarda sin la actual
      if (fromLink) {
        const { data } = await cloud.auth.getSession();
        if (data.session?.access_token !== getVerifiedRecoveryToken()) {
          leaving.current = true;
          endPasswordRecovery();
          setStep('email');
          setMessage(text.forgot.linkExpired);
          return;
        }
      }
      const result = await updatePassword(cloud, password);
      if (!result.ok) {
        setMessage(text.forgot.errors[result.reason]);
        return;
      }
      setPassword('');
      // Se termina antes de salir, para que RecoveryRedirect no regrese aquí con la marca anterior
      leaving.current = true;
      endPasswordRecovery();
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
      {step === 'checking' ? (
        <p role="status" className="text-fg-muted">
          {text.forgot.checking}
        </p>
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
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={busy}>
                {busy ? text.forgot.saving : text.forgot.submit}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  void cancel();
                }}
              >
                {text.forgot.cancel}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}
    </>
  );
}
