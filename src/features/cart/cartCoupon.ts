// El cupón que el servidor ya aceptó, mientras dure la pestaña. Al salir a la página de pago y volver sin pagar, el
// carrito se vuelve a cargar desde cero, y sin esto el cupón se perdía sin aviso y el total subía. Solo se guarda el
// código. El servidor lo revisa otra vez en cada cotización, así que uno vencido se descarta y lo dice

export const CART_COUPON_KEY = 'studiare.cart.coupon.v1';
/** El mismo largo que acepta el campo del cupón */
const MAX_LENGTH = 40;

export function readCartCoupon(): string | null {
  try {
    const code = sessionStorage.getItem(CART_COUPON_KEY)?.trim() ?? '';
    return code === '' || code.length > MAX_LENGTH ? null : code;
  } catch {
    return null;
  }
}

/** Guarda el cupón aceptado, o lo olvida con null */
export function saveCartCoupon(code: string | null): void {
  try {
    if (code === null) sessionStorage.removeItem(CART_COUPON_KEY);
    else sessionStorage.setItem(CART_COUPON_KEY, code);
  } catch {
    // Sin almacenamiento el cupón dura lo que dure la página
  }
}
