// Crear contraseña para el alumno migrado (M3). Es la página a la que lleva el correo de migración, pública y sin
// compuerta de acceso. Canjea el enlace con verifyWelcomeLink al guardar, no al abrir, para que un revisor de
// enlaces del correo que solo hace GET no lo gaste. Si el enlace venció o ya se usó, la misma página pide el
// correo y manda el código de recuperación de A1, y responde igual exista o no la cuenta. Con la contraseña
// guardada lleva a Mis cursos.
import { useEffect, useState, type SyntheticEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAccess } from '@/app/accessState';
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
import { TextField } from '@/ui/components/field';
import { PasswordField } from '@/ui/components/password-field';
import { cleanEmail, isValidEmail, redirectUrl } from '@/features/access/accessHelpers';
import { AuthFrame } from '@/features/access/AuthFrame';
import { CodeStep } from '@/features/access/CodeStep';
import { StepDots } from '@/features/access/StepDots';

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

  // Mismo marco que Recuperar contraseña (lámina 1 del PPT de vistas editado el 16 de diciembre de 2026). Logo al
  // centro, título, explicación y una sola columna, con Volver a la portada y el modo oscuro abajo
  if (step === 'email') {
    // Con un enlace que falló se dice que venció. Sin enlace no se sabe, y decirlo sería falso
    const ask = tokenHash ? text.expired : text.noLink;
    return (
      <AuthFrame
        layout="single"
        title={ask.title}
        lead={ask.description}
        steps={<StepDots current="email" />}
      >
        <form
          noValidate
          aria-label={ask.title}
          onSubmit={(event) => {
            void requestNew(event);
          }}
        >
          <div className="ax-fields">
            <TextField
              className="ax-field"
              label={text.expired.email}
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
          <div className="ax-actions" data-tight>
            <Button type="submit" disabled={busy}>
              {busy ? text.expired.sending : text.expired.submit}
            </Button>
          </div>
        </form>
      </AuthFrame>
    );
  }

  if (step === 'code') {
    return (
      <AuthFrame
        layout="single"
        title={access.code.label}
        documentTitle={text.createPassword.title}
        lead={text.expired.sent(cleanEmail(email))}
        steps={<StepDots current="code" />}
      >
        <CodeStep
          email={cleanEmail(email)}
          purpose="recovery"
          onResend={sendCode}
          onVerified={() => {
            setVerified(true);
            setStep('password');
          }}
        />
      </AuthFrame>
    );
  }

  // Solo si la persona pasó por el código, que es cuando la pantalla conoce su correo
  const lead =
    verified && email !== ''
      ? `${text.createPassword.description}\n${text.createPassword.forEmail(cleanEmail(email))}`
      : text.createPassword.description;
  return (
    <AuthFrame
      layout="single"
      title={text.createPassword.title}
      lead={lead}
      // Con el enlace del correo hay un solo paso. Los tres se cuentan solo a quien pidió el código aquí
      steps={email === '' ? undefined : <StepDots current="password" />}
    >
      <form
        noValidate
        aria-label={text.createPassword.title}
        onSubmit={(event) => {
          void save(event);
        }}
      >
        <div className="ax-fields">
          <PasswordField
            className="ax-field"
            label={text.createPassword.password}
            hint={access.password.hint(PASSWORD_MIN)}
            autoComplete="new-password"
            value={password}
            error={submitted ? passwordError : null}
            onChange={(event) => {
              setPassword(event.target.value);
            }}
          />
          <PasswordField
            className="ax-field"
            label={text.createPassword.confirm}
            autoComplete="new-password"
            value={confirm}
            error={submitted ? confirmError : null}
            onChange={(event) => {
              setConfirm(event.target.value);
            }}
          />
        </div>
        <p role="status" className="ax-status">
          {message}
        </p>
        <div className="ax-actions" data-tight>
          <Button type="submit" disabled={busy}>
            {busy ? text.createPassword.saving : text.createPassword.submit}
          </Button>
        </div>
      </form>
    </AuthFrame>
  );
}
