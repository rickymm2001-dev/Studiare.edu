// El carrito local como estado de React. Solo importa el almacén local, sin zod ni la nube, porque lo usa el contador
// de la barra superior, que va en el JavaScript inicial
import { useSyncExternalStore } from 'react';
import { readCart, subscribeCart } from '@/data/commerce/cartStore';

const SERVER: readonly string[] = Object.freeze([]);

/** Los ids de producto del carrito, siempre la misma lista mientras el carrito no cambie */
export function useCartIds(): readonly string[] {
  return useSyncExternalStore(subscribeCart, readCart, () => SERVER);
}
