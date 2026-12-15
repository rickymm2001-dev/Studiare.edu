// @vitest-environment jsdom
// Mis compras. Lista, estados, forma de pago, enlace a la devolución, carrito con bandera y fallos
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { MyOrder } from '@/data/catalog/myCourses';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { MyPurchasesScreen, type MyPurchasesScreenProps } from './MyPurchasesScreen';
import { IDS } from './testFixtures';

afterEach(cleanup);

const text = commerceLaneText.myPurchases;
const order = (patch: Partial<MyOrder> = {}): MyOrder => ({
  id: IDS.order,
  productId: IDS.blockProduct,
  kind: 'block',
  title: 'Bloque uno',
  listPriceMxn: 1,
  creditsAppliedMxn: 0,
  chargedMxn: 1,
  method: 'oxxo',
  status: 'pending',
  createdAt: '2027-01-14T12:00:00Z',
  paidAt: null,
  expiresAt: '2027-01-20T12:00:00Z',
  ...patch,
});
const orders = (list: MyOrder[]) => () => Promise.resolve({ ok: true as const, orders: list });
const noRefunds = () => Promise.resolve({ ok: true as const, refunds: [] });

const renderScreen = (props: MyPurchasesScreenProps = {}) =>
  render(
    <MemoryRouter>
      <MyPurchasesScreen
        loadOrders={orders([order()])}
        loadRefunds={noRefunds}
        cartEnabled={false}
        {...props}
      />
    </MemoryRouter>,
  );

describe('Mis compras', () => {
  it('lista la compra con su estado, forma de pago y monto', async () => {
    renderScreen();
    const list = await screen.findByRole('list', { name: text.listLabel });
    expect(within(list).getByRole('heading', { name: 'Bloque uno' })).toBeVisible();
    expect(within(list).getByText(text.status.pending)).toBeVisible();
    expect(within(list).getByText('OXXO')).toBeVisible();
    expect(within(list).getByText(/\$1\.00/)).toBeVisible();
  });

  it('muestra pagada y devuelta con su texto', async () => {
    renderScreen({
      loadOrders: orders([
        order({ status: 'paid', method: 'card', paidAt: '2027-01-14T12:30:00Z' }),
        order({ id: IDS.block1, status: 'refunded', method: 'spei' }),
      ]),
    });
    expect(await screen.findByText(text.status.paid)).toBeVisible();
    expect(screen.getByText(text.status.refunded)).toBeVisible();
    expect(screen.getByText('Transferencia SPEI')).toBeVisible();
  });

  it('sin compras invita al catálogo', async () => {
    renderScreen({ loadOrders: orders([]) });
    expect(await screen.findByText(text.emptyTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.goToCatalog })).toBeVisible();
  });

  it('un fallo ofrece reintentar', async () => {
    renderScreen({ loadOrders: () => Promise.resolve({ ok: false as const, reason: 'failed' }) });
    expect(await screen.findByText(text.errorTitle)).toBeVisible();
  });

  it('enlaza a la devolución solo si hay una solicitud o se puede pedir', async () => {
    renderScreen({
      loadOrders: orders([order({ status: 'paid' })]),
      loadRefunds: () =>
        Promise.resolve({
          ok: true as const,
          refunds: [
            {
              orderId: IDS.order,
              title: 'Bloque uno',
              chargedMxn: 1,
              paidAt: '2027-01-14T12:30:00Z',
              orderStatus: 'paid',
              requestId: null,
              requestStatus: null,
              resolutionNote: null,
              canRequest: true,
              reason: null,
              deadlineOn: '2027-01-21',
            },
          ],
        }),
    });
    const link = await screen.findAllByRole('link', { name: text.refundAvailable });
    expect(link[0]).toHaveAttribute('href', '#devoluciones');
  });

  it('las compras con carrito salen solo con la bandera prendida', async () => {
    const loadCheckouts = () =>
      Promise.resolve({
        ok: true as const,
        checkouts: [
          {
            id: IDS.subject,
            status: 'paid' as const,
            method: 'card' as const,
            chargedMxn: 5,
            discountMxn: 1,
            itemCount: 2,
            createdAt: '2027-01-14T12:00:00Z',
            paidAt: '2027-01-14T12:01:00Z',
          },
        ],
      });
    const off = renderScreen({ loadCheckouts });
    await screen.findByRole('list', { name: text.listLabel });
    expect(screen.queryByText(text.cartTitle)).toBeNull();
    off.unmount();
    renderScreen({ loadCheckouts, cartEnabled: true });
    expect(await screen.findByText(text.cartTitle)).toBeVisible();
    expect(screen.getByText(/2 cursos/)).toBeVisible();
  });

  it('una compra con Mercado Pago dice Mercado Pago como forma de pago, en la lista y en el carrito', async () => {
    renderScreen({
      loadOrders: orders([order({ method: 'mercadopago' })]),
      cartEnabled: true,
      loadCheckouts: () =>
        Promise.resolve({
          ok: true as const,
          checkouts: [
            {
              id: IDS.subject,
              status: 'pending' as const,
              method: 'mercadopago' as const,
              chargedMxn: 5,
              discountMxn: 0,
              itemCount: 1,
              createdAt: '2027-01-14T12:00:00Z',
              paidAt: null,
            },
          ],
        }),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    expect(within(list).getByText('Mercado Pago')).toBeVisible();
    const carts = await screen.findByRole('list', { name: text.cartListLabel });
    expect(within(carts).getByText(/Mercado Pago/)).toBeVisible();
    expect(screen.queryByText(text.noMethod)).toBeNull();
  });

  it('si la función del carrito falla no se avisa nada', async () => {
    renderScreen({
      cartEnabled: true,
      loadCheckouts: () => Promise.resolve({ ok: false as const, reason: 'failed' as const }),
    });
    await screen.findByRole('list', { name: text.listLabel });
    expect(screen.queryByText(text.cartTitle)).toBeNull();
  });
});
