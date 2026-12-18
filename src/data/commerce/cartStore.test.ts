// @vitest-environment jsdom
// El carrito local. Solo ids, sin duplicados, con tope, persistente y con aviso a quien lo escucha
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addToCart,
  CART_KEY,
  CART_MAX_LINES,
  isInCart,
  readCart,
  removeFromCart,
  removePurchasedFromCart,
  resetCartMemory,
  subscribeCart,
} from './cartStore';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

beforeEach(() => {
  localStorage.clear();
  resetCartMemory();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('cartStore', () => {
  it('nace vacío y agrega en orden', () => {
    expect(readCart()).toEqual([]);
    expect(addToCart(id(1))).toBe('added');
    expect(addToCart(id(2))).toBe('added');
    expect(readCart()).toEqual([id(1), id(2)]);
    expect(isInCart(id(2))).toBe(true);
    expect(isInCart(id(3))).toBe(false);
  });

  it('no duplica un curso, aunque llegue en mayúsculas', () => {
    addToCart(id(1));
    expect(addToCart(id(1))).toBe('already');
    expect(addToCart(id(1).toUpperCase())).toBe('already');
    expect(readCart()).toHaveLength(1);
  });

  it('rechaza lo que no es un id de producto', () => {
    expect(addToCart('curso-1')).toBe('invalid');
    expect(addToCart('')).toBe('invalid');
    expect(readCart()).toEqual([]);
  });

  it('se llena al llegar al tope de líneas', () => {
    for (let n = 1; n <= CART_MAX_LINES; n += 1) expect(addToCart(id(n))).toBe('added');
    expect(addToCart(id(99))).toBe('full');
    expect(readCart()).toHaveLength(CART_MAX_LINES);
  });

  it('quita una línea y, al pagar lo que queda, no deja nada guardado', () => {
    addToCart(id(1));
    addToCart(id(2));
    removeFromCart(id(1));
    expect(readCart()).toEqual([id(2)]);
    removePurchasedFromCart([id(2)]);
    expect(readCart()).toEqual([]);
    expect(localStorage.getItem(CART_KEY)).toBeNull();
  });

  it('al pagar una compra quita solo lo que traía y avisa una vez', () => {
    addToCart(id(1));
    addToCart(id(2));
    addToCart(id(3));
    const listener = vi.fn();
    const stop = subscribeCart(listener);
    // La compra trae el 1 y el 3, este en mayúsculas, y un producto que no estaba en el carrito
    removePurchasedFromCart([id(1), id(3).toUpperCase(), id(9)]);
    expect(readCart()).toEqual([id(2)]);
    expect(listener).toHaveBeenCalledTimes(1);
    // Una compra de algo que no está en el carrito no lo toca ni avisa
    removePurchasedFromCart([id(9)]);
    removePurchasedFromCart([]);
    expect(readCart()).toEqual([id(2)]);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });

  it('guarda solo ids de producto, sin precios ni títulos', () => {
    addToCart(id(1));
    const stored = JSON.parse(localStorage.getItem(CART_KEY) ?? '{}') as Record<string, unknown>;
    expect(Object.keys(stored).sort()).toEqual(['ids', 'v']);
    expect(stored.ids).toEqual([id(1)]);
  });

  it('persiste entre cargas de la página', () => {
    addToCart(id(1));
    resetCartMemory();
    expect(readCart()).toEqual([id(1)]);
  });

  it('devuelve la misma lista mientras el carrito no cambia', () => {
    addToCart(id(1));
    expect(readCart()).toBe(readCart());
  });

  it('descarta lo guardado que está mal hecho', () => {
    localStorage.setItem(CART_KEY, '{no es json');
    expect(readCart()).toEqual([]);
    localStorage.setItem(
      CART_KEY,
      JSON.stringify({ v: 1, ids: [id(1), id(1), 'basura', 7, id(2)] }),
    );
    expect(readCart()).toEqual([id(1), id(2)]);
  });

  it('avisa a quien escucha y deja de avisar al cancelar', () => {
    const listener = vi.fn();
    const stop = subscribeCart(listener);
    addToCart(id(1));
    removeFromCart(id(1));
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    addToCart(id(2));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('avisa cuando otra pestaña cambia el carrito', () => {
    const listener = vi.fn();
    const stop = subscribeCart(listener);
    window.dispatchEvent(new StorageEvent('storage', { key: CART_KEY }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'otra-cosa' }));
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });

  it('si el navegador niega el almacenamiento, el carrito dura lo que dure la página', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('negado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('negado');
    });
    expect(addToCart(id(1))).toBe('added');
    expect(readCart()).toEqual([id(1)]);
  });
});
