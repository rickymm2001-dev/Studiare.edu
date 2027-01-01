// @vitest-environment jsdom
// La ficha de un pago en espera en la pantalla de resultado. Con enlace guardado sale el botón. Sin él se dice dónde
// están los datos, sin prometer una ficha que la app no tiene
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  hasHostedInstructions,
  instructionsOfOrders,
  type PaymentInstructions,
  type PaymentInstructionsResult,
} from '@/data/catalog/paymentInstructions';
import type { OrderStatusResult } from '@/data/commerce/courseCheckout';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { PendingSlip } from './PaymentSlipLink';
import { PurchaseResultView } from './PurchaseResultScreen';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const text = commerceLaneText.result;
const ORDER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const OTHER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e60';
const slip = (patch: Partial<PaymentInstructions> = {}): PaymentInstructions => ({
  orderId: ORDER,
  kind: 'oxxo',
  url: 'https://payments.stripe.com/oxxo/voucher/prueba',
  expiresAt: null,
  ...patch,
});
const found = (list: PaymentInstructions[]): PaymentInstructionsResult => ({
  ok: true,
  instructions: list,
});
const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe('la ficha de una compra', () => {
  it('solo OXXO y SPEI tienen una ficha que abrir', () => {
    expect(hasHostedInstructions('oxxo')).toBe(true);
    expect(hasHostedInstructions('spei')).toBe(true);
    expect(hasHostedInstructions('card')).toBe(false);
    expect(hasHostedInstructions('mercadopago')).toBe(false);
    expect(hasHostedInstructions(null)).toBe(false);
  });

  it('de una compra con varias órdenes sale la primera que tenga enlace, o ninguna', () => {
    const list = [slip({ orderId: OTHER, kind: 'spei' })];
    expect(instructionsOfOrders(list, [ORDER, OTHER])?.orderId).toBe(OTHER);
    expect(instructionsOfOrders(list, [ORDER])).toBeNull();
    expect(instructionsOfOrders([], [ORDER, OTHER])).toBeNull();
  });
});

describe('PendingSlip', () => {
  const mount = (
    load: () => Promise<PaymentInstructionsResult>,
    retryMs: readonly number[] = [1000],
  ) =>
    render(
      <MemoryRouter>
        <PendingSlip orderIds={[ORDER]} load={load} retryMs={retryMs} />
      </MemoryRouter>,
    );

  it.each([
    ['oxxo', text.openSlip.oxxo],
    ['spei', text.openSlip.spei],
  ] as const)('con el enlace de %s, el botón lo abre en otra pestaña', async (kind, label) => {
    mount(() => Promise.resolve(found([slip({ kind })])));
    const link = await screen.findByRole('link', { name: new RegExp(label) });
    expect(link).toHaveAttribute('href', 'https://payments.stripe.com/oxxo/voucher/prueba');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    // Quien usa lector de pantalla sabe que sale de la app
    expect(link).toHaveTextContent(text.slipNewTab);
    expect(screen.queryByText(new RegExp(text.noSlip))).toBeNull();
  });

  it('sin enlace dice dónde están los datos, sin botón de ficha', async () => {
    mount(() => Promise.resolve(found([slip({ orderId: OTHER })])), []);
    const where = await screen.findByText(new RegExp(text.noSlip));
    expect(where).toBeVisible();
    // Primero lo que ya vio al pagar. El correo lo manda la pasarela y puede no llegar, así que no va solo
    expect(where).toHaveTextContent(/viste al terminar tu compra.*correo/);
    expect(screen.queryByRole('link', { name: new RegExp(text.openSlip.oxxo) })).toBeNull();
  });

  it('si el enlace llega unos segundos después, el texto se cambia por el botón', async () => {
    vi.useFakeTimers();
    const load = vi
      .fn<() => Promise<PaymentInstructionsResult>>()
      .mockResolvedValueOnce(found([]))
      .mockResolvedValue(found([slip()]));
    mount(load, [1000, 1000]);
    await tick(0);
    expect(screen.getByText(new RegExp(text.noSlip))).toBeVisible();
    await tick(1000);
    expect(screen.getByRole('link', { name: new RegExp(text.openSlip.oxxo) })).toBeVisible();
    expect(screen.queryByText(new RegExp(text.noSlip))).toBeNull();
    // Con el enlace en la mano ya no vuelve a preguntar
    await tick(5000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('un fallo de la lectura no rompe la pantalla y deja de preguntar al acabarse los intentos', async () => {
    vi.useFakeTimers();
    const load = vi
      .fn<() => Promise<PaymentInstructionsResult>>()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValue({ ok: false, reason: 'failed' });
    mount(load, [1000]);
    await tick(0);
    expect(screen.getByText(new RegExp(text.noSlip))).toBeVisible();
    await tick(10_000);
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByText(new RegExp(text.noSlip))).toBeVisible();
  });
});

describe('la ficha en el resultado de una compra de un curso', () => {
  const order = (method: 'oxxo' | 'spei' | 'card' | 'mercadopago'): OrderStatusResult => ({
    ok: true,
    order: {
      id: ORDER,
      status: 'pending',
      method,
      title: 'Curso de prueba',
      chargedMxn: 1,
      paidAt: null,
      expiresAt: null,
      hasAccess: false,
    },
  });
  const open = (
    method: 'oxxo' | 'spei' | 'card' | 'mercadopago',
    loadInstructions: () => Promise<PaymentInstructionsResult>,
    extra: { demo?: boolean; canceled?: boolean } = {},
  ) =>
    render(
      <MemoryRouter>
        <PurchaseResultView
          orderId={ORDER}
          load={() => Promise.resolve(order(method))}
          loadInstructions={loadInstructions}
          intervalMs={60_000}
          {...extra}
        />
      </MemoryRouter>,
    );

  it('en espera con OXXO ofrece abrir la ficha de esa orden', async () => {
    open('oxxo', () => Promise.resolve(found([slip()])));
    expect(await screen.findByText(text.pendingOxxo)).toBeVisible();
    expect(
      await screen.findByRole('link', { name: new RegExp(text.openSlip.oxxo) }),
    ).toHaveAttribute('href', 'https://payments.stripe.com/oxxo/voucher/prueba');
  });

  it('con tarjeta, con Mercado Pago, cancelada o en la demostración no pide la ficha', async () => {
    const load = vi.fn(() => Promise.resolve(found([slip()])));
    for (const [method, extra, title] of [
      ['card', {}, text.pendingTitle],
      ['mercadopago', {}, text.pendingTitle],
      ['oxxo', { canceled: true }, text.canceledTitle],
      ['oxxo', { demo: true }, text.pendingTitle],
    ] as const) {
      const view = open(method, load, extra);
      await screen.findByText(title);
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.queryByRole('link', { name: new RegExp(text.openSlip.oxxo) })).toBeNull();
      view.unmount();
    }
    expect(load).not.toHaveBeenCalled();
  });
});
