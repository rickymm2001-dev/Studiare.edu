// @vitest-environment jsdom
// Las marcas de Puedes pagar con. Cada una sale solo con su bandera, también para quien no ha entrado
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addToCart, resetCartMemory } from '@/data/commerce/cartStore';
import { cartLaneText } from '@/i18n/lanes/cart';
import { CartScreen } from './CartScreen';
import { A } from './cartTestKit';

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetCartMemory();
});

const marks = () => screen.queryAllByRole('img').map((mark) => mark.getAttribute('aria-label'));

async function visit(mercadoPago: boolean, wallets: boolean, payable = true) {
  addToCart(A);
  render(
    <MemoryRouter>
      <CartScreen
        enabled={() => true}
        signedOut
        mercadoPago={() => mercadoPago}
        wallets={() => wallets}
        // La billetera solo cobra con su llave o con la página de Stripe
        stripeHosted={() => payable}
        walletKey={() => null}
        loadCatalog={() => Promise.resolve({ ok: false, reason: 'failed' })}
      />
    </MemoryRouter>,
  );
  return screen.findByRole('complementary', { name: cartLaneText.screen.summaryLabel });
}

describe('las marcas de pago para quien no ha entrado', () => {
  it('con todo encendido salen las tres junto al botón de entrar', async () => {
    const summary = await visit(true, true);
    const list = within(summary).getByRole('list', { name: cartLaneText.pay.acceptedLabel });
    expect(within(list).getAllByRole('img')).toHaveLength(3);
    expect(marks()).toEqual(['Mercado Pago', 'Apple Pay', 'Google Pay']);
    expect(within(summary).getByRole('link', { name: cartLaneText.guest.signIn })).toBeVisible();
  });

  it('con una sola bandera sale solo lo suyo', async () => {
    await visit(true, false);
    expect(marks()).toEqual(['Mercado Pago']);
    cleanup();
    await visit(false, true);
    expect(marks()).toEqual(['Apple Pay', 'Google Pay']);
  });

  it('Apple Pay y Google Pay con bandera pero sin con qué cobrarse tampoco salen', async () => {
    await visit(true, true, false);
    expect(marks()).toEqual(['Mercado Pago']);
  });

  it('con todo apagado no sale ni el renglón', async () => {
    await visit(false, false);
    expect(marks()).toEqual([]);
    expect(screen.queryByText(cartLaneText.pay.acceptedLabel)).toBeNull();
  });
});
