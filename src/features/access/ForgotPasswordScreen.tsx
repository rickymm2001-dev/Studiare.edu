// Olvidé mi contraseña (A1). Pide el correo, manda un código, y con el código abre una sesión de recuperación
// donde se elige la contraseña nueva. Quien abre el ENLACE del mismo correo llega directo al paso de la contraseña
// nueva (RecoveryRedirect), porque el enlace ya abrió la sesión y gastó el código. Es una de las dos veces que se pide código por correo, junto con el
// equipo nuevo. Responde igual exista o no la cuenta, para no revelar quién la tiene. El diseño es el de las láminas
// 34 a 36 (AuthFrame, una columna). La contraseña nueva se escribe dos veces. Cancelar se conserva, discreto, porque
// cierra la sesión de recuperación.
import { useEffect, useRef, useState, useSyncExternalStore, type SyntheticEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAccess } from '@/app/accessState';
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
import { TextField } from '@/ui/components/field';
import { PasswordField } from '@/ui/components/password-field';
import { cleanEmail, emailFromState, isValidEmail, redirectUrl } from './accessHelpers';
import { AuthFrame } from './AuthFrame';
import { CodeStep } from './CodeStep';
import { StepDots } from './StepDots';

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
  const [repeat, setRepeat] = useState('');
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
  const repeatError = repeat === password ? null : text.password.mismatch;

  const send = async (): Promise<boolean | 'rate_limited'> => {
    const cloud = await loadCloud();
    if (!cloud) return false;
    const result = await requestPasswordReset(cloud, {
      email: cleanEmail(email),
      redirectTo: redirectUrl(),
    });
    if (result.ok) return true;
    return result.reason === 'rate_limited' ? 'rate_limited' : false;
  };

  const sendFirst = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (emailError) return;
    setBusy(true);
    setMessage(null);
    try {
      const sent = await send();
      if (sent === true) setStep('code');
      else if (sent === 'rate_limited') setMessage(text.forgot.errors.rate_limited);
      // Todavía no hay contraseña que guardar. Lo que no salió fue el código
      else setMessage(text.newDevice.sendFailed);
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
    if (passwordError || repeatError) return;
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

  const backLink = (
    <Link to={text.paths.signIn} className="ax-link">
      {text.forgot.back}
    </Link>
  );

  if (step === 'code') {
    return (
      <AuthFrame
        layout="single"
        title={text.forgot.codeTitle}
        documentTitle={text.forgot.title}
        lead={text.forgot.codeBody}
        steps={<StepDots current="code" />}
      >
        <CodeStep
          email={cleanEmail(email)}
          purpose="recovery"
          onResend={send}
          onVerified={() => {
            setSubmitted(false);
            setStep('password');
          }}
          aside={backLink}
        />
      </AuthFrame>
    );
  }

  if (step === 'checking') {
    return (
      <AuthFrame layout="single" title={text.forgot.title}>
        <p role="status" className="ax-status" data-tone="muted">
          {text.forgot.checking}
        </p>
      </AuthFrame>
    );
  }

  if (step === 'password') {
    return (
      <AuthFrame
        layout="single"
        title={text.forgot.newTitle}
        documentTitle={text.forgot.title}
        lead={fromLink ? text.forgot.fromLink : text.password.hint(PASSWORD_MIN)}
        // Quien llega con el enlace del correo no escribió ningún código, para él es un solo paso
        steps={fromLink ? undefined : <StepDots current="password" />}
      >
        <form
          noValidate
          aria-label={text.forgot.newTitle}
          onSubmit={(event) => {
            void save(event);
          }}
        >
          <div className="ax-fields">
            <PasswordField
              className="ax-field"
              label={text.forgot.newPassword}
              hint={fromLink ? text.password.hint(PASSWORD_MIN) : undefined}
              autoComplete="new-password"
              value={password}
              error={submitted ? passwordError : null}
              onChange={(event) => {
                setPassword(event.target.value);
              }}
            />
            <PasswordField
              className="ax-field"
              label={text.forgot.repeatPassword}
              autoComplete="new-password"
              value={repeat}
              error={submitted ? repeatError : null}
              onChange={(event) => {
                setRepeat(event.target.value);
              }}
            />
          </div>
          <p role="status" className="ax-status">
            {message}
          </p>
          <div className="ax-actions" data-tight>
            <Button type="submit" disabled={busy}>
              {busy ? text.forgot.saving : text.forgot.submit}
            </Button>
          </div>
          <div className="ax-below">
            <button
              type="button"
              className="ax-link"
              disabled={busy}
              onClick={() => {
                void cancel();
              }}
            >
              {text.forgot.cancel}
            </button>
          </div>
        </form>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      layout="single"
      title={text.forgot.title}
      lead={text.forgot.description}
      steps={<StepDots current="email" />}
    >
      <form
        noValidate
        aria-label={text.forgot.title}
        onSubmit={(event) => {
          void sendFirst(event);
        }}
      >
        <div className="ax-fields">
          <TextField
            className="ax-field"
            label={text.email.label}
            type="email"
            autoComplete="email"
            value={email}
            error={submitted ? emailError : null}
            onChange={(event) => {
              setEmail(event.target.value);
            }}
          />
        </div>
        <p role="status" className="ax-status">
          {message}
        </p>
        <div className="ax-actions">
          <Button type="submit" disabled={busy}>
            {busy ? text.forgot.sending : text.forgot.sendSubmit}
          </Button>
          {backLink}
        </div>
      </form>
    </AuthFrame>
  );
}
