// El rol y la comisión de una persona, en su ficha. El rol se cambia en su lista y la comisión en su casilla, cada cosa con
// su confirmación debajo. Qué rol se puede dar lo dice el motor de roles y lo vuelve a revisar el servidor
import { useState } from 'react';
import { Link } from 'react-router';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import type { PeopleApi, PeopleFailure } from '@/data/admin/people/peopleApi';
import type { AppRole } from '@/engines/roles';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { peopleLaneText } from '@/i18n/lanes/people';
import { TextField } from '@/ui/components/field';
import { ConfirmPanel } from '../CourseAdminShared';
import { failureText } from './failureText';
import { personName } from './personText';
import { isValidRevokeReason, REVOKE_REASON_MAX } from './revokeReason';
import { ROLE_ORDER, roleChoices, roleRoute, type OfferedRole } from './roleChoices';

const text = peopleLaneText;
const copy = text.table;

type Change = { kind: 'role'; to: OfferedRole } | { kind: 'promoter'; on: boolean };

export function RoleControls({
  api,
  person,
  callerRole,
  isSelf,
  onChanged,
}: {
  api: PeopleApi;
  person: DirectoryRow;
  callerRole: AppRole;
  isSelf: boolean;
  /** Trae a la persona como quedó y el aviso de lo que pasó */
  onChanged: (person: DirectoryRow, note: string) => void;
}) {
  const [change, setChange] = useState<Change | null>(null);
  const name = personName(person);
  const team = person.role === 'admin' || person.role === 'owner';
  const promoterOn = change?.kind === 'promoter' ? change.on : person.promoter;

  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span aria-hidden className="text-sm font-semibold text-fg-muted">
          {copy.columns.role}
        </span>
        <RoleSelect
          person={person}
          name={name}
          callerRole={callerRole}
          isSelf={isSelf}
          value={change?.kind === 'role' ? change.to : person.role}
          onPick={(to) => {
            setChange(to === person.role ? null : { kind: 'role', to });
          }}
        />
      </div>
      {/* Un administrador no cambia de rol para dar cursos. Se le nombra en la lista Instructor del curso */}
      {team ? (
        <Link
          to={panelsNav.paths.adminCourses}
          aria-label={text.role.teachFor(name)}
          className="inline-flex min-h-touch items-center self-end text-sm font-semibold text-primary-ink underline underline-offset-2 sm:min-h-8"
        >
          {text.role.teach}
        </Link>
      ) : null}
      <label className="flex min-h-touch items-center justify-between gap-2 sm:min-h-8">
        <span className="text-sm font-semibold text-fg-muted">{copy.promoter}</span>
        <input
          type="checkbox"
          checked={promoterOn}
          disabled={isSelf && !person.promoter}
          aria-label={copy.promoterOf(name)}
          onChange={() => {
            setChange(
              change?.kind === 'promoter' ? null : { kind: 'promoter', on: !person.promoter },
            );
          }}
          className="size-5 accent-[var(--color-indicator)] disabled:opacity-50"
        />
      </label>
      {isSelf && !person.promoter ? (
        <p className="text-sm text-fg-muted">{text.promoter.self}</p>
      ) : null}
      {change ? (
        <ConfirmChange
          // Otro cambio empieza de nuevo
          key={change.kind === 'role' ? change.to : String(change.on)}
          api={api}
          person={person}
          change={change}
          onDone={(updated, note) => {
            setChange(null);
            onChanged(updated, note);
          }}
          onCancel={() => {
            setChange(null);
          }}
        />
      ) : null}
    </div>
  );
}

const isOffered = (role: string): role is OfferedRole =>
  (ROLE_ORDER as readonly string[]).includes(role);

