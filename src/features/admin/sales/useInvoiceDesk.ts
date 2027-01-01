// Las solicitudes de factura sin pantalla. Filtro, páginas de 50 y las dos decisiones, marcarla emitida o rechazarla con una
// nota que el alumno ve. La usan Ventas, Facturas y la tarjeta de la edición del ENARM
import { useEffect, useState } from 'react';
import {
  listInvoiceRequests,
  setInvoiceStatus,
  type AdminInvoiceRequest,
  type InvoiceStatus,
} from '@/data/cloud/adminBilling';
import { loadCloud } from '@/data/cloud/client';
import { longDate } from '@/features/billing/planState';
import { t } from '@/i18n/es-MX';
import { invoicesText } from '@/i18n/invoices';
import { useAdminQuery } from '../useAdminQuery';

const text = invoicesText.admin.invoices;
export type InvoiceFilter = InvoiceStatus | 'all';
export const INVOICE_FILTERS: readonly InvoiceFilter[] = ['pending', 'issued', 'rejected', 'all'];

export const aliasOf = (request: AdminInvoiceRequest): string => request.alias ?? text.noAlias;

export function paymentText(request: AdminInvoiceRequest): string {
  if (request.amountMxn === null) return text.noPayment;
  return text.paymentOf(
    t.billing.price(request.amountMxn),
    longDate(request.paidAt ?? request.createdAt),
  );
}

export function statusText(request: AdminInvoiceRequest): string {
  const name = text.statuses[request.status];
  if (request.status === 'issued' && request.issuedAt)
    return `${name}, ${longDate(request.issuedAt)}`;
  if (request.status === 'rejected' && request.adminNote) return `${name}. ${request.adminNote}`;
  return name;
}

export function useInvoiceDesk(onChanged?: () => void) {
  const [filter, setFilter] = useState<InvoiceFilter>('pending');
  const [page, setPage] = useState(0);
  const { state, reload } = useAdminQuery(
    (cloud) => listInvoiceRequests(cloud, { status: filter === 'all' ? null : filter, page }),
    `${filter}-${String(page)}`,
  );
  const [rejecting, setRejecting] = useState<AdminInvoiceRequest | null>(null);
  const [confirming, setConfirming] = useState<AdminInvoiceRequest | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);

  const close = () => {
    setRejecting(null);
    setConfirming(null);
  };
  const clear = () => {
    setNote('');
    setNoteError(null);
  };
  const say = (next: string, isError = false) => {
    setMessage(next);
    setFailed(isError);
  };

  const change = async (request: AdminInvoiceRequest, status: InvoiceStatus) => {
    const clean = note.trim();
    if (status === 'rejected' && clean === '') {
      setNoteError(text.noteNeeded);
      return;
    }
    setBusy(true);
    const cloud = await loadCloud();
    const result = cloud
      ? await setInvoiceStatus(cloud, {
          id: request.id,
          status,
          note: status === 'rejected' ? clean : null,
        })
      : ({ ok: false, reason: 'network' } as const);
    setBusy(false);
    if (!result.ok) {
      setConfirming(null);
      say(result.reason === 'duplicate' ? text.duplicate : text.changeFailed, true);
      return;
    }
    close();
    setNote('');
    say(
      status === 'issued'
        ? text.markedIssued(aliasOf(request))
        : text.markedRejected(aliasOf(request)),
    );
    reload();
    onChanged?.();
  };

  // Al resolver la última de una página que no es la primera, esa página queda vacía. Se regresa a la primera
  if (state.status === 'ready' && state.value.requests.length === 0 && page > 0) setPage(0);

  return {
    filter,
    page,
    state,
    reload,
    rejecting,
    confirming,
    note,
    noteError,
    busy,
    message,
    /** El mensaje es de una falla */
    failed,
    change,
    askIssue: (request: AdminInvoiceRequest) => {
      setConfirming(request);
      setRejecting(null);
      say('');
    },
    askReject: (request: AdminInvoiceRequest) => {
      setRejecting(request);
      setConfirming(null);
      clear();
      say('');
    },
    writeNote: (value: string) => {
      setNote(value);
      setNoteError(null);
    },
    cancel: () => {
      close();
      clear();
    },
    choose: (value: InvoiceFilter) => {
      if (value === filter) return;
      setFilter(value);
      setPage(0);
      close();
      say('');
      reload();
    },
    openPage: (next: number) => {
      setPage(next);
      close();
      say('');
    },
  };
}

/** Cuántas esperan su factura, para la pestaña. null mientras no se sabe o si no se pudo */
export function usePendingInvoices(tick: number): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let stopped = false;
    void loadCloud()
      .then((cloud) => (cloud ? listInvoiceRequests(cloud, { status: 'pending', page: 0 }) : null))
      .then((result) => {
        if (!stopped && result?.ok) setCount(result.value.total);
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [tick]);
  return count;
}
