// @vitest-environment jsdom
// El contador del carrito en la barra superior. Sale solo con la bandera prendida y con productos juntados, y no trae zod
// ni la nube ni los textos de las pantallas al JavaScript inicial
import { act, cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FLAGS_KEY } from '@/config/featureFlags';
import { addToCart, removeFromCart, resetCartMemory } from '@/data/commerce/cartStore';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { CartBadge } from './CartBadge';
import { GuestNav } from './GuestNav';

const A = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e51';
const B = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e52';

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  resetCartMemory();
});

const flagOn = () => {
  localStorage.setItem(FLAGS_KEY, JSON.stringify({ courseCart: true }));
};

const mount = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('CartBadge', () => {
  it('con la bandera apagada no se pinta aunque haya cursos', () => {
    addToCart(A);
    mount(<CartBadge />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('con la bandera prendida y el carrito vacío no se pinta', () => {
    flagOn();
    mount(<CartBadge />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('el nombre accesible cuenta productos, no cursos, porque también hay unidades y clases sueltas', () => {
    expect(shellNavText.cart.label(1)).toBe('Carrito, 1 producto');
    expect(shellNavText.cart.label(2)).toBe('Carrito, 2 productos');
    expect(shellNavText.cart.label(10)).toBe('Carrito, 10 productos');
  });

  it('cuenta los productos, con su nombre accesible, y sigue al carrito', () => {
    flagOn();
    addToCart(A);
    mount(<CartBadge />);
    const link = screen.getByRole('link', { name: shellNavText.cart.label(1) });
    expect(link).toHaveAttribute('href', shellNavText.paths.cart);
    expect(link).toHaveTextContent('1');
    act(() => {
      addToCart(B);
    });
    expect(screen.getByRole('link', { name: shellNavText.cart.label(2) })).toHaveTextContent('2');
    act(() => {
      removeFromCart(A);
      removeFromCart(B);
    });
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('está también en la barra de quien todavía no entra', async () => {
    flagOn();
    addToCart(A);
    mount(<GuestNav />);
    // En la barra el contador se carga aparte, para no pesar en el JavaScript inicial
    expect(await screen.findByRole('link', { name: shellNavText.cart.label(1) })).toBeVisible();
  });
});

describe('el contador va ligero en el JavaScript inicial', () => {
  const read = (file: string) => readFileSync(resolve(import.meta.dirname, file), 'utf8');
  const staticImports = (code: string) =>
    [...code.matchAll(/^import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)].map(
      (match) => match[1],
    );

  it('CartBadge solo importa lo que ya viaja en el inicial', () => {
    expect(staticImports(read('CartBadge.tsx')).sort()).toEqual([
      '@/config/featureFlags',
      '@/features/cart/useCart',
      '@/i18n/lanes/shellNav',
      'lucide-react',
      'react-router',
    ]);
  });

  it('el hook y el almacén no importan zod, la nube ni es-MX', () => {
    for (const file of ['../../features/cart/useCart.ts', '../../data/commerce/cartStore.ts']) {
      for (const source of staticImports(read(file))) {
        expect(source, file).not.toMatch(/zod|supabase|@\/data\/cloud|es-MX|cartCheckout/);
      }
    }
    expect(staticImports(read('../../features/cart/useCart.ts')).sort()).toEqual([
      '@/data/commerce/cartStore',
      'react',
    ]);
  });
});
