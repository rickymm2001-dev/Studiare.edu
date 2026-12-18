// Carrito local de cursos (carrito y cupones). Vive en este dispositivo, en localStorage, y solo guarda ids de producto,
// nunca precios ni títulos. Sin duplicados y con un tope de líneas. Al pagar se le quita lo que se pagó, y lo demás
// se queda. El alumno sin sesión puede
// armarlo, y se le pide entrar al pagar. Este archivo va en el JavaScript inicial por el contador de la barra, así que
// no importa zod ni la nube. La cotización y el cobro, con sus esquemas, viven en cartCheckout.ts
//
// El tope local es para que el carrito no crezca sin fin. El que cuenta es el del servidor (ajuste course_cart)

export const CART_KEY = 'studiare.cart.v1';
/** Cuántos cursos caben en una compra. Igual al valor de arranque del ajuste course_cart del servidor */
export const CART_MAX_LINES = 10;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AddToCartResult = 'added' | 'already' | 'full' | 'invalid';

const EMPTY: readonly string[] = Object.freeze([]);

// Cuando el navegador niega localStorage (ventana privada de algunos navegadores) el carrito dura lo que dure la página
let memoryRaw: string | null = null;
// Si el navegador deja leer pero no escribir (almacenamiento lleno, algunas ventanas privadas), manda la memoria
let storageBroken = false;
let cache: { raw: string | null; ids: readonly string[] } = { raw: null, ids: EMPTY };
const listeners = new Set<() => void>();

function readRaw(): string | null {
  try {
    if (storageBroken || typeof localStorage === 'undefined') return memoryRaw;
    return localStorage.getItem(CART_KEY);
  } catch {
    return memoryRaw;
  }
}

function writeRaw(raw: string | null): void {
  memoryRaw = raw;
  try {
    if (typeof localStorage === 'undefined') return;
    if (raw === null) localStorage.removeItem(CART_KEY);
    else localStorage.setItem(CART_KEY, raw);
    storageBroken = false;
  } catch {
    // Se queda en memoria y se lee de ahí
    storageBroken = true;
  }
}

/** Lee la lista guardada y descarta lo que no es un id, lo repetido y lo que pasa del tope */
function parse(raw: string | null): readonly string[] {
  if (raw === null) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    const list = data !== null && typeof data === 'object' && 'ids' in data ? data.ids : null;
    if (!Array.isArray(list)) return EMPTY;
    const seen = new Set<string>();
    for (const item of list) {
      if (typeof item !== 'string' || !UUID.test(item)) continue;
      seen.add(item.toLowerCase());
      if (seen.size >= CART_MAX_LINES) break;
    }
    return seen.size === 0 ? EMPTY : Object.freeze([...seen]);
  } catch {
    return EMPTY;
  }
}

/** Los ids del carrito, en el orden en que se agregaron. Es la misma lista mientras nada cambie */
export function readCart(): readonly string[] {
  const raw = readRaw();
  if (raw === cache.raw) return cache.ids;
  cache = { raw, ids: parse(raw) };
  return cache.ids;
}

function save(ids: readonly string[]): void {
  writeRaw(ids.length === 0 ? null : JSON.stringify({ v: 1, ids }));
  for (const listener of [...listeners]) listener();
}

export function isInCart(productId: string): boolean {
  return readCart().includes(productId.toLowerCase());
}

export function addToCart(productId: string): AddToCartResult {
  if (!UUID.test(productId)) return 'invalid';
  const id = productId.toLowerCase();
  const current = readCart();
  if (current.includes(id)) return 'already';
  if (current.length >= CART_MAX_LINES) return 'full';
  save([...current, id]);
  return 'added';
}

export function removeFromCart(productId: string): void {
  const id = productId.toLowerCase();
  const current = readCart();
  if (!current.includes(id)) return;
  save(current.filter((item) => item !== id));
}

/**
 * Quita del carrito lo que trae una compra. Se llama cuando la compra queda pagada o en espera de pago. Lo que el
 * alumno tenía guardado y no entró en esa compra se queda, por ejemplo al comprar una sola clase desde su página
 * con otros cursos en el carrito. Avisa una sola vez
 */
export function removePurchasedFromCart(productIds: readonly string[]): void {
  const bought = new Set(productIds.map((id) => id.toLowerCase()));
  const current = readCart();
  const left = current.filter((item) => !bought.has(item));
  if (left.length === current.length) return;
  save(left);
}

/** Avisa cada vez que el carrito cambia, también cuando lo cambia otra pestaña. Devuelve cómo dejar de avisar */
export function subscribeCart(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === CART_KEY) listener();
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
  };
}

/** Solo para las pruebas, deja la memoria como al abrir la página */
export function resetCartMemory(): void {
  memoryRaw = null;
  cache = { raw: null, ids: EMPTY };
}
