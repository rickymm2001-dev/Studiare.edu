// Crear cuenta con correo y contraseña (A1). El correo se verifica una sola vez, con el código que llega al
// crearla. Después la cuenta entra sola y el puente de la nube pide Completa tu registro, que ya existe.
// Mínimo 18 años, con la casilla de siempre. Sin la nube configurada no hay cuenta que crear. Debajo del formulario,
// Continuar con Google o con Apple si su bandera está prendida (ProviderButtons). Esos no piden la casilla, porque la
// cuenta que nace así pasa por Completa tu registro, que confirma la edad. El diseño es el de la lámina 32
// (AuthFrame). La lámina no dibuja el botón de crear la cuenta ni la casilla de edad, y aquí se conservan porque
// sin ellos la cuenta no se puede crear.
import { useState, type SyntheticEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { screenPath } from '@/app/screens';
import { MINIMUM_AGE } from '@/config/signup';
import { PENDING_INVITE_DAYS, readPendingInvite } from '@/data/attribution/pendingInvite';
import { loadCloud } from '@/data/cloud/client';
import {
  originPath,
  peekReturnPath,
  rememberReturnPath,
  returnPathFromState,
} from '@/data/cloud/returnPath';
import {
  PASSWORD_MIN,
  passwordProblem,
  resendSignupCode,
  signUpWithPassword,
} from '@/data/cloud/password';
import { accessLaneText } from '@/i18n/lanes/access';
import { Button } from '@/ui/components/button';
import { CheckboxField, TextField } from '@/ui/components/field';
import { PasswordField } from '@/ui/components/password-field';
import { cleanEmail, isValidEmail, redirectUrl } from './accessHelpers';
import { AuthFrame } from './AuthFrame';
import { CodeStep } from './CodeStep';
import { LegalLine } from './LegalLine';
import { ProviderButtons, ProviderNote } from './ProviderButtons';

const text = accessLaneText;

export function SignUpScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [adult, setAdult] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [step, setStep] = useState<'form' | 'code' | 'exists'>('form');
  // Llegó con el enlace de un compañero y el enlace sigue guardado en este navegador. No se dice quién lo invitó
  const [invited] = useState(() => readPendingInvite() !== null);

  const problem = passwordProblem(password, email);
  const emailError = isValidEmail(email) ? null : text.email.invalid;
  const passwordError = problem
    ? problem === 'short'
      ? text.password.problems.short(PASSWORD_MIN)
      : text.password.problems[problem]
    : null;
  const repeatError = repeat === password ? null : text.password.mismatch;

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (emailError || passwordError || repeatError || !adult) return;
    setBusy(true);
    setMessage(null);
    try {
      const cloud = await loadCloud();
      if (!cloud) {
        setMessage(text.signUp.errors.no_cloud);
        return;
      }
      const result = await signUpWithPassword(cloud, {
        email: cleanEmail(email),
        password,
        redirectTo: redirectUrl(),
      });
      if (!result.ok) {
        // Un correo con cuenta no recibe código, así que en vez del paso del código va el aviso
        if (result.reason === 'already_registered') setStep('exists');
        else if (result.reason === 'invitation_required' && invited) {
          // El enlace del compañero sigue guardado. Crear la cuenta falló por el registro cerrado, no por su enlace
          setMessage(text.signUp.invitedClosed(PENDING_INVITE_DAYS));
        } else setMessage(text.signUp.errors[result.reason]);
        return;
      }
      // La ruta de origen se guarda ahora, porque el enlace del correo puede abrir la app en otra pestaña
      rememberReturnPath(returnPathFromState(location.state) ?? originPath());
      // Sin confirmación de correo en el proyecto, la sesión ya abrió y el puente sigue solo
      if (result.needsCode) setStep('code');
      else goBack();
    } finally {
      setBusy(false);
    }
  };

  /** Termina en la pantalla de donde venía el alumno, o en Inicio si no venía de ninguna */
  const goBack = () => {
    void navigate(peekReturnPath() ?? screenPath('home'));
  };

  const resend = async (): Promise<boolean | 'rate_limited'> => {
    const cloud = await loadCloud();
    if (!cloud) return false;
    const result = await resendSignupCode(cloud, {
      email: cleanEmail(email),
      redirectTo: redirectUrl(),
    });
    if (result.ok) return true;
    return result.reason === 'email_rate_limited' ? 'rate_limited' : false;
  };

  if (step === 'exists') {
    return (
      <AuthFrame
        layout="single"
        title={text.signUp.existsTitle}
        documentTitle={text.signUp.documentTitle}
        lead={text.signUp.existsBody(cleanEmail(email))}
      >
        <div className="ax-actions" data-tight>
          <Button asChild>
            <Link to={text.paths.signIn} state={{ email: cleanEmail(email) }}>
              {text.signUp.existsSignIn}
            </Link>
          </Button>
          <Link to={text.paths.forgot} state={{ email: cleanEmail(email) }} className="ax-link">
            {text.signUp.existsForgot}
          </Link>
        </div>
        <div className="ax-below">
          <button
            type="button"
            className="ax-link"
            onClick={() => {
              setStep('form');
            }}
          >
            {text.signUp.existsOther}
          </button>
        </div>
      </AuthFrame>
    );
  }

  if (step === 'code') {
    return (
      <AuthFrame
        layout="single"
        title={text.signUp.codeTitle}
        documentTitle={text.signUp.documentTitle}
        lead={text.signUp.codeBody(cleanEmail(email))}
      >
        <CodeStep
          email={cleanEmail(email)}
          purpose="signup"
          onResend={resend}
          onVerified={goBack}
        />
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      layout="split"
      title={text.signUp.title}
      documentTitle={text.signUp.documentTitle}
      lead={text.signUp.description}
      tab="signUp"
      note={
        <>
          {invited ? (
            <>
              <span>{text.signUp.invited}</span>
              {'\n'}
            </>
          ) : null}
          <ProviderNote />
        </>
      }
    >
      <form
        noValidate
        aria-label={text.signUp.documentTitle}
        onSubmit={(event) => {
          void submit(event);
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
          <PasswordField
            className="ax-field"
            label={text.password.label}
            hint={text.password.hint(PASSWORD_MIN)}
            autoComplete="new-password"
            value={password}
            error={submitted ? passwordError : null}
            onChange={(event) => {
              setPassword(event.target.value);
            }}
          />
          <PasswordField
            className="ax-field"
            label={text.password.confirmLabel}
            autoComplete="new-password"
            value={repeat}
            error={submitted ? repeatError : null}
            onChange={(event) => {
              setRepeat(event.target.value);
            }}
          />
        </div>
        <CheckboxField
          className="ax-check"
          label={text.signUp.adultAccept(MINIMUM_AGE)}
          checked={adult}
          onChange={(event) => {
            setAdult(event.target.checked);
          }}
        />
        {submitted && !adult ? (
          <p className="ax-status" role="alert">
            {text.signUp.adultError(MINIMUM_AGE)}
          </p>
        ) : null}
        <p role="status" className="ax-status">
          {message}
        </p>
        <Button type="submit" className="ax-submit" disabled={busy}>
          {busy ? text.signUp.submitting : text.signUp.submit}
        </Button>
      </form>
      <ProviderButtons onMessage={setMessage} />
      <LegalLine />
    </AuthFrame>
  );
}
