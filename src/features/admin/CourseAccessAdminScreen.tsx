// Accesos a mano (D2). Busca un alumno por correo, muestra sus accesos con su origen y su estado, da un acceso
// a una clase, un bloque, una materia, las herramientas o todos los cursos con fecha de fin, y lo quita con
// motivo. Quitar es marcar, nunca borrar. Cada acción queda en la bitácora con quién y cuándo. Los datos del
// alumno solo los ve el admin
import { useState, type SyntheticEvent } from 'react';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminAccess, StudentHit } from '@/data/admin/courses/courseAdminApi';
import { ACCESS_SCOPES, type AccessScope } from '@/data/admin/courses/schemas';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { ResultTable } from '@/ui/components/result-table';
import { SelectField, TextAreaField, TextField } from '@/ui/components/field';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice, Panel } from './CourseAdminShared';
import {
  failureOf,
  failureText,
  text,
  useActionNote,
  useCourseAdminLoad,
  type Failure,
} from './courseAdminState';
import { endOfDayIso, isAllowedEnd, showDay } from './courseAdminDates';
import { CourseTargetPicker, type TargetKind } from './CourseTargetPicker';

const copy = text.access;

const STATE_VARIANT = {
  active: 'success',
  upcoming: 'info',
  expired: 'neutral',
  revoked: 'danger',
} as const;

const nameOf = (student: StudentHit) => student.alias ?? copy.noAlias;

function whatOf(grant: AdminAccess): string {
  if (grant.scope === 'tools') return copy.allTools;
  if (grant.scope === 'all_courses') return copy.allCourses;
  if (grant.scope === 'ai') return text.scopes.ai;
  return `${text.scopes[grant.scope]} ${grant.title ?? ''}`.trim();
}

