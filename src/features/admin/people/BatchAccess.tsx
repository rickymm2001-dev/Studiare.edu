// Dar acceso a varios, en Personas. Se pegan los correos, se elige qué se abre y hasta cuándo con los mismos controles
// del acceso manual de una ficha, y la base da el acceso cuenta por cuenta con la misma función del acceso manual
// (migración 20270122000005_opening_tools.sql). No crea cuentas, no cobra y no manda correos. Antes de dar nada pide
// confirmar con el número de cuentas, y al final dice qué pasó con cada correo. Mientras el servidor no tenga la
// función, dice que llega con la próxima actualización
import { useState, type SyntheticEvent } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import {
  BATCH_MAX_EMAILS,
  BATCH_NOTE_MAX,
  BATCH_NOTE_MIN,
  parseEmails,
  type BatchInput,
  type BatchRow,
  type OpeningResult,
  type OpeningToolsApi,
} from '@/data/admin/openingTools';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { TextAreaField, TextField } from '@/ui/components/field';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { askSecondFactor } from '../../physician/secondFactor';
import { ActionNote, ConfirmPanel } from '../CourseAdminShared';
import { CourseTargetPicker, type CourseTarget } from '../CourseTargetPicker';
import { endOfDayIso, isAllowedEnd, showDay, usualEnd } from '../courseAdminDates';

const text = openingToolsText;
const copy = text.batch;

type Note = { kind: 'ok' | 'error'; text: string } | null;

const STATUS_BADGE = { given: 'success', already: 'neutral', missing: 'warning' } as const;

/** Lo que se dice cuando el lote no se pudo dar */
function failureNote(result: Extract<OpeningResult<unknown>, { ok: false }>): string {
  if (result.reason === 'unavailable') return text.unavailable;
  if (result.reason === 'forbidden') return text.forbidden;
  if (result.reason === 'invalid') {
    return (result.hint ? copy.invalid[result.hint] : undefined) ?? copy.invalidOther;
  }
  return text.failed;
}

export function BatchAccess({
  api,
  courses,
  available,
  onGiven,
}: {
  api: OpeningToolsApi;
  courses: CourseAdminApi;
  /** false cuando ya se sabe que el servidor todavía no tiene las herramientas */
  available: boolean;
  /** Se dio al menos un acceso, así que lo que la página muestra de las cuentas pudo cambiar */
  onGiven?: () => void;
}) {
  return (
    <Disclosure
      lazy
      title={copy.title}
      summary={available ? copy.summary : text.unavailableSummary}
      bodyClassName="flex flex-col gap-3"
    >
      {available ? (
        <BatchForm api={api} courses={courses} onGiven={onGiven} />
      ) : (
        <p className="m-0 text-sm">{text.unavailable}</p>
      )}
    </Disclosure>
  );
}

