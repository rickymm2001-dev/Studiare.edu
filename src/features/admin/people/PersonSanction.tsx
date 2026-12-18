// Suspender la cuenta de un alumno que grabó o repartió contenido, y levantarle la suspensión (Términos, sección Si
// grabas o compartes el contenido). Va arriba de la zona de peligro. Una cuenta suspendida no ve el contenido de los
// cursos ni puede comprar, pero entra, ve sus recibos y puede eliminar su cuenta. Sus accesos no se tocan, así que
// levantar la suspensión regresa todo. Suspender pide un motivo, que queda en el historial de la persona. Los candados
// los aplica el servidor. Aquí solo se adelanta el motivo cuando ya se sabe, para no ofrecer un botón que va a fallar
import { useState } from 'react';
import { SANCTION_REASON_MAX, SANCTION_REASON_MIN } from '@/data/admin/people/accountSanction';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import type { PeopleApi, SanctionState } from '@/data/admin/people/peopleApi';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { ActionNote, ConfirmPanel } from '../CourseAdminShared';
import { useActionNote } from '../courseAdminState';
import { statusTone } from '../tableStyles';
import { failureText } from './failureText';
import { canBeSanctioned, longDay, personName } from './personText';
import { RetryNotice } from './RetryNotice';
import type { PeopleLoad } from './usePeopleLoad';

const copy = peopleLaneText.sanction;

export function PersonSanction({
  api,
  person,
  isSelf,
  load,
  onRetry,
  onChanged,
}: {
  api: PeopleApi;
  person: DirectoryRow;
  isSelf: boolean;
  /** El estado de la cuenta, que lee la ficha porque también decide el botón Quitar por sanción de sus accesos */
  load: PeopleLoad<SanctionState>;
  onRetry: () => void;
  /** Se suspendió o se levantó. La ficha lee otra vez el estado, los accesos y el historial */
  onChanged: () => void;
}) {
  const name = personName(person);
  const [asking, setAsking] = useState<'suspend' | 'lift' | null>(null);
  const [words, setWords] = useState('');
  const [wordsError, setWordsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { note, setNote } = useActionNote();

  const open = (what: 'suspend' | 'lift') => {
    setAsking(what);
    setWords('');
    setWordsError(null);
    setError(null);
    setNote(null);
  };
  const close = () => {
    setAsking(null);
    setWords('');
    setWordsError(null);
    setError(null);
  };

  const suspend = async () => {
    const reason = words.trim();
    if (reason.length < SANCTION_REASON_MIN || reason.length > SANCTION_REASON_MAX) {
      setWordsError(copy.reasonNeeded);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await api.suspend(person.userId, reason);
    setBusy(false);
    if (!result.ok) {
      setError(failureText(result.reason));
      return;
    }
    close();
    setNote({ kind: 'ok', text: copy.done(name) });
    onChanged();
  };

  const lift = async () => {
    const clean = words.trim();
    setBusy(true);
    setError(null);
    const result = await api.unsuspend(person.userId, clean === '' ? null : clean);
    setBusy(false);
    if (!result.ok) {
      setError(failureText(result.reason));
      return;
    }
    close();
    setNote({ kind: 'ok', text: result.value ? copy.lifted(name) : copy.liftedAlready });
    onChanged();
  };

  const known = canBeSanctioned(person, isSelf) ? null : isSelf ? copy.selfNote : copy.staffNote;
  const state = load.status === 'ready' ? load.value : null;
  const suspension = state?.suspension ?? null;
  // Con una suspensión vigente el servidor contesta que ya está suspendida, y eso no es un freno que explicar
  const blocker = suspension === null ? (state?.blocker ?? null) : null;

  return (
    <section
      aria-labelledby="persona-sancion"
      className="flex flex-col gap-3 rounded-lg border border-line p-4"
    >
      <div>
        <h4 id="persona-sancion" className="text-xl font-semibold text-fg">
          {copy.title}
        </h4>
        <p className="text-sm text-fg-muted">{copy.hint}</p>
      </div>
      <ActionNote note={note} />
      {known !== null ? <p className="text-sm text-fg-muted">{known}</p> : null}
      {known === null && load.status === 'loading' ? (
        <p role="status" className="text-sm text-fg-muted">
          {copy.loading}
        </p>
      ) : null}
      {known === null && load.status === 'failed' ? (
        load.reason === 'sanction_unavailable' ? (
          <p className="text-sm text-fg-muted">{failureText(load.reason)}</p>
        ) : (
          <RetryNotice title={failureText(load.reason)} onRetry={onRetry} />
        )
      ) : null}
      {known === null && state !== null ? (
        <>
          {suspension !== null ? (
            <div className="flex flex-col gap-1">
              <p>
                <span className={statusTone.bad}>{copy.badge}</span>
                <span className="text-sm text-fg-muted">
                  {`. ${copy.since(longDay(suspension.suspendedAt))}`}
                </span>
              </p>
              <dl className="m-0 text-sm">
                <dt className="font-semibold text-fg">{copy.reasonTitle}</dt>
                <dd className="m-0 break-words text-fg-muted">{suspension.reason}</dd>
              </dl>
              {suspension.origin === 'sanctioned_signup' ? (
                <p className="text-sm text-fg-muted">{copy.bySignup}</p>
              ) : null}
            </div>
          ) : null}
          <p className="max-w-prose text-sm text-fg-muted">{copy.what}</p>
          {suspension === null && state.times > 0 ? (
            <p className="text-sm font-semibold text-fg">{copy.times(state.times)}</p>
          ) : null}
          {blocker !== null ? (
            <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
              {failureText(blocker)}
            </p>
          ) : null}
          {asking === 'suspend' ? (
            <ConfirmPanel
              title={copy.confirmTitle(name)}
              body={copy.confirmBody}
              confirmLabel={copy.confirm}
              busy={busy}
              error={error}
              onConfirm={() => void suspend()}
              onCancel={close}
            >
              <TextField
                label={copy.reasonLabel}
                hint={copy.reasonHint}
                value={words}
                maxLength={SANCTION_REASON_MAX}
                autoComplete="off"
                error={wordsError}
                onChange={(event) => {
                  setWords(event.target.value);
                  setWordsError(null);
                }}
              />
            </ConfirmPanel>
          ) : null}
          {asking === 'lift' ? (
            <ConfirmPanel
              tone="primary"
              title={copy.liftTitle(name)}
              body={copy.liftBody}
              confirmLabel={copy.liftConfirm}
              busy={busy}
              error={error}
              onConfirm={() => void lift()}
              onCancel={close}
            >
              <TextField
                label={copy.liftNoteLabel}
                hint={copy.liftNoteHint}
                value={words}
                maxLength={SANCTION_REASON_MAX}
                autoComplete="off"
                onChange={(event) => {
                  setWords(event.target.value);
                }}
              />
            </ConfirmPanel>
          ) : null}
          {asking === null && suspension !== null ? (
            <div>
              <Button
                variant="secondary"
                aria-label={copy.liftFor(name)}
                onClick={() => {
                  open('lift');
                }}
              >
                {copy.lift}
              </Button>
            </div>
          ) : null}
          {asking === null && suspension === null && blocker === null ? (
            <div>
              <Button
                variant="danger"
                aria-label={copy.buttonFor(name)}
                onClick={() => {
                  open('suspend');
                }}
              >
                {copy.button}
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
