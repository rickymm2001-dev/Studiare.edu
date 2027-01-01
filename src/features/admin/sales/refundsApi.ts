// Las devoluciones de cursos sin pantalla. La API con la que se resuelven, los textos de lo que contesta cada acción y en qué
// grupo cae cada solicitud. Las funciones de la base revisan el rol y el dispositivo activo, y aquí no se decide nada de
// dinero
import { loadCloud } from '@/data/cloud/client';
import {
  closeIncidentByTransfer,
  completeRefundTransfer,
  divertRefundToTransfer,
  reopenRefund,
  dismissMoneyIncident,
  findCourseOrders,
  grantIncidentAccess,
  loadMoneyIncidents,
  loadRefundQueue,
  openRefundException,
  resolveRefund,
  sendCourseRefund,
  type AdminRefundResult,
  type FoundOrder,
  type MoneyIncident,
  type RefundQueueRow,
  type SendRefundResult,
} from '@/data/admin/courseRefundsAdmin';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { text as adminText } from '../courseAdminState';

const text = commerceLaneText.refunds.admin;
const incidentText = adminText.moneyIncidents;
const desk = adminText.salesDesk;

export const money = (value: number): string =>
  value.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

/** Lo que se cobró. Una compra que cubrieron los créditos lo dice, en lugar de cero pesos */
export const refundAmount = (row: Pick<RefundQueueRow, 'chargedMxn'>): string =>
  row.chargedMxn === 0 ? adminText.orders.withCredits : money(row.chargedMxn);

export interface CourseRefundsApi {
  loadQueue: () => Promise<AdminRefundResult<RefundQueueRow[]>>;
  loadIncidents: () => Promise<AdminRefundResult<MoneyIncident[]>>;
  resolve: (
    requestId: string,
    decision: 'approve' | 'reject',
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  send: (target: { requestId: string } | { incidentId: number }) => Promise<SendRefundResult>;
  completeTransfer: (
    requestId: string,
    reference: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  reopen: (
    requestId: string,
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  divert: (
    requestId: string,
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  dismiss: (
    incidentId: number,
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  /** Da a mano el acceso de la compra de un cobro por revisar y lo cierra. No marca la compra pagada */
  grantAccess: (
    incidentId: number,
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  /** Cierra un cobro que ya se devolvió fuera de Studiare. No mueve dinero */
  closeByTransfer: (
    incidentId: number,
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  find: (email: string) => Promise<AdminRefundResult<FoundOrder[]>>;
  openException: (
    orderId: string,
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
}

const failed = { ok: false, reason: 'failed' } as const;

/** Busca una clave que viene de la base en un mapa de textos. Si no está, regresa la clave tal cual */
export function pick<T>(
  map: Readonly<Record<string, T>>,
  key: string,
  read?: (entry: T) => string,
): string {
  const entry = Object.hasOwn(map, key) ? map[key] : undefined;
  if (entry === undefined) return key;
  return read ? read(entry) : String(entry);
}

/** La API real. Cada llamada baja el cliente de la nube si todavía no está */
export const courseRefundsApi: CourseRefundsApi = {
  loadQueue: async () => {
    const cloud = await loadCloud();
    return cloud ? loadRefundQueue(cloud) : failed;
  },
  loadIncidents: async () => {
    const cloud = await loadCloud();
    return cloud ? loadMoneyIncidents(cloud) : failed;
  },
  resolve: async (requestId, decision, note) => {
    const cloud = await loadCloud();
    return cloud ? resolveRefund(cloud, requestId, decision, note) : failed;
  },
  send: async (target) => {
    const cloud = await loadCloud();
    return cloud ? sendCourseRefund(cloud, target) : failed;
  },
  completeTransfer: async (requestId, reference) => {
    const cloud = await loadCloud();
    return cloud ? completeRefundTransfer(cloud, requestId, reference) : failed;
  },
  reopen: async (requestId, note) => {
    const cloud = await loadCloud();
    return cloud ? reopenRefund(cloud, requestId, note) : failed;
  },
  divert: async (requestId, note) => {
    const cloud = await loadCloud();
    return cloud ? divertRefundToTransfer(cloud, requestId, note) : failed;
  },
  dismiss: async (incidentId, note) => {
    const cloud = await loadCloud();
    return cloud ? dismissMoneyIncident(cloud, incidentId, note) : failed;
  },
  grantAccess: async (incidentId, note) => {
    const cloud = await loadCloud();
    return cloud ? grantIncidentAccess(cloud, incidentId, note) : failed;
  },
  closeByTransfer: async (incidentId, note) => {
    const cloud = await loadCloud();
    return cloud ? closeIncidentByTransfer(cloud, incidentId, note) : failed;
  },
  find: async (email) => {
    const cloud = await loadCloud();
    return cloud ? findCourseOrders(cloud, email) : failed;
  },
  openException: async (orderId, note) => {
    const cloud = await loadCloud();
    return cloud ? openRefundException(cloud, orderId, note) : failed;
  },
};

type Failures = typeof text.failures;
export const failureText = (reason: string): string =>
  reason in text.failures ? text.failures[reason as keyof Failures] : text.failures.failed;

/** Lo que dijo la acción, ya en texto. null si salió bien */
export function actionError(
  result: AdminRefundResult<{ ok: boolean; reason?: string }>,
): string | null {
  if (!result.ok) return failureText(result.reason);
  if (!result.value.ok) return failureText(result.value.reason ?? 'failed');
  return null;
}

/** Igual, con los motivos propios de un cobro por revisar (compra ya pagada, contenido sin publicar y demás) */
export function incidentError(
  result: AdminRefundResult<{ ok: boolean; reason?: string }>,
): string | null {
  if (result.ok && !result.value.ok && result.value.reason !== undefined) {
    const reason = result.value.reason;
    if (Object.hasOwn(incidentText.failures, reason)) return incidentText.failures[reason] ?? null;
  }
  return actionError(result);
}

/** Igual, para abrir una devolución sin que el alumno la pida. La base dice si ya la tenía o si ya no está pagada */
export function openError(
  result: AdminRefundResult<{ ok: boolean; reason?: string }>,
): string | null {
  if (result.ok && !result.value.ok) {
    if (result.value.reason === 'already_requested') return desk.refundOrder.already;
    if (result.value.reason === 'not_paid') return desk.refundOrder.notPaid;
  }
  return actionError(result);
}

/** El nombre de lo comprado en una solicitud, o que no tiene */
export const titleOf = (row: Pick<RefundQueueRow, 'title'>): string =>
  row.title ?? commerceLaneText.refunds.untitled;

const REOPENABLE = 10;

export interface RefundGroups {
  /** Esperan aprobarse o rechazarse */
  pending: RefundQueueRow[];
  /** Aprobadas, y el dinero se devuelve desde aquí */
  approved: RefundQueueRow[];
  /** Aprobadas, y el dinero se devuelve por fuera */
  transfers: RefundQueueRow[];
  /** Solo las últimas rechazadas cuya orden sigue pagada, que son las que se pueden reabrir */
  reopenable: RefundQueueRow[];
}

export function groupRefunds(rows: readonly RefundQueueRow[]): RefundGroups {
  return {
    pending: rows.filter((row) => row.status === 'requested'),
    approved: rows.filter(
      (row) =>
        (row.status === 'approved' || row.status === 'refunding') && row.payout !== 'transfer',
    ),
    transfers: rows.filter((row) => row.status === 'approved' && row.payout === 'transfer'),
    reopenable: rows
      .filter((row) => row.status === 'rejected' && row.orderStatus === 'paid')
      .slice(0, REOPENABLE),
  };
}