function BatchForm({
  api,
  courses,
  onGiven,
}: {
  api: OpeningToolsApi;
  courses: CourseAdminApi;
  onGiven?: (() => void) | undefined;
}) {
  const [pasted, setPasted] = useState('');
  const [target, setTarget] = useState<CourseTarget | null>(null);
  const [date, setDate] = useState(usualEnd);
  const [noteText, setNoteText] = useState('');
  const [errors, setErrors] = useState<{
    emails?: string;
    target?: string;
    date?: string;
    note?: string;
  }>({});
  const [pending, setPending] = useState<BatchInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [results, setResults] = useState<BatchRow[] | null>(null);
  // Al terminar un lote el formulario vuelve a empezar, también el selector de qué se abre
  const [round, setRound] = useState(0);

  const emails = parseEmails(pasted);

  const review = (event: SyntheticEvent) => {
    event.preventDefault();
    setNote(null);
    const next: typeof errors = {};
    if (emails.valid.length === 0) next.emails = copy.emailsNeeded;
    else if (emails.valid.length > BATCH_MAX_EMAILS) {
      next.emails = copy.tooMany(emails.valid.length);
    }
    if (!target) next.target = copy.targetNeeded;
    const endsAt = endOfDayIso(date);
    if (!endsAt || !isAllowedEnd(endsAt)) next.date = copy.endsNeeded;
    const trimmed = noteText.trim();
    if (trimmed.length < BATCH_NOTE_MIN || trimmed.length > BATCH_NOTE_MAX) {
      next.note = copy.noteNeeded;
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !target || !endsAt) return;
    setPending({
      emails: emails.valid,
      scope: target.kind,
      targetId: target.id,
      endsAt,
      note: trimmed,
    });
  };

  const give = async (input: BatchInput) => {
    setBusy(true);
    const result = await api.giveBatch(input);
    setBusy(false);
    setPending(null);
    if (!result.ok) {
      if (result.reason === 'forbidden') askSecondFactor();
      setNote({ kind: 'error', text: failureNote(result) });
      return;
    }
    const count = (status: BatchRow['status']) =>
      result.value.filter((row) => row.status === status).length;
    setResults(result.value);
    setNote({ kind: 'ok', text: copy.done(count('given'), count('already'), count('missing')) });
    setPasted('');
    setNoteText('');
    setTarget(null);
    setDate(usualEnd());
    setRound((value) => value + 1);
    if (count('given') > 0) onGiven?.();
  };

  const counts = [
    copy.count(emails.valid.length),
    ...(emails.repeated > 0 ? [copy.countRepeated(emails.repeated)] : []),
    ...(emails.invalid.length > 0 ? [copy.countInvalid(emails.invalid.length)] : []),
  ].join('. ');

  return (
    <>
      <p className="m-0 text-sm text-fg-muted">{copy.intro}</p>
      <form noValidate onSubmit={review}>
        {/* Mientras se confirma, lo escrito no se mueve, para que se dé justo lo que se revisó */}
        <fieldset
          disabled={pending !== null}
          className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
        >
          <TextAreaField
            label={copy.emailsLabel}
            hint={copy.emailsHint}
            error={errors.emails ?? null}
            rows={5}
            autoComplete="off"
            spellCheck={false}
            value={pasted}
            onChange={(event) => {
              setPasted(event.target.value);
            }}
          />
          {pasted.trim() === '' ? null : (
            <div className="flex flex-col gap-1 text-sm">
              <p role="status" className="m-0 font-semibold">
                {counts}.
              </p>
              {emails.invalid.length > 0 ? (
                <p className="m-0 break-all text-fg-muted">
                  {copy.invalidList(emails.invalid.slice(0, 10).join(', '))}
                </p>
              ) : null}
            </div>
          )}
          <CourseTargetPicker
            key={round}
            api={courses}
            onChange={setTarget}
            error={errors.target ?? null}
          />
          <div className="grid items-start gap-x-5 gap-y-4 lg:grid-cols-[12.75rem_minmax(0,1fr)]">
            <TextField
              label={copy.endsLabel}
              hint={date === usualEnd() ? copy.endsUsual : copy.endsHint}
              type="date"
              value={date}
              error={errors.date ?? null}
              onChange={(event) => {
                setDate(event.target.value);
              }}
            />
            <TextField
              label={copy.noteLabel}
              hint={copy.noteHint}
              maxLength={BATCH_NOTE_MAX}
              autoComplete="off"
              value={noteText}
              error={errors.note ?? null}
              onChange={(event) => {
                setNoteText(event.target.value);
              }}
            />
          </div>
          <div>
            <Button type="submit">{copy.review}</Button>
          </div>
        </fieldset>
      </form>
      {pending ? (
        <ConfirmPanel
          tone="primary"
          title={copy.confirmTitle(pending.emails.length)}
          body={copy.confirmBody(copy.whole[pending.scope], showDay(pending.endsAt))}
          confirmLabel={busy ? copy.giving : copy.confirm(pending.emails.length)}
          busy={busy}
          onConfirm={() => void give(pending)}
          onCancel={() => {
            setPending(null);
          }}
        />
      ) : null}
      <ActionNote note={note} />
      {results ? <BatchResults rows={results} /> : null}
    </>
  );
}

function BatchResults({ rows }: { rows: BatchRow[] }) {
  const columns: ResultColumn<BatchRow>[] = [
    {
      id: 'correo',
      header: copy.colEmail,
      title: true,
      cell: (row) => <span className="break-all">{row.email}</span>,
    },
    {
      id: 'resultado',
      header: copy.colStatus,
      cell: (row) => <Badge variant={STATUS_BADGE[row.status]}>{copy.status[row.status]}</Badge>,
    },
  ];
  return (
    <section aria-label={copy.resultsTitle} className="flex flex-col gap-2">
      <h4 className="m-0 text-base font-bold">{copy.resultsTitle}</h4>
      <ResultTable
        caption={copy.resultsCaption}
        rows={rows}
        rowKey={(row) => row.email}
        columns={columns}
      />
    </section>
  );
}
