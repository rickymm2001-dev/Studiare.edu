// Las solicitudes de devolución que esperan algo, cada una con lo que sigue. Aprobar o rechazar, devolver el dinero o
// registrar una transferencia. Aprobar no quita ningún acceso. Lo quita la confirmación del reembolso, o registrar la
// transferencia, por una sola vía
import { useRef, useState } from 'react';
import type { RefundQueueRow } from '@/data/admin/courseRefundsAdmin';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { TextAreaField, TextField } from '@/ui/components/field';
import { text as adminText } from '../courseAdminState';
import { RefundFacts, RefundFactsLine } from './RefundFacts';
import { Notice, RefundHeader, RefundReason } from './RefundParts';
import { actionError, failureText, money, titleOf, type CourseRefundsApi } from './refundsApi';
import { watchedTooMuchToday, type RefundRule } from './useRefundRule';

const text = commerceLaneText.refunds.admin;
const rejectText = adminText.confirms.rejectRefund;
const approveText = adminText.confirms.approveRefund;
const desk = adminText.salesDesk;

export interface RequestProps {
  row: RefundQueueRow;
  api: CourseRefundsApi;
  /** Otra cosa se acaba de resolver y falta leer la lista. Mientras, nada se oprime */
  locked: boolean;
  onDone: (message: string) => void;
}

