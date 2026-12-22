// Cancelar una ficha de OXXO o una transferencia sin pagar desde la espera del pago y desde Mis compras. El servidor
// solo la cancela al abrir la compra que la reemplaza, así que esas pantallas regresan los cursos al carrito, y ahí sale
// el aviso de siempre con su advertencia, el total y el botón que de verdad la cancela.
//
// Hacen falta las funciones nuevas y la base que reemplaza una compra en espera (20270201000001). El servidor lo demuestra
// con canReplace, o al contestar pending_overlap con voucher, que sale de esa base. Un voucher solo no basta. Este
// dispositivo lo recuerda, y lo olvida si después pide cancelar y no se puede. No guarda nada de la compra ni del alumno
import type { WaitingVoucher } from './cartCheckout';

const KEY = 'studiare.voucher-discard.v1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** El servidor acaba de demostrar que sabe reemplazar una compra en espera */
export function rememberVoucherDiscard(): void {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // Sin almacenamiento la ficha se sigue pudiendo cancelar desde el carrito, como antes
  }
}

/** Se pidió cancelar y el servidor no lo hizo. Se deja de ofrecer hasta que lo vuelva a demostrar */
export function forgetVoucherDiscard(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Sin almacenamiento tampoco se había guardado
  }
}

/** Si este dispositivo ya vio que el servidor sabe cancelar una ficha */
export function serverDiscardsVouchers(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Lo que viaja al carrito en el estado de la navegación. Nunca en la dirección, para que un enlace no lo pida */
export const discardState = (checkoutId: string) => ({ waitingCheckoutId: checkoutId });

/** La ficha por la que el alumno llegó al carrito, o null si llegó por otra cosa */
export function readDiscardState(state: unknown): WaitingVoucher | null {
  if (state === null || typeof state !== 'object' || !('waitingCheckoutId' in state)) return null;
  const id = state.waitingCheckoutId;
  return typeof id === 'string' && UUID.test(id) ? { kind: 'checkout', id } : null;
}
