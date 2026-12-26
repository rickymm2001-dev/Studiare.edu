// @vitest-environment jsdom
// El botón de agregar al carrito de la ficha de un curso, y su lugar junto a la compra directa
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BuyPanel } from '@/features/catalog/BuyPanel';
import { addToCart, CART_MAX_LINES, readCart, resetCartMemory } from '@/data/commerce/cartStore';
import { t } from '@/i18n/es-MX';
import { AddToCartButton } from './AddToCartButton';
import { A, B } from './cartTestKit';

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  resetCartMemory();
});

const copy = t.lanes.cart.add;
const mount = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('AddToCartButton', () => {
  it('agrega el curso, avisa y cambia a Ver carrito con el foco en el enlace', () => {
    mount(<AddToCartButton productId={A} title="Anatomía del tórax" />);
    fireEvent.click(screen.getByRole('button', { name: copy.add }));
    expect(readCart()).toEqual([A]);
    const link = screen.getByRole('link', { name: copy.inCart });
    expect(link).toHaveAttribute('href', t.lanes.cart.paths.cart);
    expect(link).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent(copy.added('Anatomía del tórax'));
    expect(screen.queryByRole('button', { name: copy.add })).toBeNull();
  });

  it('un curso que ya está en el carrito sale como Ver carrito desde el principio', () => {
    addToCart(A);
    mount(<AddToCartButton productId={A} title="Anatomía del tórax" />);
    expect(screen.getByRole('link', { name: copy.inCart })).toBeVisible();
  });

  it('ya en el carrito dice En tu carrito, y Quitar lo saca, avisa y regresa el foco a Agregar', () => {
    addToCart(A);
    addToCart(B);
    mount(<AddToCartButton productId={A} title="Anatomía del tórax" />);
    expect(screen.getByText(copy.listed)).toBeVisible();
    fireEvent.click(
      screen.getByRole('button', {
        name: t.lanes.cart.screen.removeLabel('Anatomía del tórax'),
      }),
    );
    // Solo sale este curso. Lo demás del carrito se queda
    expect(readCart()).toEqual([B]);
    expect(screen.getByRole('button', { name: copy.add })).toHaveFocus();
    expect(screen.queryByText(copy.listed)).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(
      t.lanes.cart.screen.removed('Anatomía del tórax'),
    );
  });

  it('cambia a Ver carrito si el carrito se llena desde otra parte', () => {
    mount(<AddToCartButton productId={A} title="Anatomía del tórax" />);
    expect(screen.getByRole('button', { name: copy.add })).toBeVisible();
    act(() => {
      addToCart(A);
    });
    expect(screen.getByRole('link', { name: copy.inCart })).toBeVisible();
  });

  it('con el carrito lleno dice por qué no agrega', () => {
    for (let n = 1; n <= CART_MAX_LINES; n += 1) {
      addToCart(`00000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
    }
    mount(<AddToCartButton productId={B} title="Fisiología renal" />);
    fireEvent.click(screen.getByRole('button', { name: copy.add }));
    expect(screen.getByRole('alert')).toHaveTextContent(copy.full(CART_MAX_LINES));
    expect(readCart()).toHaveLength(CART_MAX_LINES);
  });
});

describe('BuyPanel con el carrito', () => {
  const panel = {
    productId: A,
    title: 'Anatomía del tórax',
    priceMxn: 120,
    returnTo: '/cursos/materia/bloque',
    mercadoPago: true,
  };

  it('con la bandera prendida pone Agregar al carrito junto a la compra directa', () => {
    mount(<BuyPanel {...panel} cartEnabled />);
    expect(screen.getByRole('button', { name: t.lanes.commerce.purchase.submit })).toBeVisible();
    expect(screen.getByRole('button', { name: copy.add })).toBeVisible();
  });

  it('con la bandera apagada la ficha queda como estaba', () => {
    mount(<BuyPanel {...panel} cartEnabled={false} />);
    expect(screen.getByRole('button', { name: t.lanes.commerce.purchase.submit })).toBeVisible();
    expect(screen.queryByRole('button', { name: copy.add })).toBeNull();
  });

  it('sin precio no se ofrece agregar', () => {
    mount(<BuyPanel {...panel} priceMxn={null} cartEnabled />);
    expect(screen.queryByRole('button', { name: copy.add })).toBeNull();
  });
});