export function CourseAccessAdminScreen({ api = courseAdminApi }: { api?: CourseAdminApi }) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<StudentHit[] | null>(null);
  const [searchFailure, setSearchFailure] = useState<Failure | null>(null);
  const [student, setStudent] = useState<StudentHit | null>(null);

  const search = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSearching(true);
    setSearchFailure(null);
    setStudent(null);
    const result = await api.findStudent(query.trim());
    setSearching(false);
    if (result.ok) setResults(result.value);
    else {
      setResults(null);
      setSearchFailure(failureOf(result));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Panel title={copy.title}>
        <form
          onSubmit={(event) => void search(event)}
          className="flex flex-col gap-3"
          role="search"
        >
          <TextField
            label={copy.searchLabel}
            hint={copy.searchHint}
            type="text"
            inputMode="email"
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
          <div>
            <Button type="submit" disabled={searching || query.trim().length < 3}>
              {searching ? copy.searching : copy.searchButton}
            </Button>
          </div>
        </form>
        {searchFailure ? <FailureNotice failure={searchFailure} /> : null}
        {results?.length === 0 ? <p className="text-sm text-fg-muted">{copy.noResults}</p> : null}
        <p role="status" className="sr-only">
          {student ? copy.selected(nameOf(student)) : ''}
        </p>
        {results && results.length > 0 ? (
          <ul aria-label={copy.resultsLabel} className="flex flex-col gap-2">
            {results.map((hit) => (
              <li
                key={hit.userId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line p-3"
              >
                <span className="flex flex-col">
                  <span className="font-semibold">{nameOf(hit)}</span>
                  <span className="text-sm text-fg-muted">{hit.email}</span>
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-pressed={student?.userId === hit.userId}
                  aria-label={`${copy.choose} ${nameOf(hit)}`}
                  onClick={() => {
                    setStudent(hit);
                  }}
                >
                  {copy.choose}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </Panel>
      {student ? <StudentAccess key={student.userId} api={api} student={student} /> : null}
    </div>
  );
}

function StudentAccess({ api, student }: { api: CourseAdminApi; student: StudentHit }) {
  const { state, reload } = useCourseAdminLoad(
    () => api.listUserAccess(student.userId),
    student.userId,
  );
  const [revoking, setRevoking] = useState<AdminAccess | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { note, setNote } = useActionNote();

  const revoke = async () => {
    if (!revoking) return;
    const clean = reason.trim();
    if (clean.length < 3 || clean.length > 300) {
      setReasonError(copy.revokeReasonNeeded);
      return;
    }
    setBusy(true);
    const result = await api.revokeAccess(revoking.id, clean);
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: result.value ? copy.revoked : copy.revokeAlready });
    setRevoking(null);
    setReason('');
    setReasonError(null);
    reload();
  };

  return (
    <>
      <Panel title={`${copy.grantsTitle}. ${nameOf(student)}`}>
        <p className="text-sm text-fg-muted">{student.email}</p>
        <ActionNote note={note} />
        {state.status === 'loading' ? <LoadingState /> : null}
        {state.status === 'failed' ? (
          <FailureNotice failure={state.failure} onRetry={reload} />
        ) : null}
        {state.status === 'ready' && state.value.length === 0 ? (
          <EmptyState title={copy.grantsEmpty} description="" />
        ) : null}
        {state.status === 'ready' && state.value.length > 0 ? (
          <ResultTable
            caption={copy.grantsTitle}
            rows={state.value}
            rowKey={(grant) => grant.id}
            columns={[
              { id: 'what', header: copy.colWhat, title: true, cell: whatOf },
              { id: 'source', header: copy.colSource, cell: (grant) => text.sources[grant.source] },
              {
                id: 'state',
                header: copy.colState,
                cell: (grant) => (
                  <>
                    <Badge variant={STATE_VARIANT[grant.state]}>
                      {text.accessStates[grant.state]}
                    </Badge>
                    {grant.revokedAt ? (
                      <p className="mt-1 text-xs text-fg-muted">
                        {copy.revokedOn(showDay(grant.revokedAt), null)}
                      </p>
                    ) : null}
                  </>
                ),
              },
              { id: 'ends', header: copy.colEnds, cell: (grant) => showDay(grant.endsAt) },
              {
                id: 'note',
                header: copy.colNote,
                className: 'text-fg-muted',
                cell: (grant) => grant.note ?? '',
              },
              {
                id: 'actions',
                header: copy.colActions,
                actions: true,
                cell: (grant) =>
                  grant.source === 'purchase' ? (
                    <p className="text-xs text-fg-muted">{copy.revokeByRefund}</p>
                  ) : grant.state === 'active' || grant.state === 'upcoming' ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={copy.revokeFor(whatOf(grant))}
                      onClick={() => {
                        setRevoking(grant);
                        setReason('');
                        setReasonError(null);
                      }}
                    >
                      {copy.revoke}
                    </Button>
                  ) : null,
              },
            ]}
          />
        ) : null}
        {revoking ? (
          <ConfirmPanel
            title={copy.revokeConfirmTitle}
            body={copy.revokeConfirmBody(whatOf(revoking), nameOf(student))}
            confirmLabel={copy.revokeConfirm}
            busy={busy}
            onConfirm={() => void revoke()}
            onCancel={() => {
              setRevoking(null);
            }}
          >
            <TextField
              label={copy.revokeReasonLabel}
              hint={copy.revokeReasonHint}
              value={reason}
              maxLength={300}
              error={reasonError}
              onChange={(event) => {
                setReason(event.target.value);
              }}
            />
          </ConfirmPanel>
        ) : null}
      </Panel>
      <GiveAccess api={api} student={student} onGiven={reload} setNote={setNote} />
    </>
  );
}

function GiveAccess({
  api,
  student,
  onGiven,
  setNote,
}: {
  api: CourseAdminApi;
  student: StudentHit;
  onGiven: () => void;
  setNote: (note: { kind: 'ok' | 'error'; text: string }) => void;
}) {
  const [scope, setScope] = useState<AccessScope>('subject');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [date, setDate] = useState('');
  const [note, setNoteText] = useState('');
  const [errors, setErrors] = useState<{ target?: string; date?: string }>({});
  const [busy, setBusy] = useState(false);
  const kind: TargetKind | null =
    scope === 'lesson' || scope === 'block' || scope === 'subject' ? scope : null;

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const nextErrors: { target?: string; date?: string } = {};
    if (kind && !targetId) nextErrors.target = copy.targetNeeded;
    const endsAt = endOfDayIso(date);
    if (!endsAt || !isAllowedEnd(endsAt)) nextErrors.date = copy.endsNeeded;
    setErrors(nextErrors);
    if (nextErrors.target || nextErrors.date || !endsAt) return;
    setBusy(true);
    const result = await api.giveAccess({
      userId: student.userId,
      scope,
      targetId: kind ? targetId : null,
      endsAt,
      note,
    });
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: copy.given });
    setNoteText('');
    setDate('');
    onGiven();
  };

  return (
    <Card aria-label={copy.giveTitle} className="flex flex-col gap-3" lift={false}>
      <CardTitle>{copy.giveTitle}</CardTitle>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
        <SelectField
          label={copy.scopeLabel}
          value={scope}
          options={ACCESS_SCOPES.map((value) => ({ value, label: text.scopes[value] }))}
          onChange={(event) => {
            setScope(event.target.value as AccessScope);
            setTargetId(null);
          }}
        />
        <CourseTargetPicker
          key={kind ?? 'none'}
          api={api}
          kind={kind}
          onChange={setTargetId}
          error={errors.target ?? null}
        />
        <TextField
          label={copy.endsLabel}
          hint={copy.endsHint}
          type="date"
          value={date}
          error={errors.date ?? null}
          onChange={(event) => {
            setDate(event.target.value);
          }}
        />
        <TextAreaField
          label={copy.noteLabel}
          hint={copy.noteHint}
          maxLength={500}
          value={note}
          onChange={(event) => {
            setNoteText(event.target.value);
          }}
        />
        <div>
          <Button type="submit" disabled={busy}>
            {busy ? copy.giving : copy.giveButton}
          </Button>
        </div>
      </form>
    </Card>
  );
}
