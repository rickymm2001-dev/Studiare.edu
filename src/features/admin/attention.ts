// Lo que espera a alguien en Administración. Clases por aprobar, perfiles por revisar, devoluciones, cobros que no cuadran,
// facturas y avisos, contados al entrar y otra vez cuando algo se resuelve. Una lectura que falla no se lleva a las demás, y el encabezado dice que falta revisar
import { useCallback, useEffect, useState } from 'react';
import { approvalApi } from '@/data/admin/approval/api';
import { courseAdminApi } from '@/data/admin/courses/api';
import { directoryApi } from '@/data/admin/people/api';
import { loadFailedEmails } from '@/data/admin/failedEmails';
import { loadMoneyIncidents, loadRefundQueue } from '@/data/admin/courseRefundsAdmin';
import { alumniReviewsApi } from '@/data/alumniReviews/api';
import { listInvoiceRequests } from '@/data/cloud/adminBilling';
import { loadCloud } from '@/data/cloud/client';
import { isFeatureEnabled } from '@/config/featureFlags';

export interface Attention {
  /** Clases de instructores que esperan aprobación */
  approvals: number;
  /** Instructores con su semblanza o su foto en revisión */
  profiles: number;
  /** Devoluciones sin terminar, las que esperan respuesta y las aprobadas que falta pagar */
  refunds: number;
  /** De esas, las aprobadas que falta pagar */
  refundsToPay?: number;
  charges: number;
  /** Cuánto dinero suma cada cosa. Sin dato si no se leyó o si a un cobro le falta su monto */
  amounts?: { refundsToResolve?: number; refundsToPay?: number; charges?: number };
  invoices: number;
  /** Correos que gastaron todos sus intentos y ya no salen solos */
  emails: number;
  alerts: number;
  /** De qué son los avisos más nuevos, para decirlo sin abrirlos */
  alertKinds?: readonly string[];
  /** Reseñas de exalumnos que nadie ha publicado ni guardado. Solo con su bandera */
  alumniReviews?: number;
  /** Alumnos con algún acceso vigente. Llega en la misma lectura que los perfiles */
  activeStudents?: number;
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

const TO_PAY = new Set(['approved', 'refunding']);
/** Cuántos avisos se nombran en Inicio. Los demás van en su apartado */
const ALERTS_NAMED = 3;

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** Lo que suman los cobros, o null si a uno le falta su monto, porque la suma quedaría corta */
function chargesMxn(rows: readonly { amountCents: number | null }[]): number | null {
  const cents = rows.map((row) => row.amountCents);
  return cents.every((value) => value !== null) ? sum(cents) / 100 : null;
}

/** Cuenta lo pendiente. Cada lectura va por su lado, para que una caída no se lleve a las demás */
export async function loadAttention(): Promise<Attention> {
  const cloud = await loadCloud();
  if (!cloud) return NO_ATTENTION;
  const count = <T>(reading: Promise<T | null>): Promise<T | null> => reading.catch(() => null);
  const [approvals, people, refunds, charges, invoices, emails, alerts, alumni] = await Promise.all(
    [
      count(approvalApi.pendingCount().then((list) => (list.ok ? list.value.lessons : null))),
      count(directoryApi.counts().then((list) => (list.ok ? list.value : null))),
      count(loadRefundQueue(cloud).then((queue) => (queue.ok ? queue.value : null))),
      count(loadMoneyIncidents(cloud).then((list) => (list.ok ? list.value : null))),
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
      isFeatureEnabled('alumniReviews')
        ? count(
            alumniReviewsApi
              .adminList('pending', 0)
              .then((list) => (list.ok ? list.value.total : null)),
          )
        : 0,
    ],
  );
  const toResolve = (refunds ?? []).filter((row) => row.status === 'requested');
  const toPay = (refunds ?? []).filter((row) => TO_PAY.has(row.status));
  const chargesTotal = charges && charges.length > 0 ? chargesMxn(charges) : null;
  const amounts = {
    ...(toResolve.length > 0
      ? { refundsToResolve: sum(toResolve.map((row) => row.chargedMxn)) }
      : {}),
    ...(toPay.length > 0 ? { refundsToPay: sum(toPay.map((row) => row.chargedMxn)) } : {}),
    ...(chargesTotal === null ? {} : { charges: chargesTotal }),
  };
  const kinds = (alerts?.rows ?? []).slice(0, ALERTS_NAMED).map((row) => row.kind);
  const readings = [approvals, people, refunds, charges, invoices, emails, alerts, alumni];
  return {
    approvals: approvals ?? 0,
    profiles: people?.profilesToReview ?? 0,
    refunds: toResolve.length + toPay.length,
    ...(toPay.length > 0 ? { refundsToPay: toPay.length } : {}),
    charges: charges?.length ?? 0,
    ...(Object.keys(amounts).length > 0 ? { amounts } : {}),
    invoices: invoices ?? 0,
    emails: emails ?? 0,
    alerts: alerts?.total ?? 0,
    ...(kinds.length > 0 ? { alertKinds: kinds } : {}),
    ...(alumni ? { alumniReviews: alumni } : {}),
    ...(people ? { activeStudents: people.activeStudents } : {}),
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
