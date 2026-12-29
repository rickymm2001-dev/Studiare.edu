// Cargadores por omisión del carrito con la nube. Cada pantalla los recibe por props para probarse sin red. Esperan
// a que la sesión se revise, para no pedir con la llave pública en una carga en frío (igual que la compra de un curso)
import {
  fetchCheckoutStatus,
  quoteCart,
  startCartCheckout,
  type CartCheckoutInput,
  type CartCheckoutResult,
  type CheckoutStatusResult,
  type QuoteResult,
} from '@/data/commerce/cartCheckout';
import { loadMyCheckouts } from '@/data/commerce/myCheckouts';
import { cloudOrLoad } from '@/features/store/loaders';

export type QuoteCartFn = (
  productIds: readonly string[],
  couponCode: string | null,
  /** Si el alumno quiere usar sus créditos. null si no ha dicho nada */
  useCredits: boolean | null,
) => Promise<QuoteResult>;
export type StartCartFn = (input: CartCheckoutInput) => Promise<CartCheckoutResult>;
export type LoadCheckoutFn = (checkoutId: string) => Promise<CheckoutStatusResult>;

/** Cuándo se abrió una compra propia, o null si no se pudo saber */
export type LoadOpenedAtFn = (checkoutId: string) => Promise<string | null>;

export const quoteWithCloud: QuoteCartFn = async (productIds, couponCode, useCredits) => {
  const cloud = await cloudOrLoad();
  return cloud
    ? quoteCart(cloud, productIds, couponCode, useCredits)
    : { ok: false, reason: 'unauthorized' };
};

export const startWithCloud: StartCartFn = async (input) => {
  const cloud = await cloudOrLoad();
  return cloud ? startCartCheckout(cloud, input) : { ok: false, reason: 'not_configured' };
};

export const loadCheckoutWithCloud: LoadCheckoutFn = async (checkoutId) => {
  const cloud = await cloudOrLoad();
  return cloud ? fetchCheckoutStatus(cloud, checkoutId) : { ok: false, reason: 'failed' };
};

/** my_checkout_status no dice cuándo se abrió la compra. La lista de compras del alumno sí */
export const loadOpenedAtWithCloud: LoadOpenedAtFn = async (checkoutId) => {
  try {
    const cloud = await cloudOrLoad();
    const result = cloud ? await loadMyCheckouts(cloud) : null;
    if (!result?.ok) return null;
    return result.checkouts.find((one) => one.id === checkoutId)?.createdAt ?? null;
  } catch {
    return null;
  }
};
