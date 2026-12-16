// La tabla de personas. El rol se cambia en su lista y la comisión en su casilla, cada cosa con su confirmación debajo del
// renglón. El nombre abre la ficha. Qué rol se puede dar lo dice el motor de roles y lo vuelve a revisar el servidor
import { useState } from 'react';
import { Link } from 'react-router';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import type { PeopleApi, PeopleFailure } from '@/data/admin/people/peopleApi';
import type { AppRole } from '@/engines/roles';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { peopleLaneText } from '@/i18n/lanes/people';
import { cn } from '@/ui/cn';
import { TextField } from '@/ui/components/field';
import { ConfirmPanel } from '../CourseAdminShared';
import { tableStyle } from '../tableStyles';
import { failureText } from './failureText';
import { personName, shortDay } from './personText';
import { isValidRevokeReason, REVOKE_REASON_MAX } from './revokeReason';
import { ROLE_ORDER, roleChoices, roleRoute, type OfferedRole } from './roleChoices';

const text = peopleLaneText;
const copy = text.table;
const cols = copy.columns;

type Change =
  | { kind: 'role'; userId: string; to: OfferedRole }
  | { kind: 'promoter'; userId: string; on: boolean };

export interface PeopleTableProps {
  api: PeopleApi;
  rows: readonly DirectoryRow[];
  callerRole: AppRole;
  callerId: string | null;
  openId: string | null;
  /** Está llegando otra página */
  busy: boolean;
  onOpen: (person: DirectoryRow) => void;
  onChanged: (person: DirectoryRow, note: string) => void;
}

export function PeopleTable({
  api,
  rows,
  callerRole,
  callerId,
  openId,
  busy,
  onOpen,
  onChanged,
}: PeopleTableProps) {
  const [change, setChange] = useState<Change | null>(null);
  return (
    <table
      aria-busy={busy}
      className={cn(tableStyle.table, 'block sm:table', busy && 'opacity-60')}
    >
      <caption className="sr-only">{copy.caption}</caption>
      <thead className={cn(tableStyle.head, 'sr-only sm:not-sr-only sm:table-header-group')}>
        <tr>
          <th scope="col" className={tableStyle.th}>
            {cols.name}
          </th>
          {[cols.email, cols.university, cols.role, cols.promoter].map((label) => (
            <th key={label} scope="col" className={cn(tableStyle.th, 'text-center')}>
              {label}
            </th>
          ))}
          <th scope="col" className={cn(tableStyle.th, 'text-center whitespace-normal')}>
            {cols.courses}
          </th>
          <th
            scope="col"
            className={cn(tableStyle.th, 'text-center leading-tight whitespace-normal')}
          >
            {cols.since}
          </th>
        </tr>
      </thead>
      <tbody className={cn(tableStyle.body, 'block sm:table-row-group')}>
        {rows.map((person) => (
          <PersonRow
            key={person.userId}
            api={api}
            person={person}
            callerRole={callerRole}
            isSelf={person.userId === callerId}
            isOpen={person.userId === openId}
            change={change?.userId === person.userId ? change : null}
            onChange={setChange}
            onOpen={onOpen}
            onChanged={onChanged}
          />
        ))}
      </tbody>
    </table>
  );
}

