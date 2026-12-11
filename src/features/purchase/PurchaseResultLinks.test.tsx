// @vitest-environment jsdom
// A dónde llevan los botones de la pantalla de resultado. Pagada y con acceso, a Mis cursos. Vencida, a la tienda
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { OrderStatus, OrderStatusResult } from '@/data/commerce/courseCheckout';
import { t } from '@/i18n/es-MX';
import { PurchaseResultView } from './PurchaseResultScreen';

afterEach(cleanup);

const ORDER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const orderWith = (patch: Partial<OrderStatus>): OrderStatusResult => ({
  ok: true,
  order: {
    id: ORDER,
    status: 'paid',
    method: 'card',
    title: 'Curso de prueba',
    chargedMxn: 1,
    paidAt: null,
    expiresAt: null,
    hasAccess: true,
    ...patch,
  },
});

const renderResult = (result: OrderStatusResult) =>
  render(
    <MemoryRouter>
      <PurchaseResultView orderId={ORDER} load={() => Promise.resolve(result)} />
    </MemoryRouter>,
  );

describe('enlaces de la pantalla de resultado', () => {
  it('pagada y con acceso lleva a Mis cursos', async () => {
    renderResult(orderWith({}));
    const link = await screen.findByRole('link', { name: t.lanes.commerce.result.goToCourses });
    expect(link).toHaveAttribute('href', '/mis-cursos');
  });

  it('pagada sin acceso todavía no ofrece el enlace', async () => {
    renderResult(orderWith({ hasAccess: false }));
    await screen.findByText(t.lanes.commerce.result.paidWaitingAccess);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('vencida lleva a la tienda para comprar de nuevo', async () => {
    renderResult(orderWith({ status: 'expired', hasAccess: false }));
    const link = await screen.findByRole('link', { name: t.lanes.commerce.result.tryAgain });
    expect(link).toHaveAttribute('href', '/cursos');
  });
});