export function PendingRequest({
  row,
  api,
  locked,
  onDone,
  rule,
}: RequestProps & { rule: RefundRule }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const noteField = useRef<HTMLTextAreaElement>(null);
  // Las dos respuestas pasan por una confirmación. Ninguna se deshace con otro toque, y comparten el campo de la nota
  const [confirming, setConfirming] = useState<'approve' | 'reject' | null>(null);
  const needsNote = row.isException || row.manualReview || watchedTooMuchToday(row, rule);
  // Lo que cubrieron los créditos se resuelve entero al aprobar. Con dinero, el acceso sigue hasta que se devuelve
  const withCredits = row.chargedMxn === 0;
  const title = titleOf(row);
  const student = text.student(row.studentAlias);
  const ask = (decision: 'approve' | 'reject') => {
    setError(null);
    if ((decision === 'reject' || needsNote) && note.trim().length < 3) {
      setNoteError(needsNote ? text.noteRequired : desk.rejectNeedsNote);
      noteField.current?.focus();
      return;
    }
    setNoteError(null);
    setConfirming(decision);
  };
  const decide = async (decision: 'approve' | 'reject') => {
    setBusy(true);
    const result = await api.resolve(row.requestId, decision, note.trim());
    setBusy(false);
    setConfirming(null);
    const problem = actionError(result);
    setError(problem);
    if (problem !== null) return;
    onDone(
      decision === 'reject'
        ? text.rejectDone
        : withCredits
          ? text.approveCreditsDone
          : text.approveDone,
    );
  };
  const off = busy || locked || confirming !== null;
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <RefundHeader row={row} rule={rule} large />
      <RefundFacts row={row} rule={rule} />
      <RefundReason row={row} />
      {/* La nota y las dos respuestas en un renglón. La nota crece al escribir */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-start">
        <TextAreaField
          ref={noteField}
          compact
          labelHidden
          className="min-w-0 flex-1"
          label={text.noteLabel}
          placeholder={needsNote ? desk.noteAlways : desk.noteToReject}
          value={note}
          rows={1}
          error={noteError ?? undefined}
          disabled={confirming !== null}
          onChange={(event) => {
            setNote(event.target.value);
            setNoteError(null);
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={off}
            aria-label={text.approveFor(title, student)}
            onClick={() => {
              ask('approve');
            }}
          >
            {text.approve}
          </Button>
          <Button
            variant="ghost"
            className="border border-line-strong"
            disabled={off}
            aria-label={text.rejectFor(title, student)}
            onClick={() => {
              ask('reject');
            }}
          >
            {text.reject}
          </Button>
        </div>
      </div>
      <Notice message={error} error />
      <ConfirmDialog
        open={confirming === 'approve'}
        danger={withCredits}
        title={approveText.title}
        body={
          withCredits
            ? approveText.creditsBody(student, title)
            : approveText.body(student, title, money(row.chargedMxn))
        }
        confirmLabel={approveText.confirm}
        cancelLabel={adminText.cancel}
        busy={busy}
        onConfirm={() => void decide('approve')}
        onCancel={() => {
          setConfirming(null);
        }}
      />
      <ConfirmDialog
        open={confirming === 'reject'}
        danger
        title={rejectText.title}
        body={rejectText.body(student, title, note.trim())}
        confirmLabel={rejectText.confirm}
        cancelLabel={adminText.cancel}
        busy={busy}
        onConfirm={() => void decide('reject')}
        onCancel={() => {
          setConfirming(null);
        }}
      />
    </li>
  );
}

export function ApprovedRequest({ row, api, locked, onDone }: RequestProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [divertNote, setDivertNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  // Solo si Stripe ya falló al menos una vez y no hay un reembolso vivo guardado
  const canDivert = row.status === 'approved' && row.attempts >= 1 && row.stripeRefundId === null;
  const divert = async () => {
    setError(null);
    setBusy(true);
    const result = await api.divert(row.requestId, divertNote.trim());
    setBusy(false);
    const problem = actionError(result);
    setError(problem);
    if (problem === null) onDone(text.divertDone);
  };
  const send = async () => {
    setBusy(true);
    const result = await api.send({ requestId: row.requestId });
    setBusy(false);
    setConfirming(false);
    if (result.ok) onDone(text.sendDone[result.status]);
    else setError(failureText(result.reason));
  };
  const off = busy || locked;
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <RefundHeader row={row} />
      <RefundFactsLine row={row} />
      <RefundReason row={row} />
      <Button
        variant="tint"
        className="self-start"
        disabled={off}
        onClick={() => {
          setError(null);
          setConfirming(true);
        }}
      >
        {text.sendRefund}
      </Button>
      {canDivert ? (
        <div className="flex flex-col gap-2">
          <TextAreaField
            label={text.divertNoteLabel}
            value={divertNote}
            rows={2}
            onChange={(event) => {
              setDivertNote(event.target.value);
            }}
            hint={text.divertHint}
          />
          <Button
            variant="secondary"
            className="self-start"
            disabled={off || divertNote.trim().length < 3}
            onClick={() => void divert()}
          >
            {text.divert}
          </Button>
        </div>
      ) : null}
      <Notice message={error} error />
      <ConfirmDialog
        open={confirming}
        danger
        title={text.confirmRefundTitle}
        body={text.confirmRefundBody(money(row.chargedMxn), text.student(row.studentAlias))}
        confirmLabel={text.confirmRefundYes}
        cancelLabel={adminText.cancel}
        busy={busy}
        onConfirm={() => void send()}
        onCancel={() => {
          setConfirming(false);
        }}
      />
    </li>
  );
}

export function TransferRequest({ row, api, locked, onDone }: RequestProps) {
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const register = async () => {
    setError(null);
    setBusy(true);
    const result = await api.completeTransfer(row.requestId, reference.trim());
    setBusy(false);
    const problem = actionError(result);
    setError(problem);
    if (problem === null) onDone(text.transferDone);
  };
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <RefundHeader row={row} />
      <RefundFactsLine row={row} />
      <RefundReason row={row} />
      <TextField
        label={text.referenceLabel}
        value={reference}
        onChange={(event) => {
          setReference(event.target.value);
        }}
      />
      <Button
        variant="tint"
        className="self-start"
        disabled={busy || locked || reference.trim().length < 3}
        onClick={() => void register()}
      >
        {text.registerTransfer}
      </Button>
      <Notice message={error} error />
    </li>
  );
}
