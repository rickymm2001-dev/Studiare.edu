// Cómo se dice el estado y el monto de una compra. Lo comparten la lista de Ventas, el cajón de la compra y la ficha de la
// persona, para que las tres digan lo mismo de una pendiente
import type { AdminOrder } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import type { OrderStatus } from '@/data/admin/courses/schemas';
import { hasPaymentSlip } from '@/data/catalog/myCourses';
import { text } from '../courseAdminState';

const copy = text.orders;

type Variant = 'success' | 'warning' | 'danger' | 'neutral';

const STATUS_VARIANT: Record<OrderStatus, Variant> = {
  pending: 'warning',
  paid: 'success',
  expired: 'neutral',
  failed: 'danger',
  canceled: 'neutral',
  refunded: 'neutral',
  disputed: 'danger',
};

/** Lo que hace falta para saber cómo va una compra. Lo traen la lista, el buscador y el detalle */
export type OrderMoney = Pick<
  AdminOrder,
  'status' | 'createdAt' | 'listPriceMxn' | 'chargedMxn' | 'creditsAppliedMxn'
> & { method: string | null; expiresAt?: string | null | undefined };

/**
 * Una pendiente que nadie va a pagar tal como está. Con tarjeta siempre, porque se cobra en el momento. Con Mercado
 * Pago solo cuando el servidor manda el vencimiento y este dice que no hay ficha. Sin ese dato no se supone nada y la
 * compra sigue como pendiente
 */
export function isUnfinished(order: OrderMoney, now: Date = new Date()): boolean {
  if (order.status !== 'pending') return false;
  if (order.method === 'card') return true;
  if (order.method !== 'mercadopago' || order.expiresAt === undefined) return false;
  return !hasPaymentSlip(
    { method: order.method, createdAt: order.createdAt, expiresAt: order.expiresAt },
    now,
  );
}

export const orderStatus = (order: OrderMoney): { label: string; variant: Variant } =>
  isUnfinished(order)
    ? { label: copy.unfinished, variant: 'neutral' }
    : { label: copy.statuses[order.status], variant: STATUS_VARIANT[order.status] };

/** Los créditos cubrieron toda la compra, así que ninguna pasarela cobró */
export const paidWithCredits = (order: OrderMoney): boolean =>
  order.chargedMxn === 0 && order.creditsAppliedMxn > 0;

/** Lo cobrado, o lo que falta por cobrar. Lo que cubrieron los créditos no dice cero pesos */
export function orderAmount(order: OrderMoney): string {
  if (order.status === 'pending') {
    if (order.listPriceMxn === 0) return order.creditsAppliedMxn > 0 ? copy.withCredits : '—';
    return isUnfinished(order)
      ? copy.notCharged(formatMxn(order.listPriceMxn))
      : copy.toCharge(formatMxn(order.listPriceMxn));
  }
  return paidWithCredits(order) ? copy.withCredits : formatMxn(order.chargedMxn);
}