/** Los roles que se le pueden dar. Si no se le puede dar ninguno, solo dice el que tiene y por qué */
function RoleSelect({
  person,
  name,
  callerRole,
  isSelf,
  value,
  onPick,
}: {
  person: DirectoryRow;
  name: string;
  callerRole: AppRole;
  isSelf: boolean;
  value: string;
  onPick: (role: OfferedRole) => void;
}) {
  const { choices, note } = roleChoices({
    caller: callerRole,
    target: person.role as AppRole,
    isSelf,
    subjectCount: 0,
  });
  const free = choices.some((choice) => choice.allowed && choice.value !== person.role);
  if (!free) {
    const why = note ?? choices.find((choice) => choice.reason !== null)?.reason ?? undefined;
    // La razón va escrita, para que se lea también con teclado y al tocar
    return (
      <>
        <span className="text-base font-semibold text-fg">{text.roleName(person.role)}</span>
        {why ? <p className="basis-full text-sm text-fg-muted">{why}</p> : null}
      </>
    );
  }
  return (
    <select
      value={value}
      aria-label={copy.roleOf(name)}
      onChange={(event) => {
        if (isOffered(event.target.value)) onPick(event.target.value);
      }}
      className="min-h-touch rounded-sm border border-line-strong bg-surface px-2 text-base focus-visible:outline-2 focus-visible:outline-focus sm:min-h-9"
    >
      {choices.map((choice) => (
        <option key={choice.value} value={choice.value} disabled={!choice.allowed}>
          {text.roleName(choice.value)}
        </option>
      ))}
    </select>
  );
}

/** La pregunta antes de cambiar el rol o la comisión, con la frase que dice qué pasa */
function ConfirmChange({
  api,
  person,
  change,
  onDone,
  onCancel,
}: {
  api: PeopleApi;
  person: DirectoryRow;
  change: Change;
  onDone: (person: DirectoryRow, note: string) => void;
  onCancel: () => void;
}) {
  const name = personName(person);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const failed = (why: PeopleFailure) => {
    setBusy(false);
    setError(failureText(why));
  };

  if (change.kind === 'role') {
    const apply = async () => {
      setBusy(true);
      setError(null);
      const result =
        roleRoute(person.role as AppRole, change.to) === 'instructor'
          ? await api.setInstructor(person.userId, change.to === 'instructor')
          : await api.setRole(person.userId, change.to);
      if (!result.ok) {
        failed(result.reason);
        return;
      }
      onDone({ ...person, role: change.to }, text.role.changed(name, text.roleName(change.to)));
    };
    return (
      <ConfirmPanel
        tone="primary"
        title={text.role.confirmTitle}
        body={text.role.confirmBody(
          name,
          text.roleName(person.role),
          text.roleName(change.to),
          text.role.effects[change.to],
        )}
        confirmLabel={text.role.confirm}
        busy={busy}
        error={error}
        onConfirm={() => void apply()}
        onCancel={onCancel}
      />
    );
  }

  if (change.on) {
    const add = async () => {
      setBusy(true);
      setError(null);
      // Sin cifras, la base pone la comisión normal
      const result = await api.savePromoter(person.userId, {
        directPct: null,
        secondPct: null,
        note: null,
      });
      if (!result.ok) {
        failed(result.reason);
        return;
      }
      onDone({ ...person, promoter: true }, text.promoter.added(name));
    };
    return (
      <ConfirmPanel
        tone="primary"
        title={text.promoter.addTitle}
        body={text.promoter.addBody(name)}
        confirmLabel={text.promoter.addConfirm}
        busy={busy}
        error={error}
        onConfirm={() => void add()}
        onCancel={onCancel}
      />
    );
  }

  const revoke = async () => {
    if (!isValidRevokeReason(reason)) {
      setError(text.promoter.reasonNeeded);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await api.revokePromoter(person.userId, reason.trim());
    if (!result.ok) {
      failed(result.reason);
      return;
    }
    onDone(
      { ...person, promoter: false },
      result.value ? text.promoter.revoked(name) : text.promoter.alreadyRevoked(name),
    );
  };
  return (
    <ConfirmPanel
      title={text.promoter.revokeTitle}
      body={text.promoter.revokeBody(name)}
      confirmLabel={text.promoter.revokeConfirm}
      busy={busy}
      error={error}
      onConfirm={() => void revoke()}
      onCancel={onCancel}
    >
      <TextField
        label={text.promoter.reasonLabel}
        hint={text.promoter.revokeReasonHint}
        maxLength={REVOKE_REASON_MAX}
        autoComplete="off"
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
    </ConfirmPanel>
  );
}