function PersonRow({
  api,
  person,
  callerRole,
  isSelf,
  isOpen,
  change,
  onChange,
  onOpen,
  onChanged,
}: {
  api: PeopleApi;
  person: DirectoryRow;
  callerRole: AppRole;
  isSelf: boolean;
  isOpen: boolean;
  change: Change | null;
  onChange: (change: Change | null) => void;
  onOpen: (person: DirectoryRow) => void;
  onChanged: (person: DirectoryRow, note: string) => void;
}) {
  const name = personName(person);
  const team = person.role === 'admin' || person.role === 'owner';
  const courses = team ? copy.allCourses : String(person.courses);
  const promoterOn = change?.kind === 'promoter' ? change.on : person.promoter;
  const td = 'block sm:table-cell sm:px-2 sm:py-1 sm:text-center sm:align-middle';
  return (
    <>
      <tr
        className={cn(
          'flex flex-wrap items-center gap-x-4 gap-y-1 px-1 py-3 sm:table-row',
          isOpen && 'bg-primary-soft',
        )}
      >
        <th scope="row" className="min-w-0 basis-full text-left font-normal sm:px-2 sm:py-1">
          <button
            type="button"
            data-person={person.userId}
            aria-label={copy.open(name)}
            aria-expanded={isOpen}
            onClick={() => {
              onOpen(person);
            }}
            className="min-h-touch w-full text-left text-base font-semibold break-words hover:text-primary-ink hover:underline sm:min-h-6 sm:w-auto sm:text-sm sm:font-normal"
          >
            {name}
          </button>
        </th>
        <td className={cn(td, 'basis-full break-all text-fg-muted sm:text-fg')}>
          {person.email ?? copy.noEmail}
        </td>
        <td className={cn(td, 'hidden', !person.university && 'text-fg-muted')}>
          {person.university ?? copy.noData}
        </td>
        <td className={td}>
          <RoleSelect
            person={person}
            name={name}
            callerRole={callerRole}
            isSelf={isSelf}
            value={change?.kind === 'role' ? change.to : person.role}
            onPick={(to) => {
              onChange(to === person.role ? null : { kind: 'role', userId: person.userId, to });
            }}
          />
          {/* Un administrador no cambia de rol para dar cursos. Se le nombra en la lista Instructor del curso */}
          {team ? (
            <Link
              to={panelsNav.paths.adminCourses}
              aria-label={text.role.teachFor(name)}
              className="flex min-h-touch items-center text-sm font-semibold text-primary-ink underline underline-offset-2 sm:min-h-6 sm:justify-center"
            >
              {text.role.teach}
            </Link>
          ) : null}
        </td>
        <td className={td}>
          <label className="inline-flex min-h-touch items-center gap-2 sm:min-h-6">
            <input
              type="checkbox"
              checked={promoterOn}
              disabled={isSelf && !person.promoter}
              title={isSelf && !person.promoter ? text.promoter.self : undefined}
              aria-label={copy.promoterOf(name)}
              onChange={() => {
                onChange(
                  change?.kind === 'promoter'
                    ? null
                    : { kind: 'promoter', userId: person.userId, on: !person.promoter },
                );
              }}
              className="size-5 accent-[var(--color-indicator)] disabled:opacity-50 sm:size-3.5"
            />
            <span aria-hidden className="sm:hidden">
              {cols.promoter}
            </span>
          </label>
        </td>
        <td className={cn(td, 'tabular-nums')}>
          <span className="hidden sm:inline">{courses}</span>
          <span className="text-fg-muted sm:hidden">{copy.coursesShort(courses)}</span>
        </td>
        <td className={cn(td, 'hidden tabular-nums')}>{shortDay(person.createdAt)}</td>
      </tr>
      {change ? (
        <tr className="block sm:table-row">
          <td colSpan={7} className="block py-3 sm:table-cell sm:px-2">
            <ConfirmChange
              // Otro cambio en el mismo renglón empieza de nuevo
              key={change.kind === 'role' ? change.to : String(change.on)}
              api={api}
              person={person}
              change={change}
              onDone={(updated, note) => {
                onChange(null);
                onChanged(updated, note);
              }}
              onCancel={() => {
                onChange(null);
              }}
            />
          </td>
        </tr>
      ) : null}
    </>
  );
}

const isOffered = (role: string): role is OfferedRole =>
  (ROLE_ORDER as readonly string[]).includes(role);

/** Los roles que se le pueden dar. Si no se le puede dar ninguno, solo dice el que tiene */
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
    return <span title={why}>{text.roleName(person.role)}</span>;
  }
  return (
    <select
      value={value}
      aria-label={copy.roleOf(name)}
      onChange={(event) => {
        if (isOffered(event.target.value)) onPick(event.target.value);
      }}
      className="min-h-touch rounded-sm border border-line bg-transparent px-2 hover:border-line-strong focus-visible:outline-2 focus-visible:outline-focus sm:min-h-6 sm:border-transparent sm:px-1"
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
