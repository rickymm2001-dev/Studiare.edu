// La tarjeta de una persona en Personas. Su rol (Alumno, Instructor o Administrador), los cursos que puede ver, su alta de
// promotor con las tasas, su dispositivo y su bitácora, cada cosa en su renglón que se abre, con lo que vale hoy a la vista. Cada cambio pide confirmación con una frase que dice el efecto, y al terminar se refresca la
// tarjeta y la bitácora y el aviso sale aquí mismo. Lo que el motor de roles no permite se ve apagado, con la razón
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import { needsMfaRole } from '@/data/cloud/mfa';
import { isFeatureEnabled } from '@/config/featureFlags';
import type {
  PeopleApi,
  PeopleFailure,
  Person,
  PersonStanding,
} from '@/data/admin/people/peopleApi';
import type { AppRole } from '@/engines/roles';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { AccountActions } from '../AccountActions';
import { releaseDeviceOf, resetMfaOf } from '../accountCalls';
import { ActionNote, ConfirmPanel } from '../CourseAdminShared';
import { StudentAccess } from '../StudentAccess';
import { failureText } from './failureText';
import type { Naming } from './naming';
import { PersonLog } from './PersonLog';
import { RetryNotice } from './RetryNotice';
import { checkRates } from './promoterRates';
import { isValidRevokeReason, REVOKE_REASON_MAX } from './revokeReason';
import { roleChoices, roleRoute, ROLE_ORDER, type OfferedRole } from './roleChoices';

const text = peopleLaneText;
const roleText = text.role;
const promoterText = text.promoter;

type Note = { kind: 'ok' | 'error'; text: string } | null;
type Confirm = 'role' | 'promoter-add' | 'promoter-rates' | 'promoter-revoke' | null;
type Standing =
  | { status: 'loading' }
  | { status: 'failed'; reason: PeopleFailure }
  | { status: 'ready'; value: PersonStanding };

const day = (iso: string): string =>
  new Date(iso).toLocaleDateString('es-MX', { dateStyle: 'long', timeZone: 'America/Merida' });

const isOffered = (role: string): role is OfferedRole =>
  (ROLE_ORDER as readonly string[]).includes(role);

