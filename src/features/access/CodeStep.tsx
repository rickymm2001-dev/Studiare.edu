// Paso del código del correo (A1). Lo usan el registro, el dispositivo nuevo y Olvidé mi contraseña. Escribe
// el código, lo verifica con el propósito que toque y avisa cuando abrió la sesión. Puede pedir otro código.
import { useState, type SyntheticEvent } from 'react';
import { EMAIL_CODE, normalizeEmailCode } from '@/data/cloud/account';
import { loadCloud } from '@/data/cloud/client';
import { verifyAccessCode, type CodePurpose } from '@/data/cloud/password';
import { accessLaneText } from '@/i18n/lanes/access';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';

const text = accessLaneText.code;

export function CodeStep({
  email,
  purpose,
  onVerified,
  onResend,
}: {
  email: string;
  purpose: CodePurpose;
  /** Se llama cuando el código abrió la sesión. El puente de la nube hace el resto */
  onVerified: () => void;
  /**
   * Pide otro código. Responde si salió bien, o rate_limited si el proyecto ya mandó demasiados correos en la hora.
   * Sin esta función no se ofrece reenviar
   */
  onResend?: () => Promise<boolean | 'rate_limited'>;
}) {
  const [code, setCode] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // El código ya no sirve (venció o ya se usó). Lo que toca es pedir otro, y el botón se vuelve el principal
  const [spent, setSpent] = useState(false);
  const clean = normalizeEmailCode(code);
  const formatError = EMAIL_CODE.test(clean) ? null : text.format;

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (formatError) return;
    setBusy(true);
    setMessage(null);
    try {
      const cloud = await loadCloud();
      if (!cloud) {
        setMessage(text.errors.failed);
        return;
      }
      const result = await verifyAccessCode(cloud, { email, code: clean, purpose });
      if (result.ok) onVerified();
      else {
        setMessage(text.errors[result.reason]);
        setSpent(result.reason === 'invalid' && Boolean(onResend));
      }
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!onResend) return;
    setBusy(true);
    setMessage(null);
    try {
      const sent = await onResend();
      setMessage(
        sent === true
          ? text.resent
          : sent === 'rate_limited'
            ? text.errors.rate_limited
            : text.errors.failed,
      );
      if (sent === true) setSpent(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(event) => {
        void submit(event);
      }}
    >
      <TextField
        label={text.label}
        hint={text.hint}
        value={code}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={16}
        error={submitted ? formatError : null}
        onChange={(event) => {
          setCode(event.target.value);
          setMessage(null);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={spent ? 'secondary' : 'primary'} disabled={busy}>
          {busy ? text.verifying : text.submit}
        </Button>
        {onResend ? (
          <Button
            type="button"
            variant={spent ? 'primary' : 'secondary'}
            disabled={busy}
            onClick={() => {
              void resend();
            }}
          >
            {text.resend}
          </Button>
        ) : null}
      </div>
      <p role="status" className={`min-h-5 text-sm ${spent ? 'text-danger' : 'text-fg-muted'}`}>
        {message}
      </p>
    </form>
  );
}
