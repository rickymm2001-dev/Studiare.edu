// @vitest-environment jsdom
// Mis compras. Lista, estados, forma de pago, enlace a la devolución, carrito con bandera y fallos. Y que lo que el
// alumno dejó a medias, canceló o dejó vencer no sale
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
/** Dos días después de abrir la compra de ejemplo, con su ficha todavía vigente */
const NOW = new Date('2027-01-16T12:00:00Z');
const orders = (list: MyOrder[]) => () => Promise.resolve({ ok: true as const, orders: list });
const noRefunds = () => Promise.resolve({ ok: true as const, refunds: [] });

const renderScreen = (props: MyPurchasesScreenProps = {}) =>
  render(
    <MemoryRouter>
      <MyPurchasesScreen
        loadOrders={orders([order()])}
        loadRefunds={noRefunds}
        cartEnabled={false}
        now={() => NOW}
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
    // Sin compras no hay de qué pedir factura. La política de devoluciones sigue a la mano, una sola vez
    expect(screen.queryByRole('link', { name: text.invoice })).toBeNull();
    expect(screen.getByRole('link', { name: text.refundsPolicy })).toHaveAttribute(
      'href',
      '/devoluciones',
    );
  });

  it('arriba de la lista deja a la vista Pedir factura y la política de devoluciones', async () => {
    renderScreen();
    const list = await screen.findByRole('list', { name: text.listLabel });
    const links = screen.getByRole('navigation', { name: text.linksLabel });
    // La factura se pide en la tarjeta Facturas de Configuración, en Perfil
    expect(within(links).getByRole('link', { name: text.invoice })).toHaveAttribute(
      'href',
      '/configuracion#perfil',
    );
    expect(within(links).getByRole('link', { name: text.refundsPolicy })).toHaveAttribute(
      'href',
      '/devoluciones',
    );
    // Antes de la lista, no al fondo de la pantalla
    expect(links.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole('link', { name: text.refundsPolicy })).toHaveLength(1);
    for (const value of [text.linksLabel, text.invoice]) {
      expect(value).not.toMatch(/[:!¡]/);
    }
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

  it('lo que quedó a medias, se canceló, falló o venció no sale, y lo que cuenta sí', async () => {
    renderScreen({
      loadOrders: orders([
        order({ id: IDS.block1, title: 'Tarjeta a medias', method: 'card' }),
        // La preferencia de Mercado Pago que nadie pagó vence a los 60 minutos
        order({
          id: IDS.block2,
          title: 'Mercado Pago a medias',
          method: 'mercadopago',
          expiresAt: '2027-01-14T13:00:00Z',
        }),
        order({ id: IDS.lesson1, title: 'Cancelada', status: 'canceled' }),
        order({ id: IDS.lesson2, title: 'Vencida', status: 'expired' }),
        order({ id: IDS.subject, title: 'Fallida', status: 'failed', method: 'card' }),
        // En Mercado Pago nadie cierra la compra cuando la ficha vence, así que la fecha manda
        order({
          id: IDS.subjectProduct,
          title: 'Ficha vencida',
          method: 'mercadopago',
          expiresAt: '2027-01-15T12:00:00Z',
        }),
        order({ id: IDS.order, title: 'Ficha de OXXO' }),
        order({ id: IDS.blockProduct, title: 'Ficha de Mercado Pago', method: 'mercadopago' }),
        order({
          id: IDS.lessonProduct,
          title: 'Curso en disputa',
          status: 'disputed',
          method: 'card',
          paidAt: '2027-01-14T12:30:00Z',
        }),
      ]),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    expect(
      within(list)
        .getAllByRole('heading')
        .map((heading) => heading.textContent),
    ).toEqual(['Ficha de OXXO', 'Ficha de Mercado Pago', 'Curso en disputa']);
    expect(within(list).getAllByText(text.status.pending)).toHaveLength(2);
    expect(within(list).getByText(text.status.disputed)).toBeVisible();
    expect(screen.queryByText(text.status.canceled)).toBeNull();
    expect(screen.queryByText(text.status.expired)).toBeNull();
    expect(screen.queryByText(text.status.failed)).toBeNull();
  });

  it('una transferencia SPEI de Stripe sigue a la vista después de su fecha guardada, sin decir una fecha pasada', async () => {
    renderScreen({
      // La transferencia guarda el fin de la sesión, un día después de abrirla, pero su CLABE no vence
      loadOrders: orders([order({ method: 'spei', expiresAt: '2027-01-15T12:00:00Z' })]),
      cartEnabled: true,
      loadCheckouts: () =>
        Promise.resolve({
          ok: true as const,
          checkouts: [
            {
              id: IDS.subject,
              status: 'pending' as const,
              method: 'spei' as const,
              chargedMxn: 1,
              discountMxn: 0,
              itemCount: 1,
              createdAt: '2027-01-14T12:00:00Z',
              paidAt: null,
            },
          ],
        }),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    expect(within(list).getByText(text.status.pending)).toBeVisible();
    expect(within(list).getByText('Transferencia SPEI')).toBeVisible();
    expect(within(list).queryByText(/15 de enero/)).toBeNull();
    const carts = await screen.findByRole('list', { name: text.cartListLabel });
    expect(within(carts).getAllByRole('listitem')).toHaveLength(1);
  });

  it('si solo hay intentos sin terminar, dice que todavía no tienes compras', async () => {
    renderScreen({
      loadOrders: orders([
        order({ method: 'card' }),
        order({ id: IDS.block1, status: 'canceled', method: 'mercadopago' }),
      ]),
    });
    expect(await screen.findByText(text.emptyTitle)).toBeVisible();
    expect(screen.queryByRole('list', { name: text.listLabel })).toBeNull();
  });

  it('en las compras con carrito salen las pagadas y la pendiente que tiene una ficha por pagar', async () => {
    const cart = (id: string, patch: object) => ({
      id,
      status: 'pending' as const,
      method: 'mercadopago' as const,
      chargedMxn: 5,
      discountMxn: 0,
      itemCount: 1,
      createdAt: '2027-01-14T12:00:00Z',
      paidAt: null,
      ...patch,
    });
    renderScreen({
      // La ficha nació con su carrito, en el mismo instante. La de las 9 se quedó a medias
      loadOrders: orders([
        order({ method: 'mercadopago' }),
        order({
          id: IDS.block1,
          method: 'mercadopago',
          createdAt: '2027-01-14T09:00:00Z',
          expiresAt: '2027-01-14T10:00:00Z',
        }),
      ]),
      cartEnabled: true,
      loadCheckouts: () =>
        Promise.resolve({
          ok: true as const,
          checkouts: [
            cart(IDS.subject, { itemCount: 1 }),
            cart(IDS.block1, { itemCount: 2, createdAt: '2027-01-14T09:00:00Z' }),
            cart(IDS.block2, {
              itemCount: 3,
              status: 'canceled',
              createdAt: '2027-01-13T09:00:00Z',
            }),
            cart(IDS.lesson1, {
              itemCount: 4,
              status: 'expired',
              createdAt: '2027-01-12T09:00:00Z',
            }),
            cart(IDS.lesson2, {
              itemCount: 5,
              status: 'paid',
              method: 'card',
              createdAt: '2027-01-11T09:00:00Z',
              paidAt: '2027-01-11T09:01:00Z',
            }),
          ],
        }),
    });
    const carts = await screen.findByRole('list', { name: text.cartListLabel });
    expect(within(carts).getAllByRole('listitem')).toHaveLength(2);
    expect(within(carts).getByText(/^1 curso\./)).toBeVisible();
    expect(within(carts).getByText(/^5 cursos\./)).toBeVisible();
    expect(within(carts).queryByText(text.status.canceled)).toBeNull();
    expect(within(carts).queryByText(text.status.expired)).toBeNull();
  });

  it('si en el carrito solo hay intentos sin terminar, la sección no sale', async () => {
    renderScreen({
      loadOrders: orders([
        order({ status: 'paid', method: 'card', paidAt: '2027-01-14T12:30:00Z' }),
      ]),
      cartEnabled: true,
      loadCheckouts: () =>
        Promise.resolve({
          ok: true as const,
          checkouts: [
            {
              id: IDS.subject,
              status: 'pending' as const,
              method: 'card' as const,
              chargedMxn: 5,
              discountMxn: 0,
              itemCount: 1,
              createdAt: '2027-01-15T12:00:00Z',
              paidAt: null,
            },
          ],
        }),
    });
    await screen.findByRole('list', { name: text.listLabel });
    expect(screen.queryByText(text.cartTitle)).toBeNull();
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
