// Crear cuenta con correo y contraseña (A1). El correo se verifica una sola vez, con el código que llega al
// crearla. Después la cuenta entra sola y el puente de la nube pide Completa tu registro, que ya existe.
// Mínimo 18 años, con la casilla de siempre. Sin la nube configurada no hay cuenta que crear. Debajo del formulario,
// Continuar con Google o con Apple si su bandera está prendida (ProviderButtons). Esos no piden la casilla, porque la
// cuenta que nace así pasa por Completa tu registro, que confirma la edad.
import { useState, type SyntheticEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { MINIMUM_AGE } from '@/config/signup';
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
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { CheckboxField, TextField } from '@/ui/components/field';
import { cleanEmail, isValidEmail, redirectUrl } from './accessHelpers';
import { AuthFrame } from './AuthFrame';
import { CodeStep } from './CodeStep';
import { ProviderButtons } from './ProviderButtons';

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
        else setMessage(text.signUp.errors[result.reason]);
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

  return (
    <AuthFrame variant="signUp">
      <ScreenHeader title={text.signUp.title} description={text.signUp.description} />
      {step === 'exists' ? (
        <Card aria-labelledby="registro-existe">
          <CardHeader>
            <CardTitle id="registro-existe">{text.signUp.existsTitle}</CardTitle>
            <CardDescription>{text.signUp.existsBody(cleanEmail(email))}</CardDescription>
          </CardHeader>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link to={text.paths.signIn} state={{ email: cleanEmail(email) }}>
                {text.signUp.existsSignIn}
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link to={text.paths.forgot} state={{ email: cleanEmail(email) }}>
                {text.signUp.existsForgot}
              </Link>
            </Button>
            <Button
              type="button"
              variant="link"
              onClick={() => {
                setStep('form');
              }}
            >
              {text.signUp.existsOther}
            </Button>
          </div>
        </Card>
      ) : step === 'code' ? (
        <Card aria-labelledby="registro-codigo">
          <CardHeader>
            <CardTitle id="registro-codigo">{text.signUp.codeTitle}</CardTitle>
            <CardDescription>{text.signUp.codeBody(cleanEmail(email))}</CardDescription>
          </CardHeader>
          <CodeStep
            email={cleanEmail(email)}
            purpose="signup"
            onResend={resend}
            onVerified={goBack}
          />
        </Card>
      ) : (
        <Card aria-labelledby="registro-titulo" lift={false}>
          <CardHeader className="mb-0">
            {/* El h1 de arriba ya lo dice. Este título solo nombra el formulario para el lector de pantalla */}
            <CardTitle id="registro-titulo" className="sr-only">
              {text.signUp.title}
            </CardTitle>
          </CardHeader>
          <form
            className="flex flex-col gap-4"
            noValidate
            aria-labelledby="registro-titulo"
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
              hint={text.password.hint(PASSWORD_MIN)}
              type="password"
              autoComplete="new-password"
              value={password}
              error={submitted ? passwordError : null}
              onChange={(event) => {
                setPassword(event.target.value);
              }}
            />
            <TextField
              label={text.password.confirmLabel}
              type="password"
              autoComplete="new-password"
              value={repeat}
              error={submitted ? repeatError : null}
              onChange={(event) => {
                setRepeat(event.target.value);
              }}
            />
            <CheckboxField
              label={text.signUp.adultAccept(MINIMUM_AGE)}
              checked={adult}
              onChange={(event) => {
                setAdult(event.target.checked);
              }}
            />
            {submitted && !adult ? (
              <p className="text-sm text-danger" role="alert">
                {text.signUp.adultError(MINIMUM_AGE)}
              </p>
            ) : null}
            <p role="status" className="min-h-5 text-sm text-danger">
              {message}
            </p>
            <p className="m-0 text-sm text-fg-muted">
              {text.signUp.legalLead}{' '}
              <Link
                to={screenPath('terms')}
                target="_blank"
                rel="noopener"
                className="font-semibold underline underline-offset-4"
              >
                {text.signUp.legalTerms}
                <span className="sr-only"> ({text.signUp.legalNewTab})</span>
              </Link>{' '}
              {text.signUp.legalAnd}{' '}
              <Link
                to={screenPath('privacyNotice')}
                target="_blank"
                rel="noopener"
                className="font-semibold underline underline-offset-4"
              >
                {text.signUp.legalPrivacy}
                <span className="sr-only"> ({text.signUp.legalNewTab})</span>
              </Link>
              .
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={busy}>
                {busy ? text.signUp.submitting : text.signUp.submit}
              </Button>
              <Button asChild variant="link">
                <Link to={text.paths.signIn}>{text.signUp.haveAccount}</Link>
              </Button>
            </div>
          </form>
          <ProviderButtons onMessage={setMessage} />
        </Card>
      )}
    </AuthFrame>
  );
}