export function PersonCard({
  api,
  courses,
  person,
  callerRole,
  callerId,
  naming = null,
  onRoleChanged,
  onClose,
}: {
  api: PeopleApi;
  courses: CourseAdminApi;
  person: Person;
  callerRole: AppRole;
  callerId: string | null;
  /** Se viene a nombrarlo instructor o promotor, así que esa parte ya sale abierta */
  naming?: Naming | null;
  onRoleChanged: (person: Person) => void;
  onClose: () => void;
}) {
  const isSelf = person.id === callerId;
  const [role, setRole] = useState<AppRole>(person.role);
  const [draft, setDraft] = useState<OfferedRole | null>(
    naming === 'instructor' && person.role === 'student'
      ? 'instructor'
      : isOffered(person.role)
        ? person.role
        : null,
  );
  const [standing, setStanding] = useState<Standing>({ status: 'loading' });
  const [standingTick, setStandingTick] = useState(0);
  const [logKey, setLogKey] = useState(0);
  const [note, setNote] = useState<Note>(null);
  const [deviceNote, setDeviceNote] = useState('');
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [ratesOpen, setRatesOpen] = useState<'add' | 'rates' | null>(null);
  const [direct, setDirect] = useState('');
  const [second, setSecond] = useState('');

  const heading = useRef<HTMLHeadingElement>(null);
  const roleSave = useRef<HTMLButtonElement>(null);
  const promoterSwitch = useRef<HTMLButtonElement>(null);
  const editRates = useRef<HTMLButtonElement>(null);
  const apiRef = useRef(api);
  useEffect(() => {
    apiRef.current = api;
  });

  // El foco pasa a la tarjeta al abrirla
  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    let stopped = false;
    void apiRef.current.standing(person.id).then((result) => {
      if (stopped) return;
      setStanding(
        result.ok
          ? { status: 'ready', value: result.value }
          : { status: 'failed', reason: result.reason },
      );
    });
    return () => {
      stopped = true;
    };
  }, [person.id, standingTick]);

  // Al cerrar una confirmación el foco regresa al botón que la abrió, o a la tarjeta si ese botón ya no está
  const focusLater = (where: 'role' | 'promoter' | 'rates' | 'heading') => {
    requestAnimationFrame(() => {
      const target = {
        role: roleSave.current,
        promoter: promoterSwitch.current,
        rates: editRates.current,
        heading: heading.current,
      }[where];
      (target ?? heading.current)?.focus();
    });
  };

  const subjectCount = standing.status === 'ready' ? (standing.value.subjectCount ?? 0) : 0;
  const choices = roleChoices({ caller: callerRole, target: role, isSelf, subjectCount });
  const promoter = standing.status === 'ready' ? standing.value.promoter : null;
  const promoterActive = promoter !== null && promoter.revokedAt === null;
  const rates = checkRates(
    direct,
    second,
    ratesOpen === 'rates' && promoter
      ? { kind: 'edit', directPct: promoter.directPct, secondPct: promoter.secondPct }
      : { kind: 'add' },
  );
  const ratesValid = rates.directError === null && rates.secondError === null;
  const roleChanged = draft !== null && draft !== role;

  const recount = useRecount();
  const refresh = () => {
    recount();
    setStandingTick((value) => value + 1);
    setLogKey((value) => value + 1);
  };

  const closeConfirm = (where: 'role' | 'promoter' | 'rates' | 'heading') => {
    setConfirm(null);
    setConfirmError(null);
    setReason('');
    focusLater(where);
  };

  const fail = (reasonOfFailure: PeopleFailure, rateContext = false) => {
    setConfirmError(
      rateContext && reasonOfFailure === 'invalid'
        ? promoterText.badRates
        : failureText(reasonOfFailure),
    );
  };

  const applyRole = async () => {
    if (draft === null || !roleChanged) return;
    setBusy(true);
    setConfirmError(null);
    const result =
      roleRoute(role, draft) === 'instructor'
        ? await api.setInstructor(person.id, draft === 'instructor')
        : await api.setRole(person.id, draft);
    setBusy(false);
    if (!result.ok) {
      fail(result.reason);
      return;
    }
    setRole(draft);
    onRoleChanged({ ...person, role: draft });
    setNote({ kind: 'ok', text: roleText.changed(person.alias, text.roleName(draft)) });
    closeConfirm('heading');
    refresh();
  };

  const note500 = reason.trim() === '' ? null : reason.trim().slice(0, 500);

  const applyPromoter = async () => {
    setConfirmError(null);
    if (confirm === 'promoter-revoke' && !isValidRevokeReason(reason)) {
      setConfirmError(promoterText.reasonNeeded);
      return;
    }
    setBusy(true);
    if (confirm === 'promoter-revoke') {
      const result = await api.revokePromoter(person.id, reason.trim());
      setBusy(false);
      if (!result.ok) {
        fail(result.reason);
        return;
      }
      setNote({
        kind: 'ok',
        text: result.value
          ? promoterText.revoked(person.alias)
          : promoterText.alreadyRevoked(person.alias),
      });
      closeConfirm('promoter');
      refresh();
      return;
    }
    const adding = confirm === 'promoter-add';
    const result = await api.savePromoter(person.id, {
      directPct: rates.direct,
      secondPct: rates.second,
      note: note500,
    });
    setBusy(false);
    if (!result.ok) {
      fail(result.reason, true);
      return;
    }
    setNote({
      kind: 'ok',
      text: adding ? promoterText.added(person.alias) : promoterText.updated(person.alias),
    });
    setRatesOpen(null);
    setDirect('');
    setSecond('');
    closeConfirm(adding ? 'promoter' : 'rates');
    refresh();
  };

  const motive = (required: boolean): ReactNode => (
    <TextField
      label={promoterText.reasonLabel}
      hint={required ? promoterText.revokeReasonHint : promoterText.reasonHint}
      maxLength={required ? REVOKE_REASON_MAX : 500}
      autoComplete="off"
      value={reason}
      onChange={(event) => {
        setReason(event.target.value);
      }}
    />
  );

  const openSwitch = () => {
    setNote(null);
    if (promoterActive) {
      setConfirm('promoter-revoke');
      return;
    }
    setRatesOpen('add');
    setDirect('');
    setSecond('');
  };

  const openRates = () => {
    setNote(null);
    setRatesOpen('rates');
    setDirect(promoter ? String(promoter.directPct) : '');
    setSecond(promoter ? String(promoter.secondPct) : '');
  };

  return (
    <Card framed aria-labelledby="persona-titulo" className="flex flex-col gap-3" lift={false}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={person.alias} className="size-12 shrink-0" />
          <div className="min-w-0">
            <CardTitle
              id="persona-titulo"
              ref={heading}
              tabIndex={-1}
              className="text-xl break-words outline-none"
            >
              {person.alias}
            </CardTitle>
            <p className="text-sm break-all text-fg-muted">{person.email ?? text.search.noEmail}</p>
            <p className="text-sm text-fg-muted">
              {text.card.since(day(person.createdAt))}
              {isSelf ? `. ${text.card.you}` : ''}
            </p>
          </div>
        </div>
        <Button
          variant="secondary"
          aria-label={text.card.closeLabel(person.alias)}
          onClick={onClose}
        >
          {text.card.close}
        </Button>
      </div>

      <ActionNote note={note} />

      {standing.status === 'loading' ? <LoadingState label={text.loading} /> : null}
      {standing.status === 'failed' ? (
        <RetryNotice
          title={text.card.failedTitle}
          description={failureText(standing.reason)}
          onRetry={() => {
            setStanding({ status: 'loading' });
            setStandingTick((value) => value + 1);
          }}
        />
      ) : null}

      {standing.status === 'ready' ? (
        <>
          <Disclosure
            title={roleText.legend}
            summary={text.roleName(role)}
            defaultOpen={naming === 'instructor'}
          >
            <fieldset className="flex flex-col gap-3">
              <legend className="sr-only">{roleText.legend}</legend>
              <p className="text-sm text-fg-muted">{roleText.hint}</p>
              {choices.note ? <p className="text-sm">{choices.note}</p> : null}
              {choices.choices.map((choice) => {
                const descId = `rol-${choice.value}-ayuda`;
                const hasSubjects = choice.value === 'instructor' && subjectCount > 0;
                return (
                  <label
                    key={choice.value}
                    className="flex min-h-touch cursor-pointer items-start gap-3 rounded-md border-[1.5px] border-line p-3 has-[:checked]:border-primary has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70"
                  >
                    <input
                      type="radio"
                      name="rol-de-la-persona"
                      value={choice.value}
                      className="mt-1 size-5 shrink-0 accent-[var(--color-indicator)]"
                      checked={draft === choice.value}
                      disabled={!choice.allowed || busy || confirm === 'role'}
                      aria-describedby={descId}
                      onChange={() => {
                        setDraft(choice.value);
                        setNote(null);
                      }}
                    />
                    <span className="flex flex-col">
                      <span className="font-semibold">{text.roleName(choice.value)}</span>
                      <span id={descId} className="text-sm text-fg-muted">
                        {roleText.descriptions[choice.value]}
                        {hasSubjects ? ` ${roleText.subjects(subjectCount)}` : ''}
                        {choice.reason ? ` ${choice.reason}` : ''}
                      </span>
                    </span>
                  </label>
                );
              })}
              {isFeatureEnabled('requireMfa') && roleChanged && needsMfaRole(draft) ? (
                <p className="rounded-lg bg-muted p-3 text-sm">{roleText.twoStep}</p>
              ) : null}
              {roleChanged && confirm !== 'role' ? (
                <div>
                  <Button
                    ref={roleSave}
                    aria-label={roleText.saveLabel(person.alias)}
                    onClick={() => {
                      setConfirm('role');
                      setNote(null);
                    }}
                  >
                    {roleText.save}
                  </Button>
                </div>
              ) : null}
              {confirm === 'role' && draft !== null ? (
                <ConfirmPanel
                  tone="primary"
                  title={roleText.confirmTitle}
                  body={roleText.confirmBody(
                    person.alias,
                    text.roleName(role),
                    text.roleName(draft),
                    roleText.effects[draft],
                  )}
                  confirmLabel={roleText.confirm}
                  busy={busy}
                  error={confirmError}
                  onConfirm={() => void applyRole()}
                  onCancel={() => {
                    closeConfirm('role');
                  }}
                />
              ) : null}
            </fieldset>
          </Disclosure>

          <Disclosure lazy title={text.card.access} summary={text.card.accessHint}>
            <StudentAccess
              api={courses}
              student={{ userId: person.id, alias: person.alias }}
              onChanged={() => {
                setLogKey((value) => value + 1);
              }}
            />
          </Disclosure>

          <Disclosure
            title={promoterText.legend}
            summary={promoterActive ? promoterText.on : promoterText.off}
            defaultOpen={naming === 'promoter'}
          >
            <fieldset className="flex flex-col gap-3">
              <legend className="sr-only">{promoterText.legend}</legend>
              <p className="text-sm text-fg-muted">{promoterText.explain}</p>
              <button
                ref={promoterSwitch}
                type="button"
                role="switch"
                aria-checked={promoterActive}
                disabled={busy || (!promoterActive && isSelf) || confirm !== null}
                onClick={openSwitch}
                className="flex min-h-touch items-center justify-between gap-3 rounded-md border-[1.5px] border-line-strong bg-surface px-4 text-left font-semibold disabled:opacity-60"
              >
                <span>{promoterText.switchLabel}</span>
                <span className={promoterActive ? 'text-success' : 'text-fg-muted'}>
                  {promoterActive ? promoterText.on : promoterText.off}
                </span>
              </button>
              {!promoterActive && isSelf ? (
                <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
                  {promoterText.self}
                </p>
              ) : null}
              {promoterActive ? (
                <div className="flex flex-col gap-1 text-sm">
                  <p className="font-semibold">
                    {promoterText.rates(promoter.directPct, promoter.secondPct)}
                  </p>
                  <p className="text-fg-muted">{promoterText.since(day(promoter.since))}</p>
                  <p className="text-fg-muted">{promoterText.students(promoter.students)}</p>
                </div>
              ) : null}
              {!promoterActive && promoter ? (
                <p className="text-sm text-fg-muted">{promoterText.wasPromoter}</p>
              ) : null}
              {promoterActive && ratesOpen === null && confirm === null ? (
                <div>
                  <Button ref={editRates} variant="secondary" onClick={openRates}>
                    {promoterText.editRates}
                  </Button>
                </div>
              ) : null}

              {ratesOpen !== null && confirm === null ? (
                <div className="flex flex-col gap-3">
                  <TextField
                    label={promoterText.directLabel}
                    hint={promoterText.ratesHint}
                    inputMode="decimal"
                    autoComplete="off"
                    error={rates.directError}
                    value={direct}
                    onChange={(event) => {
                      setDirect(event.target.value);
                    }}
                  />
                  <TextField
                    label={promoterText.secondLabel}
                    inputMode="decimal"
                    autoComplete="off"
                    error={rates.secondError}
                    value={second}
                    onChange={(event) => {
                      setSecond(event.target.value);
                    }}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={!ratesValid}
                      aria-label={
                        ratesOpen === 'add'
                          ? promoterText.addLabel(person.alias)
                          : promoterText.saveRates
                      }
                      onClick={() => {
                        setConfirm(ratesOpen === 'add' ? 'promoter-add' : 'promoter-rates');
                      }}
                    >
                      {ratesOpen === 'add' ? promoterText.add : promoterText.saveRates}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setRatesOpen(null);
                        focusLater(ratesOpen === 'add' ? 'promoter' : 'rates');
                      }}
                    >
                      {promoterText.cancel}
                    </Button>
                  </div>
                </div>
              ) : null}

              {confirm === 'promoter-add' ? (
                <ConfirmPanel
                  tone="primary"
                  title={promoterText.addTitle}
                  body={promoterText.addBody(person.alias, rates.direct, rates.second)}
                  confirmLabel={promoterText.addConfirm}
                  busy={busy}
                  error={confirmError}
                  onConfirm={() => void applyPromoter()}
                  onCancel={() => {
                    closeConfirm('heading');
                  }}
                >
                  {motive(false)}
                </ConfirmPanel>
              ) : null}
              {confirm === 'promoter-rates' ? (
                <ConfirmPanel
                  tone="primary"
                  title={promoterText.ratesTitle}
                  body={promoterText.ratesBody(person.alias, rates.direct, rates.second)}
                  confirmLabel={promoterText.ratesConfirm}
                  busy={busy}
                  error={confirmError}
                  onConfirm={() => void applyPromoter()}
                  onCancel={() => {
                    closeConfirm('heading');
                  }}
                >
                  {motive(false)}
                </ConfirmPanel>
              ) : null}
              {confirm === 'promoter-revoke' ? (
                <ConfirmPanel
                  title={promoterText.revokeTitle}
                  body={promoterText.revokeBody}
                  confirmLabel={promoterText.revokeConfirm}
                  busy={busy}
                  error={confirmError}
                  onConfirm={() => void applyPromoter()}
                  onCancel={() => {
                    closeConfirm('promoter');
                  }}
                >
                  {motive(true)}
                </ConfirmPanel>
              ) : null}
            </fieldset>
          </Disclosure>

          {isSelf ? null : (
            <Disclosure title={text.card.device} summary={text.card.deviceHint}>
              <AccountActions
                user={{ ...person, role }}
                isSelf={isSelf}
                callerRole={callerRole}
                onReleaseDevice={async (user) => {
                  setDeviceNote(await releaseDeviceOf(user));
                  setLogKey((value) => value + 1);
                }}
                onResetMfa={async (user) => {
                  setDeviceNote(await resetMfaOf(user));
                }}
              />
              <p role="status" className="text-sm">
                {deviceNote}
              </p>
            </Disclosure>
          )}
        </>
      ) : null}

      <Disclosure title={text.log.title}>
        <PersonLog api={api} userId={person.id} refreshKey={logKey} />
      </Disclosure>
    </Card>
  );
}
