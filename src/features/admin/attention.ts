// Lo que espera a alguien en Administración. Clases por aprobar, perfiles por revisar, devoluciones, cobros que no cuadran,
// facturas y avisos, contados al entrar y otra vez cuando algo se resuelve. Una lectura que falla no se lleva a las demás, y el encabezado dice que falta revisar
import { useCallback, useEffect, useState } from 'react';
import { approvalApi } from '@/data/admin/approval/api';
import { courseAdminApi } from '@/data/admin/courses/api';
import { directoryApi } from '@/data/admin/people/api';
import { loadFailedEmails } from '@/data/admin/failedEmails';
import { loadMoneyIncidents, loadRefundQueue } from '@/data/admin/courseRefundsAdmin';
import { listInvoiceRequests } from '@/data/cloud/adminBilling';
import { loadCloud } from '@/data/cloud/client';

export interface Attention {
  /** Clases de instructores que esperan aprobación */
  approvals: number;
  /** Instructores con su semblanza o su foto en revisión */
  profiles: number;
  refunds: number;
  charges: number;
  invoices: number;
  /** Correos que gastaron todos sus intentos y ya no salen solos */
  emails: number;
  alerts: number;
  /** Qué dice el aviso, cuando solo hay uno */
  alertKind?: string;
  /** Alguna lectura falló, así que un cero puede no serlo */
  incomplete?: true;
}

export const NO_ATTENTION: Attention = {
  approvals: 0,
  profiles: 0,
  refunds: 0,
  charges: 0,
  invoices: 0,
  emails: 0,
  alerts: 0,
};

const OPEN_REFUND = new Set(['requested', 'approved', 'refunding']);

/** Cuenta lo pendiente. Cada lectura va por su lado, para que una caída no se lleve a las demás */
export async function loadAttention(): Promise<Attention> {
  const cloud = await loadCloud();
  if (!cloud) return NO_ATTENTION;
  const count = <T>(reading: Promise<T | null>): Promise<T | null> => reading.catch(() => null);
  const [approvals, profiles, refunds, charges, invoices, emails, alerts] = await Promise.all([
    count(approvalApi.pendingCount().then((list) => (list.ok ? list.value.lessons : null))),
    count(directoryApi.counts().then((list) => (list.ok ? list.value.profilesToReview : null))),
    count(
      loadRefundQueue(cloud).then((queue) =>
        queue.ok ? queue.value.filter((row) => OPEN_REFUND.has(row.status)).length : null,
      ),
    ),
    count(loadMoneyIncidents(cloud).then((list) => (list.ok ? list.value.length : null))),
    count(
      listInvoiceRequests(cloud, { status: 'pending' }).then((list) =>
        // El total, porque la lista llega por páginas
        list.ok ? list.value.total : null,
      ),
    ),
    count(
      loadFailedEmails(cloud).then((list) => {
        if (list.ok) return list.rows.filter((row) => row.exhausted).length;
        // Sin la función en el servidor no falta revisar nada, todavía no hay esa lista
        return list.reason === 'unavailable' ? 0 : null;
      }),
    ),
    count(
      courseAdminApi
        .listAlerts({ includeResolved: false, page: 0 })
        .then((list) => (list.ok ? list.value : null)),
    ),
  ]);
  const readings = [approvals, profiles, refunds, charges, invoices, emails, alerts];
  return {
    approvals: approvals ?? 0,
    profiles: profiles ?? 0,
    refunds: refunds ?? 0,
    charges: charges ?? 0,
    invoices: invoices ?? 0,
    emails: emails ?? 0,
    alerts: alerts?.total ?? 0,
    ...(alerts?.total === 1 && alerts.rows[0] ? { alertKind: alerts.rows[0].kind } : {}),
    ...(readings.includes(null) ? { incomplete: true } : {}),
  };
}

export function useAttention(load: () => Promise<Attention>) {
  const [attention, setAttention] = useState<Attention | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let stopped = false;
    void load()
      .catch((): Attention => ({ ...NO_ATTENTION, incomplete: true }))
      .then((value) => {
        if (!stopped) setAttention(value);
      });
    return () => {
      stopped = true;
    };
  }, [load, tick]);
  const recount = useCallback(() => {
    setTick((value) => value + 1);
  }, []);
  return { attention, recount };
}
