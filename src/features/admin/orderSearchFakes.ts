// Un buscador de compras con datos inyectados, para las pruebas de las pantallas, como courseAdminFakeApi. Cada función
// es un vi.fn. Los montos son datos de prueba, no precios. Nada toca la nube
import { vi } from 'vitest';
import type {
  FoundOrder,
  OrderDetail,
  OrderSearchApi,
  OrderSearchResult,
} from '@/data/admin/orders/types';
import { ok } from './courseAdminFakeApi';

export const O1 = '11111111-1111-4111-8111-111111111111';
export const U1 = '22222222-2222-4222-8222-222222222222';
export const AT = '2027-03-10T12:00:00.000Z';
export const FIRST_PAGE = { limit: 25, offset: 0 };

/** Una compra como la manda la lista de antes (admin_list_orders) */
export const ORDER = (patch: object = {}) => ({
  id: O1,
  userId: U1,
  alias: 'Ana',
  email: 'ana@ejemplo.mx',
  kind: 'subject',
  title: 'Anatomía',
  listPriceMxn: 2.5,
  creditsAppliedMxn: 0,
  chargedMxn: 2.5,
  method: 'oxxo',
  status: 'paid',
  createdAt: AT,
  paidAt: AT,
  incidentCount: 0,
  ...patch,
});

/** Una compra como la manda el buscador, con lo que la lista de antes no traía */
export const FOUND = (patch: object = {}): FoundOrder =>
  ({
    ...ORDER(),
    discountMxn: 0,
    provider: 'stripe',
    couponCode: null,
    checkoutId: null,
    expiresAt: null,
    ...patch,
  }) as FoundOrder;

export const DETAIL = (patch: Partial<OrderDetail> = {}): OrderDetail => ({
  id: O1,
  userId: U1,
  alias: 'Ana',
  email: 'ana@ejemplo.mx',
  status: 'paid',
  method: 'card',
  provider: 'stripe',
  kind: 'lesson',
  title: 'Clase de prueba',
  blockTitle: 'Unidad de prueba',
  subjectTitle: 'Curso de prueba',
  accessMonths: 12,
  currency: 'MXN',
  listPriceMxn: 2.5,
  creditsAppliedMxn: 0,
  discountMxn: 0.5,
  chargedMxn: 2,
  couponCode: 'PRUEBA',
  checkoutId: null,
  checkoutItems: null,
  checkoutChargedMxn: null,
  checkoutSessionId: 'cs_test_prueba',
  paymentIntentId: 'pi_prueba',
  createdAt: AT,
  paidAt: AT,
  expiresAt: null,
  updatedAt: AT,
  incidentCount: 0,
  access: {
    id: '44444444-4444-4444-8444-444444444444',
    scope: 'lesson',
    startsAt: AT,
    endsAt: '2028-03-10T12:00:00.000Z',
    revokedAt: null,
    revokeReason: null,
    state: 'active',
  },
  refund: null,
  reversal: null,
  dispute: null,
  ...patch,
});

const unavailable: OrderSearchResult<never> = { ok: false, reason: 'unavailable' };

export function fakeSearch(overrides: Partial<OrderSearchApi> = {}) {
  return {
    search: vi.fn<OrderSearchApi['search']>(
      overrides.search ?? (() => Promise.resolve(ok({ rows: [], total: 0 }))),
    ),
    detail: vi.fn<OrderSearchApi['detail']>(overrides.detail ?? (() => Promise.resolve(ok(null)))),
  };
}

/** Un buscador que siempre regresa esas compras */
export const listing = (rows: FoundOrder[], total = rows.length) =>
  fakeSearch({ search: () => Promise.resolve(ok({ rows, total })) });

/** El servidor sin la migración. Ni el buscador ni el detalle existen */
export const oldServer = () =>
  fakeSearch({
    search: () => Promise.resolve(unavailable),
    detail: () => Promise.resolve(unavailable),
  });
