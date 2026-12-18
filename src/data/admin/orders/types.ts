// Contrato del buscador de compras y del detalle de una orden (migración 20270121000003_admin_order_search.sql). Solo
// lectura. Ningún precio vive en el código, los montos son los que guardó la orden
import type { AdminOrder, CourseAdminFailure } from '@/data/admin/courses/courseAdminApi';
import type { AccessState, OrderStatus } from '@/data/admin/courses/schemas';

export const ORDER_METHODS = ['card', 'oxxo', 'spei', 'mercadopago'] as const;
export type OrderMethod = (typeof ORDER_METHODS)[number];

/**
 * unavailable es que el servidor todavía no tiene la función (la migración no se ha aplicado). La pantalla lo dice claro
 * y cae a lo que ya había, sin romperse
 */
export type OrderSearchResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: CourseAdminFailure; message?: string }
  | { ok: false; reason: 'unavailable' };

/** Los filtros como los escribe el admin. Un texto vacío y un null son sin filtro. Las fechas van como AAAA-MM-DD */
export interface OrderSearchFilters {
  email: string;
  from: string;
  to: string;
  status: OrderStatus | null;
  method: OrderMethod | null;
  reference: string;
}

export const NO_ORDER_FILTERS: OrderSearchFilters = {
  email: '',
  from: '',
  to: '',
  status: null,
  method: null,
  reference: '',
};

/** Una compra del buscador. Lo de la lista de siempre más el descuento, el cupón, la pasarela y la compra del carrito */
export interface FoundOrder extends AdminOrder {
  discountMxn: number;
  provider: string | null;
  couponCode: string | null;
  checkoutId: string | null;
  expiresAt: string | null;
}

export interface OrderSearchPage {
  rows: FoundOrder[];
  /** Cuántas compras cumplen los filtros, en todas las páginas */
  total: number;
}

export interface OrderAccess {
  id: string;
  scope: string;
  startsAt: string;
  endsAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
  state: AccessState;
}

export interface OrderRefund {
  status: string;
  payout: string | null;
  isException: boolean;
  requestedAt: string;
  resolvedAt: string | null;
  stripeRefundId: string | null;
  transferReference: string | null;
  transferredAt: string | null;
}

export interface OrderDetail {
  id: string;
  userId: string;
  alias: string | null;
  email: string | null;
  status: OrderStatus;
  method: string | null;
  provider: string | null;
  kind: string;
  title: string | null;
  /** De una clase, su unidad */
  blockTitle: string | null;
  /** De una clase o de una unidad, su curso */
  subjectTitle: string | null;
  accessMonths: number | null;
  currency: string;
  listPriceMxn: number;
  creditsAppliedMxn: number;
  discountMxn: number;
  chargedMxn: number;
  couponCode: string | null;
  /** La compra del carrito a la que pertenece, con cuántos productos llevó y lo que se cobró por todos */
  checkoutId: string | null;
  checkoutItems: number | null;
  checkoutChargedMxn: number | null;
  checkoutSessionId: string | null;
  paymentIntentId: string | null;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string | null;
  updatedAt: string | null;
  incidentCount: number;
  /** El acceso que dejó la compra. null en una pagada es justo «pagué y no tengo acceso» */
  access: OrderAccess | null;
  refund: OrderRefund | null;
  reversal: { reason: string; createdAt: string } | null;
  dispute: { kind: string; createdAt: string } | null;
}

export interface OrderSearchApi {
  search: (
    filters: OrderSearchFilters,
    page: { limit: number; offset: number },
  ) => Promise<OrderSearchResult<OrderSearchPage>>;
  /** Una orden completa. null si no existe */
  detail: (orderId: string) => Promise<OrderSearchResult<OrderDetail | null>>;
}
