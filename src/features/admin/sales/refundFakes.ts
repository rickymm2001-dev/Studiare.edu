// Datos y servidor de mentira para las pruebas de devoluciones. Todo es inventado
import { vi } from 'vitest';
import type { MoneyIncident, RefundQueueRow } from '@/data/admin/courseRefundsAdmin';
import type { CourseRefundsApi } from './refundsApi';

export const U = '11111111-1111-4111-8111-111111111111';

export const request = (patch: Partial<RefundQueueRow> = {}): RefundQueueRow => ({
  requestId: U,
  orderId: U,
  status: 'requested',
  studentAlias: 'Ana',
  studentEmail: 'ana@x.mx',
  title: 'Mediastino',
  method: 'card',
  chargedMxn: 120,
  paidAt: '2027-01-12T12:00:00Z',
  requestedAt: '2027-01-13T12:00:00Z',
  requestReason: 'No la uso',
  isException: false,
  manualReview: false,
  reviewReasons: [],
  payout: null,
  resolutionNote: null,
  resolvedAt: null,
  stripeRefundId: null,
  transferReference: null,
  attempts: 0,
  orderStatus: 'paid',
  daysSincePaid: 1,
  watchedPercentAtRequest: 4,
  currentWatchedPercent: null,
  filesDownloaded: 0,
  currentEligible: true,
  currentReason: null,
  stale: false,
  refundingSince: null,
  ...patch,
});
/** Como lo entrega el servidor de antes, sin lo comprado, la pasarela ni la cuenta */
export const incident: MoneyIncident = {
  incidentId: 7,
  orderId: U,
  kind: 'paid_after_close',
  paymentIntent: 'pi_1',
  amountCents: 12000,
  expectedCents: null,
  studentAlias: 'Ana',
  studentEmail: null,
  userId: null,
  createdAt: '2027-01-14T12:00:00Z',
  title: null,
  items: null,
  provider: null,
  orderStatus: null,
  extended: false,
};
const P = '22222222-2222-4222-8222-222222222222';
/** Con la migración 20270122000002 aplicada. Un pago con otro monto, que dejó a la alumna pagada y sin acceso */
export const mismatch = (patch: Partial<MoneyIncident> = {}): MoneyIncident => ({
  incidentId: 9,
  orderId: U,
  kind: 'amount_mismatch',
  paymentIntent: 'pi_9',
  amountCents: 9900,
  expectedCents: 12000,
  studentAlias: 'Ana',
  studentEmail: 'ana@x.mx',
  userId: P,
  createdAt: '2027-01-14T12:00:00Z',
  title: 'Mediastino',
  items: 1,
  provider: 'stripe',
  orderStatus: 'pending',
  extended: true,
  ...patch,
});
const okAction = () => Promise.resolve({ ok: true as const, value: { ok: true } });

export const api = (
  rows: RefundQueueRow[],
  incidents: MoneyIncident[] = [],
  patch: Partial<CourseRefundsApi> = {},
): CourseRefundsApi => ({
  loadQueue: () => Promise.resolve({ ok: true, value: rows }),
  loadIncidents: () => Promise.resolve({ ok: true, value: incidents }),
  resolve: vi.fn(okAction),
  send: vi.fn(() => Promise.resolve({ ok: true as const, status: 'submitted' as const })),
  completeTransfer: vi.fn(okAction),
  reopen: vi.fn(okAction),
  divert: vi.fn(okAction),
  dismiss: vi.fn(okAction),
  grantAccess: vi.fn(okAction),
  closeByTransfer: vi.fn(okAction),
  find: () => Promise.resolve({ ok: true, value: [] }),
  openException: vi.fn(okAction),
  ...patch,
});
