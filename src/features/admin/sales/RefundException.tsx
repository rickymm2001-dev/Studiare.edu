// Devolver una compra sin que el alumno la pida o fuera de la regla. Se busca por su correo, se escribe el motivo y se abre
// como excepción. Aquí no se mueve dinero. La solicitud queda en Por resolver, donde se aprueba y se devuelve
import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { FoundOrder } from '@/data/admin/courseRefundsAdmin';
import { longDate } from '@/features/billing/planState';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextAreaField, TextField } from '@/ui/components/field';
import { SideDrawer } from '@/ui/components/side-drawer';
import { text as adminText } from '../courseAdminState';
import { Notice } from './RefundParts';
import { failureText, money, openError, type CourseRefundsApi } from './refundsApi';

const text = commerceLaneText.refunds.admin;
const desk = adminText.salesDesk;

const statusName = (status: string): string =>
  (adminText.orders.statuses as Record<string, string>)[status] ?? status;

function ExceptionSearch({
  api,
  onDone,
}: {
  api: CourseRefundsApi;
  onDone: (message: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [orders, setOrders] = useState<FoundOrder[] | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'search' | 'open' | null>(null);
  const search = async () => {
    setError(null);
    setBusy('search');
    const result = await api.find(email.trim());
    setBusy(null);
    if (result.ok) setOrders(result.value);
    else setError(failureText(result.reason));
  };
  const open = async (orderId: string) => {
    setError(null);
    setBusy('open');
    const problem = openError(await api.openException(orderId, note.trim()));
    setBusy(null);
    setError(problem);
    if (problem === null) onDone(text.exceptionDone);
  };
  const canSearch = email.trim().length >= 3 && busy === null;
  return (
    <div className="flex flex-col gap-5">
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSearch) void search();
        }}
      >
        <TextField
          label={text.exceptionEmail}
          type="email"
          autoComplete="off"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            // Lo encontrado era de otro correo
            setOrders(null);
          }}
        />
        <Button type="submit" variant="secondary" className="self-start" disabled={!canSearch}>
          {busy === 'search' ? text.searching : text.exceptionSearch}
        </Button>
      </form>
      {orders !== null && orders.length === 0 ? (
        <p role="status" className="m-0 text-sm text-fg-muted">
          {text.exceptionNoResults}
        </p>
      ) : null}
      {orders !== null && orders.length > 0 ? (
        <>
          <TextAreaField
            label={text.exceptionNote}
            value={note}
            rows={2}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
          <ul className="m-0 flex list-none flex-col divide-y divide-line border-y border-line p-0">
            {orders.map((order) => (
              <li
                key={order.orderId}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <span className="flex min-w-0 flex-col text-sm">
                  <span className="font-semibold text-fg">
                    {order.title ?? commerceLaneText.refunds.untitled}
                  </span>
                  <span className="text-fg-muted tabular-nums">
                    {money(order.chargedMxn)}, {longDate(order.paidAt)}
                  </span>
                </span>
                {order.hasRequest ? (
                  <Badge>{text.exceptionHasRequest}</Badge>
                ) : order.orderStatus !== 'paid' ? (
                  <Badge>{statusName(order.orderStatus)}</Badge>
                ) : (
                  <Button
                    size="sm"
                    className="pointer-coarse:min-h-touch"
                    disabled={note.trim().length < 3 || busy !== null}
                    onClick={() => void open(order.orderId)}
                  >
                    {busy === 'open' ? text.opening : text.exceptionOpen}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <Notice message={error} error />
    </div>
  );
}

export function ExceptionDrawer({
  open,
  api,
  onClose,
  onCloseAutoFocus,
  onDone,
}: {
  open: boolean;
  api: CourseRefundsApi;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
  onDone: (message: string) => void;
}) {
  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      icon={RotateCcw}
      title={text.exceptionTitle}
      hint={text.exceptionSummary}
      closeLabel={desk.close}
    >
      <ExceptionSearch
        api={api}
        onDone={(message) => {
          onClose();
          onDone(message);
        }}
      />
    </SideDrawer>
  );
}

/** La misma excepción desde el detalle de una compra, donde ya se sabe cuál es */
export function RefundThisOrder({
  orderId,
  openException,
  onDone,
  onSeeToSolve,
}: {
  orderId: string;
  openException: CourseRefundsApi['openException'];
  onDone: () => void;
  onSeeToSolve: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const open = async () => {
    setError(null);
    setBusy(true);
    const problem = openError(await openException(orderId, note.trim()));
    setBusy(false);
    setError(problem);
    if (problem !== null) return;
    setOpened(true);
    onDone();
  };
  if (opened)
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="status" className="m-0 rounded-lg bg-success-soft p-3 text-sm text-success">
          {text.exceptionDone}
        </p>
        <Button size="sm" className="pointer-coarse:min-h-touch" onClick={onSeeToSolve}>
          {desk.refundOrder.seeToSolve}
        </Button>
      </div>
    );
  if (!asking)
    return (
      <Button
        variant="secondary"
        size="sm"
        className="self-start pointer-coarse:min-h-touch"
        onClick={() => {
          setAsking(true);
        }}
      >
        {desk.refundOrder.button}
      </Button>
    );
  return (
    <div className="flex flex-col gap-3">
      <TextAreaField
        label={text.exceptionNote}
        hint={desk.refundOrder.hint}
        value={note}
        rows={2}
        autoFocus
        onChange={(event) => {
          setNote(event.target.value);
        }}
      />
      <Notice message={error} error />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          className="pointer-coarse:min-h-touch"
          disabled={busy || note.trim().length < 3}
          onClick={() => void open()}
        >
          {busy ? text.opening : text.exceptionOpen}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="pointer-coarse:min-h-touch"
          disabled={busy}
          onClick={() => {
            setAsking(false);
            setError(null);
          }}
        >
          {adminText.cancel}
        </Button>
      </div>
    </div>
  );
}
