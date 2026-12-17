// Agregar al carrito desde la ficha de un curso. Lo usan los renglones de Unidades y clases y el botón Comprar curso
// completo del teléfono. El carrito vive en este dispositivo
import { addToCart, CART_MAX_LINES, readCart, removeFromCart } from '@/data/commerce/cartStore';
import { productsCoveredBy, type ProductIndex } from './CourseScreenModel';

export type AddOutcome = { ok: true; removed: number } | { ok: false; reason: 'full' | 'invalid' };

/** Agrega un producto y antes saca del carrito lo que ese producto ya incluye. Si no cabe, no cambia nada */
export function addWithCovered(productId: string, index: ProductIndex): AddOutcome {
  const id = productId.toLowerCase();
  const current = readCart();
  if (current.includes(id)) return { ok: true, removed: 0 };
  const product = index.get(id);
  const covered = product
    ? productsCoveredBy(product).filter((item) => current.includes(item))
    : [];
  if (current.length - covered.length >= CART_MAX_LINES) return { ok: false, reason: 'full' };
  for (const item of covered) removeFromCart(item);
  const result = addToCart(id);
  if (result === 'full' || result === 'invalid') return { ok: false, reason: result };
  return { ok: true, removed: covered.length };
}
