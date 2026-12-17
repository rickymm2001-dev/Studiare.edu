// Eliminar la cuenta de una persona desde su ficha (lo pidió Ricardo el 17 de diciembre de 2026). Va al final, en una
// zona de peligro. Antes de preguntar se le pide al servidor si se puede y cuántas compras pagadas tiene. Para
// confirmar hay que escribir el correo de la cuenta, porque no se deshace. Los candados los aplica el servidor. Aquí
// solo se adelanta el motivo cuando ya se sabe, para no ofrecer un botón que va a fallar
import { useState } from 'react';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import type { DeleteCheck, PeopleApi, PeopleFailure } from '@/data/admin/people/peopleApi';
import type { AppRole } from '@/engines/roles';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { ConfirmPanel } from '../CourseAdminShared';
import { failureText } from './failureText';
import { personName } from './personText';

const text = peopleLaneText;
const copy = text.remove;

type Step =
  | { at: 'idle' }
  | { at: 'checking' }
  | { at: 'refused'; reason: PeopleFailure }
  | { at: 'asking'; check: DeleteCheck };

/** Por qué no se ofrece el botón, cuando ya se sabe sin preguntarle al servidor */
function knownRefusal(input: {
  person: DirectoryRow;
  callerRole: AppRole;
  isSelf: boolean;
}): string | null {
  if (input.isSelf) return copy.selfNote;
  if (input.person.role === 'owner') return text.failures.delete_owner;
  if (input.person.role === 'admin' && input.callerRole !== 'owner') {
    return text.failures.delete_admin_needs_owner;
  }
  if (!input.person.email) return copy.noEmail;
  return null;
}

const sameEmail = (typed: string, email: string) =>
  typed.trim().toLowerCase() === email.trim().toLowerCase();

export function PersonDelete({
  api,
  person,
  callerRole,
  isSelf,
  onDeleted,
}: {
  api: PeopleApi;
  person: DirectoryRow;
  callerRole: AppRole;
  isSelf: boolean;
  onDeleted: (note: string) => void;
}) {
  const name = personName(person);
  const [step, setStep] = useState<Step>({ at: 'idle' });
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refusal = knownRefusal({ person, callerRole, isSelf });

  const close = () => {
    setStep({ at: 'idle' });
    setTyped('');
    setError(null);
  };

  const start = async () => {
    setStep({ at: 'checking' });
    setError(null);
    const result = await api.deleteCheck(person.userId);
    if (!result.ok) setStep({ at: 'refused', reason: result.reason });
    else if (result.value.blocker !== null)
      setStep({ at: 'refused', reason: result.value.blocker });
    else setStep({ at: 'asking', check: result.value });
  };

  const remove = async () => {
    if (!sameEmail(typed, person.email ?? '')) {
      setError(copy.mismatch);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await api.deleteUser(person.userId);
    setBusy(false);
    if (!result.ok) {
      setError(failureText(result.reason));
      return;
    }
    onDeleted(copy.done(name));
  };

  return (
    <section
      aria-labelledby="persona-peligro"
      className="flex flex-col gap-3 rounded-lg border border-danger p-4"
    >
      <div>
        <h4 id="persona-peligro" className="text-xl font-semibold text-danger">
          {copy.zone}
        </h4>
        <p className="text-sm text-fg-muted">{copy.zoneHint}</p>
      </div>
      {refusal !== null ? (
        <p className="text-sm text-fg-muted">{refusal}</p>
      ) : (
        <>
          {step.at === 'asking' ? (
            <ConfirmPanel
              title={copy.title(name)}
              body={[
                copy.body,
                step.check.paidOrders > 0 ? copy.paid(step.check.paidOrders) : '',
                copy.kept,
              ]
                .filter((part) => part !== '')
                .join(' ')}
              confirmLabel={copy.confirm}
              busy={busy}
              error={error}
              onConfirm={() => void remove()}
              onCancel={close}
            >
              <TextField
                label={copy.typeLabel}
                hint={person.email ?? undefined}
                type="text"
                inputMode="email"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value);
                  setError(null);
                }}
              />
            </ConfirmPanel>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="danger"
                disabled={step.at === 'checking'}
                aria-label={copy.buttonFor(name)}
                onClick={() => void start()}
              >
                {copy.button}
              </Button>
              {step.at === 'checking' ? (
                <span role="status" className="text-sm text-fg-muted">
                  {copy.checking}
                </span>
              ) : null}
            </div>
          )}
          {step.at === 'refused' ? (
            <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
              {failureText(step.reason)}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
