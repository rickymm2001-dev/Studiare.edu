// Reenviar el enlace para crear la contraseña, en la ficha de una persona en Personas. Sirve sobre todo para los alumnos
// que llegaron del sitio anterior y no recibieron o perdieron el correo de bienvenida. Usa el mismo camino que Olvidé mi
// contraseña en la entrada (passwordLink.ts). Solo lo ve un administrador. Pide confirmar antes de mandar, dice que está
// mandando, dice si se mandó o por qué no, y espera un minuto antes de dejar mandarlo otra vez a la misma cuenta. El
// envío no queda en el historial de la persona, porque eso pediría cambiar el servidor
import { useEffect, useRef, useState } from 'react';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import type { AppRole } from '@/engines/roles';
import { passwordLinkText } from '@/i18n/lanes/passwordLink';
import { Button } from '@/ui/components/button';
import { ActionNote, ConfirmPanel } from '../CourseAdminShared';
import {
  canSendPasswordLink,
  cooldownLeft,
  markPasswordLinkSent,
  secondsLeft,
  sendPasswordLink,
  type PasswordLinkSender,
} from './passwordLink';
import { personName } from './personText';

const copy = passwordLinkText;

interface Note {
  kind: 'ok' | 'error';
  text: string;
}

/** Lo que falta de la espera de esa cuenta, en milisegundos. Mientras falte algo se vuelve a pintar cada segundo */
function useCooldown(userId: string): [number, () => void] {
  const [now, setNow] = useState(() => Date.now());
  const left = cooldownLeft(userId, now);
  const waiting = left > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [waiting]);
  return [
    left,
    () => {
      setNow(Date.now());
    },
  ];
}

export function PersonPasswordLink({
  person,
  callerRole,
  hasPassword,
  send = sendPasswordLink,
  quiet = false,
}: {
  person: Pick<DirectoryRow, 'userId' | 'email' | 'fullName' | 'alias'>;
  callerRole: AppRole;
  /** Si ya creó su contraseña. null cuando el servidor no lo dijo, y entonces se ofrece crearla */
  hasPassword: boolean | null;
  /** Se pasa en pruebas. Por omisión manda el correo de Olvidé mi contraseña */
  send?: PasswordLinkSender;
  /** Como texto y no como botón, donde lo principal es otra cosa */
  quiet?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  // Un segundo clic antes de que React pinte el botón desactivado no manda otro correo
  const sending = useRef(false);
  const [left, recheck] = useCooldown(person.userId);

  if (!canSendPasswordLink(callerRole)) return null;
  const email = person.email?.trim() ?? '';
  if (email === '') return <p className="m-0 text-sm text-fg-muted">{copy.noEmail}</p>;

  const name = personName(person);
  const reset = hasPassword === true;
  const waiting = left > 0;

  const confirm = async () => {
    if (sending.current) return;
    if (cooldownLeft(person.userId) > 0) {
      setAsking(false);
      recheck();
      return;
    }
    sending.current = true;
    setBusy(true);
    setNote(null);
    const result = await send(email);
    sending.current = false;
    setBusy(false);
    setAsking(false);
    // También tras un rechazo por exceso, para no insistir antes de que el servidor lo permita
    if (result.ok || result.reason === 'rate_limited') {
      markPasswordLinkSent(person.userId);
      recheck();
    }
    setNote(
      result.ok
        ? { kind: 'ok', text: copy.sent(email) }
        : { kind: 'error', text: copy.errors[result.reason] },
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {asking ? (
        <ConfirmPanel
          tone="primary"
          title={copy.confirmTitle(email)}
          body={copy.confirmBody}
          confirmLabel={copy.confirm}
          busy={busy}
          onConfirm={() => void confirm()}
          onCancel={() => {
            setAsking(false);
          }}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button
            variant={quiet ? 'link' : 'secondary'}
            size="sm"
            // La columna de la ficha es angosta, así que el texto puede ocupar dos renglones
            className={
              quiet
                ? 'px-0 pointer-coarse:min-h-touch'
                : 'h-auto w-full py-1.5 text-center whitespace-normal'
            }
            disabled={waiting}
            aria-label={reset ? copy.resetFor(name) : copy.createFor(name)}
            onClick={() => {
              setNote(null);
              setAsking(true);
            }}
          >
            {reset ? copy.reset : copy.create}
          </Button>
          <span className="text-sm text-fg-muted">
            {waiting ? copy.wait(secondsLeft(left)) : copy.hint}
          </span>
        </div>
      )}
      {busy ? (
        <p role="status" className="m-0 text-sm text-fg-muted">
          {copy.sending}
        </p>
      ) : null}
      <ActionNote note={note} />
    </div>
  );
}
