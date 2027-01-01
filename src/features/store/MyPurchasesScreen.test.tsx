// @vitest-environment jsdom
// Mis compras. Una sola lista con lo que se compró, estados, forma de pago, enlace a la devolución, las compras con
// carrito dentro de la misma lista y sin repetirse, el detalle listo para imprimir y los fallos. Y que lo que el alumno
// dejó a medias, canceló o dejó vencer no sale. Los montos son valores de prueba, no precios de ningún producto
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyOrder } from '@/data/catalog/myCourses';
import { readCart, resetCartMemory } from '@/data/commerce/cartStore';
import type { MyCourseRefund } from '@/data/catalog/courseRefunds';
import type { MyCheckout } from '@/data/commerce/myCheckouts';
import type { PaymentWallet } from '@/data/commerce/myPurchaseWallets';
import { discardState, rememberVoucherDiscard } from '@/data/commerce/voucherDiscard';
import { cartLaneText } from '@/i18n/lanes/cart';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { MyPurchasesScreen, type MyPurchasesScreenProps } from './MyPurchasesScreen';
import { IDS } from './testFixtures';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  resetCartMemory();
});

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
/** Una compra con carrito, por omisión nacida en el mismo instante que la orden de ejemplo */
const cart = (patch: Partial<MyCheckout> = {}): MyCheckout => ({
  id: IDS.subject,
  status: 'pending',
  method: 'mercadopago',
  chargedMxn: 5,
  discountMxn: 0,
  itemCount: 1,
  createdAt: '2027-01-14T12:00:00Z',
  paidAt: null,
  ...patch,
});
const checkouts = (list: MyCheckout[]) => () =>
  Promise.resolve({ ok: true as const, checkouts: list });
const noWallets = () => Promise.resolve({ ok: true as const, wallets: new Map() });
const withWallets = (entries: [string, PaymentWallet][]) => () =>
  Promise.resolve({ ok: true as const, wallets: new Map(entries) });

const renderScreen = (props: MyPurchasesScreenProps = {}) =>
  render(
    <MemoryRouter>
      <MyPurchasesScreen
        loadOrders={orders([order()])}
        loadRefunds={noRefunds}
        loadPurchaseWallets={noWallets}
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
    expect(within(list).getByText(/1 MXN/)).toBeVisible();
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

  it('lo pagado con Apple Pay o Google Pay lo dice en lugar de Tarjeta, en la lista y en el detalle', async () => {
    renderScreen({
      loadOrders: orders([
        order({ status: 'paid', method: 'card', paidAt: '2027-01-14T12:30:00Z' }),
        order({
          id: IDS.block1,
          title: 'Bloque dos',
          status: 'paid',
          method: 'card',
          paidAt: '2027-01-14T12:30:00Z',
        }),
        order({
          id: IDS.block2,
          title: 'Bloque tres',
          status: 'paid',
          method: 'card',
          paidAt: '2027-01-14T12:30:00Z',
        }),
      ]),
      loadPurchaseWallets: withWallets([
        [IDS.order, 'apple_pay'],
        [IDS.block1, 'google_pay'],
      ]),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    const card = (title: string) =>
      within(list).getByRole('heading', { name: title }).closest('li') as HTMLElement;
    const methods = commerceLaneText.purchase.methods;
    expect(within(card('Bloque uno')).getByText(methods.applePay.label)).toBeVisible();
    expect(within(card('Bloque dos')).getByText(methods.googlePay.label)).toBeVisible();
    expect(within(card('Bloque tres')).getByText(methods.card.label)).toBeVisible();
    expect(within(card('Bloque uno')).queryByText(methods.card.label)).toBeNull();
    fireEvent.click(
      within(card('Bloque uno')).getByRole('button', { name: text.seeDetailFor('Bloque uno') }),
    );
    const detail = await screen.findByRole('dialog', { name: text.detail.title });
    expect(within(detail).getByText(methods.applePay.label)).toBeVisible();
  });

  it('si no se puede leer la billetera, lo pagado con tarjeta dice Tarjeta y la lista sale igual', async () => {
    renderScreen({
      loadOrders: orders([
        order({ status: 'paid', method: 'card', paidAt: '2027-01-14T12:30:00Z' }),
      ]),
      loadPurchaseWallets: () => Promise.resolve({ ok: false as const, reason: 'failed' as const }),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    expect(within(list).getByText(commerceLaneText.purchase.methods.card.label)).toBeVisible();
  });

  it('una compra cubierta con créditos dice que se pagó con ellos y no con una tarjeta', async () => {
    renderScreen({
      loadOrders: orders([
        order({
          status: 'paid',
          method: 'card',
          creditsAppliedMxn: 1,
          chargedMxn: 0,
          paidAt: '2027-01-14T12:30:00Z',
        }),
      ]),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    expect(within(list).getByText(text.creditsMethod)).toBeVisible();
    expect(within(list).getByText(/^0 MXN/)).toBeVisible();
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
    // La factura se pide en la tarjeta Facturas de Configuración, y el enlace lleva a esa tarjeta, no al inicio de Perfil
    expect(within(links).getByRole('link', { name: text.invoice })).toHaveAttribute(
      'href',
      '/configuracion#facturas',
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

  const refund = (patch: Partial<MyCourseRefund> = {}): MyCourseRefund => ({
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
    ...patch,
  });
  const refunds = (list: MyCourseRefund[]) => () =>
    Promise.resolve({ ok: true as const, refunds: list });

  it('los botones y enlaces del renglón miden 44 px con el dedo y solo se encogen en computadora', async () => {
    renderScreen({
      loadOrders: orders([
        order({ status: 'paid' }),
        order({ id: IDS.block1, title: 'Bloque dos', createdAt: '2027-01-13T12:00:00Z' }),
      ]),
      loadRefunds: refunds([refund()]),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    // En la pagada el botón es Ver detalle. En la que espera, ver ese pago, y el detalle va de enlace
    for (const button of [
      within(list).getByRole('button', { name: text.seeDetailFor('Bloque uno') }),
      within(list).getByRole('link', { name: commerceLaneText.purchase.waitingVoucher.follow }),
    ]) {
      expect(button).toHaveClass('max-lg:min-h-touch');
      expect(button.className).not.toMatch(/(^|\s)sm:min-h/);
    }
    for (const link of [
      await within(list).findByRole('button', { name: text.refundAvailable }),
      within(list).getByRole('button', { name: text.seeDetailFor('Bloque dos') }),
    ]) {
      expect(link).toHaveClass('min-h-touch', 'lg:@[44rem]:min-h-8');
      expect(link).not.toHaveClass('@[44rem]:min-h-8');
    }
    expect(screen.getByRole('link', { name: text.invoice }).className).not.toMatch(
      /(^|\s)sm:min-h/,
    );
  });

  it('el renglón dice cuándo se pagó si fue otro día, y hasta cuándo se pide la devolución', async () => {
    renderScreen({
      loadOrders: orders([
        order({ status: 'paid', paidAt: '2027-01-16T12:00:00Z' }),
        order({
          id: IDS.block1,
          title: 'Bloque dos',
          status: 'paid',
          createdAt: '2027-01-13T12:00:00Z',
          paidAt: '2027-01-13T12:01:00Z',
        }),
      ]),
      loadRefunds: refunds([refund()]),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    const row = (title: string) =>
      within(list).getByRole('heading', { name: title }).closest('li') as HTMLElement;
    expect(within(row('Bloque uno')).getByText(text.paidOn('16 de enero de 2027'))).toBeVisible();
    expect(
      await within(row('Bloque uno')).findByText(
        commerceLaneText.refunds.deadline('21 de enero de 2027'),
      ),
    ).toBeVisible();
    // El mismo día no se repite, y sin devolución por pedir no se dice ningún plazo
    expect(row('Bloque dos')).not.toHaveTextContent(text.paidOn(''));
    expect(row('Bloque dos')).not.toHaveTextContent(/devolución/);
    // Los nombres de las compras son h3 y cuelgan de su propio h2
    expect(screen.getByRole('heading', { level: 2, name: text.listLabel })).toBeInTheDocument();
  });

  const refundsTitle = commerceLaneText.refunds.title;

  it('lo que el renglón ya dice de la devolución no se repite abajo', async () => {
    renderScreen({
      loadOrders: orders([
        order({ status: 'paid' }),
        order({ id: IDS.block1, title: 'Bloque dos', status: 'paid' }),
      ]),
      loadRefunds: refunds([
        refund(),
        refund({
          orderId: IDS.block1,
          title: 'Bloque dos',
          canRequest: false,
          requestId: 'r',
          requestStatus: 'requested',
        }),
      ]),
    });
    expect(await screen.findAllByText(commerceLaneText.refunds.status.requested)).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: text.refundAvailable })).toHaveLength(1);
    expect(screen.queryByRole('link', { name: text.refundRequested })).toBeNull();
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: refundsTitle })).toBeNull();
    });
  });

  it('con una solicitud rechazada el renglón lleva a la sección, que dice el motivo', async () => {
    renderScreen({
      loadOrders: orders([order({ status: 'paid' })]),
      loadRefunds: refunds([
        refund({
          canRequest: false,
          requestId: 'r',
          requestStatus: 'rejected',
          resolutionNote: 'Ya viste más del límite',
        }),
      ]),
    });
    const link = await screen.findByRole('link', { name: text.refundRequested });
    expect(link).toHaveAttribute('href', '#devoluciones');
    expect(screen.getByRole('heading', { name: refundsTitle })).toHaveAttribute(
      'id',
      'devoluciones',
    );
    expect(
      screen.getByText(commerceLaneText.refunds.rejectedWhy('Ya viste más del límite')),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: text.refundAvailable })).toBeNull();
  });

  it('la devolución que se puede pedir se pide desde el renglón, en su cajón', async () => {
    const loadRefunds = vi.fn(refunds([refund()]));
    const requestRefund = vi.fn(() => Promise.resolve({ ok: true as const }));
    renderScreen({
      loadOrders: orders([order({ status: 'paid' })]),
      loadRefunds,
      requestRefund,
    });
    const buttons = await screen.findAllByRole('button', { name: text.refundAvailable });
    expect(buttons[0]?.closest('li')).toHaveTextContent('Bloque uno');
    fireEvent.click(buttons[0] as HTMLElement);
    const form = screen.getByRole('form', { name: commerceLaneText.refunds.confirmTitle });
    fireEvent.change(within(form).getByRole('textbox'), {
      target: { value: 'Compré la unidad equivocada' },
    });
    // Sin confirmar no se pide nada
    expect(requestRefund).not.toHaveBeenCalled();
    fireEvent.click(within(form).getByRole('button', { name: commerceLaneText.refunds.send }));
    expect(await screen.findByText(commerceLaneText.refunds.sent)).toBeVisible();
    expect(requestRefund).toHaveBeenCalledTimes(1);
    expect(requestRefund).toHaveBeenCalledWith(IDS.order, 'Compré la unidad equivocada');
    // Se cierra el cajón y lo que dice cada parte se vuelve a leer del servidor
    expect(screen.queryByRole('dialog')).toBeNull();
    // El botón que abrió el cajón ya no está, así que el foco va al aviso y no se pierde
    await waitFor(() => {
      expect(screen.getByText(commerceLaneText.refunds.sent)).toHaveFocus();
    });
    expect(loadRefunds.mock.calls.length).toBeGreaterThan(2);
  });

  it('al cancelar la devolución el foco regresa al botón que abrió el cajón, y el aviso sigue vacío', async () => {
    renderScreen({
      loadOrders: orders([order({ status: 'paid' })]),
      loadRefunds: refunds([refund()]),
    });
    const [ask] = await screen.findAllByRole('button', { name: text.refundAvailable });
    // La región viva existe desde antes, para que el lector de pantalla diga el texto cuando llega
    const notice = screen.getAllByRole('status')[0];
    expect(notice).toBeEmptyDOMElement();
    ask?.focus();
    fireEvent.click(ask as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: commerceLaneText.refunds.cancel }));
    await waitFor(() => {
      expect(ask).toHaveFocus();
    });
    expect(notice).toBeEmptyDOMElement();
  });

  it('una compra con carrito sale en la misma lista, una sola vez y con lo que trae', async () => {
    // La compra con carrito y sus órdenes nacen en el mismo instante
    const at = '2027-01-15T09:00:00Z';
    const loadOrders = orders([
      order({ status: 'paid', method: 'card', paidAt: '2027-01-14T12:30:00Z' }),
      order({
        id: IDS.block1,
        kind: 'lesson',
        title: 'Clase del carrito',
        status: 'paid',
        method: 'card',
        createdAt: at,
        paidAt: '2027-01-15T09:01:00Z',
        chargedMxn: 2,
      }),
      order({
        id: IDS.block2,
        kind: 'subject',
        title: 'Curso del carrito',
        status: 'paid',
        method: 'card',
        createdAt: at,
        paidAt: '2027-01-15T09:01:00Z',
        chargedMxn: 3,
      }),
    ]);
    const loadCheckouts = checkouts([
      cart({
        status: 'paid',
        method: 'card',
        chargedMxn: 5,
        discountMxn: 1,
        itemCount: 2,
        createdAt: at,
        paidAt: '2027-01-15T09:01:00Z',
      }),
    ]);
    renderScreen({ loadOrders, loadCheckouts, cartEnabled: true });
    const list = await screen.findByRole('list', { name: text.listLabel });
    // Dos compras y no cuatro. La del carrito va primero por ser la más nueva
    expect(
      within(list)
        .getAllByRole('heading')
        .map((heading) => heading.textContent),
    ).toEqual(['Clase del carrito y Curso del carrito', 'Bloque uno']);
    const items = within(list).getByRole('list', {
      name: text.itemsLabel('Clase del carrito y Curso del carrito'),
    });
    expect(
      within(items)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['ClaseClase del carrito', 'CursoCurso del carrito']);
    // El monto es el de la compra completa
    expect(within(list).getByText(/5 MXN/)).toBeVisible();
    // Ya no hay una lista aparte de compras con carrito
    expect(screen.getAllByRole('list', { name: text.listLabel })).toHaveLength(1);
    expect(screen.queryByText('Compras con carrito')).toBeNull();
  });

  it('con la bandera del carrito apagada no se piden los carritos y cada orden sale suelta', async () => {
    const loadCheckouts = vi.fn(checkouts([cart({ status: 'paid' })]));
    renderScreen({ loadCheckouts });
    const list = await screen.findByRole('list', { name: text.listLabel });
    expect(within(list).getAllByRole('heading')).toHaveLength(1);
    expect(loadCheckouts).not.toHaveBeenCalled();
  });

  it('una compra suelta dice si era una clase, una unidad o un curso', async () => {
    renderScreen({
      loadOrders: orders([
        order({ status: 'paid', kind: 'subject', title: 'Curso completo' }),
        order({
          id: IDS.block1,
          status: 'paid',
          kind: 'lesson',
          title: 'Una clase',
          createdAt: '2027-01-13T12:00:00Z',
        }),
      ]),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    const [first, second] = within(list).getAllByRole('listitem');
    expect(first).toHaveTextContent('Curso completo');
    expect(first).toHaveTextContent(text.kinds.subject);
    expect(second).toHaveTextContent(text.kinds.lesson);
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
    // La orden y su carrito son la misma compra, y sale una sola vez
    expect(within(list).getAllByRole('heading')).toHaveLength(1);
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

  it('de las compras con carrito salen las pagadas y la pendiente que tiene una ficha por pagar', async () => {
    renderScreen({
      // La ficha nació con su carrito, en el mismo instante. La de las 9 se quedó a medias
      loadOrders: orders([
        order({ method: 'mercadopago', title: 'Con ficha' }),
        order({
          id: IDS.block1,
          title: 'A medias',
          method: 'mercadopago',
          createdAt: '2027-01-14T09:00:00Z',
          expiresAt: '2027-01-14T10:00:00Z',
        }),
      ]),
      cartEnabled: true,
      loadCheckouts: checkouts([
        cart({ id: IDS.subject, itemCount: 1 }),
        cart({ id: IDS.block1, itemCount: 2, createdAt: '2027-01-14T09:00:00Z' }),
        cart({
          id: IDS.block2,
          itemCount: 3,
          status: 'canceled',
          createdAt: '2027-01-13T09:00:00Z',
        }),
        cart({
          id: IDS.lesson1,
          itemCount: 4,
          status: 'expired',
          createdAt: '2027-01-12T09:00:00Z',
        }),
        // Pagada y sin órdenes encontradas. Sale con lo que dice el carrito
        cart({
          id: IDS.lesson2,
          itemCount: 5,
          status: 'paid',
          method: 'card',
          createdAt: '2027-01-11T09:00:00Z',
          paidAt: '2027-01-11T09:01:00Z',
        }),
      ]),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    expect(
      within(list)
        .getAllByRole('heading')
        .map((heading) => heading.textContent),
    ).toEqual(['Con ficha', text.cartItems(5)]);
    expect(within(list).queryByText(text.status.canceled)).toBeNull();
    expect(within(list).queryByText(text.status.expired)).toBeNull();
  });

  it('si en el carrito solo hay intentos sin terminar, no agregan nada a la lista', async () => {
    renderScreen({
      loadOrders: orders([
        order({ status: 'paid', method: 'card', paidAt: '2027-01-14T12:30:00Z' }),
      ]),
      cartEnabled: true,
      loadCheckouts: checkouts([
        cart({ status: 'pending', method: 'card', createdAt: '2027-01-15T12:00:00Z' }),
      ]),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    expect(within(list).getAllByRole('heading')).toHaveLength(1);
    expect(within(list).queryByText(text.status.pending)).toBeNull();
  });

  it('una compra con Mercado Pago dice Mercado Pago como forma de pago, también dentro de un carrito', async () => {
    renderScreen({
      loadOrders: orders([order({ method: 'mercadopago' })]),
      cartEnabled: true,
      loadCheckouts: checkouts([cart({ method: 'mercadopago' })]),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    expect(within(list).getByText('Mercado Pago')).toBeVisible();
    expect(within(list).getAllByRole('heading')).toHaveLength(1);
    expect(screen.queryByText(text.noMethod)).toBeNull();
  });

  it('si la función del carrito falla no se avisa nada', async () => {
    renderScreen({
      cartEnabled: true,
      loadCheckouts: () => Promise.resolve({ ok: false as const, reason: 'failed' as const }),
    });
    const list = await screen.findByRole('list', { name: text.listLabel });
    // Las órdenes salen igual, sueltas
    expect(within(list).getByRole('heading', { name: 'Bloque uno' })).toBeVisible();
    cleanup();
    renderScreen({ cartEnabled: true, loadCheckouts: () => Promise.reject(new Error('sin red')) });
    expect(
      within(await screen.findByRole('list', { name: text.listLabel })).getByRole('heading', {
        name: 'Bloque uno',
      }),
    ).toBeVisible();
  });
});

describe('Mis compras, qué hacer con una compra pendiente', () => {
  const waitingText = commerceLaneText.purchase.waitingVoucher;
  const resultPath = commerceLaneText.paths.purchaseResult;
  const pendingCart: MyPurchasesScreenProps = {
    loadOrders: orders([order({ method: 'mercadopago' })]),
    loadCheckouts: checkouts([cart()]),
    cartEnabled: true,
  };
  function CartProbe() {
    return <p data-testid="estado">{JSON.stringify(useLocation().state)}</p>;
  }

  it('lleva a ver cómo va ese pago, venga del carrito o suelta', async () => {
    renderScreen(pendingCart);
    expect(await screen.findByRole('link', { name: waitingText.follow })).toHaveAttribute(
      'href',
      `${resultPath}?carrito=${IDS.subject}`,
    );
    cleanup();
    renderScreen();
    expect(await screen.findByRole('link', { name: waitingText.follow })).toHaveAttribute(
      'href',
      `${resultPath}?orden=${IDS.order}`,
    );
  });

  it('una compra pagada no ofrece seguir el pago ni cancelarla', async () => {
    rememberVoucherDiscard();
    renderScreen({ loadOrders: orders([order({ status: 'paid', method: 'card' })]) });
    expect(await screen.findByRole('list', { name: text.listLabel })).toBeVisible();
    expect(screen.queryByRole('link', { name: waitingText.follow })).toBeNull();
    expect(screen.queryByRole('button', { name: waitingText.discard })).toBeNull();
  });

  it('si el servidor no ha demostrado que sabe cancelar, no se ofrece', async () => {
    renderScreen(pendingCart);
    expect(await screen.findByRole('list', { name: text.listLabel })).toBeVisible();
    expect(screen.queryByRole('button', { name: waitingText.discard })).toBeNull();
    expect(screen.queryByText(waitingText.paidAlready)).toBeNull();
  });

  it('si ya sabe, regresa lo comprado al carrito y lleva al aviso que la cancela', async () => {
    rememberVoucherDiscard();
    render(
      <MemoryRouter initialEntries={['/compras']}>
        <Routes>
          <Route
            path="/compras"
            element={<MyPurchasesScreen loadRefunds={noRefunds} now={() => NOW} {...pendingCart} />}
          />
          <Route path={cartLaneText.paths.cart} element={<CartProbe />} />
        </Routes>
      </MemoryRouter>,
    );
    const button = await screen.findByRole('button', { name: waitingText.discard });
    expect(screen.getByText(waitingText.paidAlready)).toBeVisible();
    fireEvent.click(button);
    expect(screen.getByTestId('estado')).toHaveTextContent(
      JSON.stringify(discardState(IDS.subject)),
    );
    expect(readCart()).toEqual([IDS.blockProduct]);
  });
});

describe('Mis compras, ver detalle', () => {
  const at = '2027-01-15T09:00:00Z';
  const cartOrders = orders([
    order({
      id: IDS.block1,
      kind: 'lesson',
      title: 'Clase del carrito',
      status: 'paid',
      method: 'card',
      createdAt: at,
      paidAt: '2027-01-15T09:01:00Z',
      listPriceMxn: 3,
      chargedMxn: 2,
    }),
    order({
      id: IDS.block2,
      kind: 'block',
      title: 'Unidad del carrito',
      status: 'refunded',
      method: 'card',
      createdAt: at,
      paidAt: '2027-01-15T09:01:00Z',
      listPriceMxn: 4,
      chargedMxn: 3,
    }),
  ]);
  const cartCheckouts = checkouts([
    cart({
      id: 'abcdef12-3456-4789-8abc-def123456789',
      status: 'paid',
      method: 'card',
      chargedMxn: 5,
      discountMxn: 2,
      itemCount: 2,
      createdAt: at,
      paidAt: '2027-01-15T09:01:00Z',
    }),
  ]);

  it('Ver detalle muestra en pantalla qué se compró, los montos, la forma de pago y el estado', async () => {
    renderScreen({ loadOrders: cartOrders, loadCheckouts: cartCheckouts, cartEnabled: true });
    const title = 'Clase del carrito y Unidad del carrito';
    fireEvent.click(await screen.findByRole('button', { name: text.seeDetailFor(title) }));
    const detail = screen.getByRole('dialog', { name: text.detail.title });
    // El foco entra al cajón
    expect(detail).toContainElement(document.activeElement as HTMLElement);
    expect(detail).toHaveTextContent('ABCDEF12');
    expect(detail).toHaveTextContent('15 de enero de 2027');
    expect(detail).toHaveTextContent(text.status.paid);
    expect(detail).toHaveTextContent('Tarjeta');
    const rows = within(within(detail).getByRole('table')).getAllByRole('row');
    expect(rows.map((row) => row.textContent)).toEqual([
      `${text.detail.itemColumn}${text.detail.listPriceColumn}${text.detail.chargedColumn}`,
      'Clase Clase del carrito3 MXN2 MXN',
      `Unidad Unidad del carrito (${text.status.refunded})4 MXN3 MXN`,
    ]);
    // El descuento y el total son los del servidor
    expect(detail).toHaveTextContent(`${text.detail.discount}2 MXN`);
    expect(detail).toHaveTextContent(`${text.detail.total}5 MXN`);
    expect(detail).toHaveTextContent(text.detail.notInvoice);
    // La lista sigue detrás y no se lee mientras el cajón está abierto
    expect(screen.queryByRole('list', { name: text.listLabel })).toBeNull();
  });

  it('el detalle se puede imprimir, y al imprimir solo sale el detalle sin sus botones', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    renderScreen({ loadOrders: orders([order({ status: 'paid', method: 'card' })]) });
    fireEvent.click(await screen.findByRole('button', { name: text.seeDetailFor('Bloque uno') }));
    const detail = screen.getByRole('dialog', { name: text.detail.title });
    const area = detail.querySelector('[data-print-area]');
    expect(area).not.toBeNull();
    const css = detail.querySelector('style')?.textContent ?? '';
    expect(css).toContain('@media print');
    expect(css).toContain('[data-print-area] [data-print-hide] { display: none !important; }');
    const printButton = within(detail).getByRole('button', { name: text.detail.print });
    // El botón vive en el pie del cajón, fuera de lo que se imprime, y todo lo de fuera se esconde
    expect(printButton.closest('[data-print-area]')).toBeNull();
    expect(css).toContain(
      '[role="dialog"] > *:not(:has([data-print-area])) { display: none !important; }',
    );
    expect(css).toContain('body > *:not(:has([data-print-area])) { display: none !important; }');
    // En modo oscuro el papel sale igual, en tinta negra sobre blanco
    expect(css).toMatch(/\[data-print-area\] \{[^}]*--enarm-fg: black;[^}]*background: white/);
    fireEvent.click(printButton);
    expect(print).toHaveBeenCalledTimes(1);
    // Sin el detalle abierto la hoja de impresión no existe
    fireEvent.click(within(detail).getByRole('button', { name: text.detail.back }));
    expect(document.querySelector('[data-print-area]')).toBeNull();
    expect(await screen.findByRole('list', { name: text.listLabel })).toBeVisible();
  });

  it('una compra en espera dice el total por pagar y hasta cuándo, sin datos de pago', async () => {
    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: text.seeDetailFor('Bloque uno') }));
    const detail = screen.getByRole('dialog', { name: text.detail.title });
    expect(detail).toHaveTextContent(`${text.detail.totalPending}1 MXN`);
    expect(detail).toHaveTextContent(`${text.detail.payBefore}20 de enero de 2027`);
    expect(detail).toHaveTextContent('OXXO');
    expect(detail).not.toHaveTextContent(text.detail.discount);
    expect(detail).not.toHaveTextContent(/referencia|CLABE/i);
  });

  it('una compra en espera con el enlace guardado ofrece abrir su ficha, y la ficha no se imprime', async () => {
    const loadPaymentInstructions = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        instructions: [
          {
            orderId: IDS.order,
            kind: 'oxxo' as const,
            url: 'https://payments.stripe.com/oxxo/voucher/prueba',
            expiresAt: null,
          },
        ],
      }),
    );
    renderScreen({ loadPaymentInstructions });
    fireEvent.click(await screen.findByRole('button', { name: text.seeDetailFor('Bloque uno') }));
    const detail = screen.getByRole('dialog', { name: text.detail.title });
    const slip = await within(detail).findByRole('link', {
      name: new RegExp(commerceLaneText.result.openSlip.oxxo),
    });
    expect(slip).toHaveAttribute('href', 'https://payments.stripe.com/oxxo/voucher/prueba');
    expect(slip).toHaveAttribute('target', '_blank');
    expect(slip.closest('[data-print-hide]')).not.toBeNull();
    expect(detail).not.toHaveTextContent(text.detail.noSlip);
    expect(loadPaymentInstructions).toHaveBeenCalledTimes(1);
  });

  it('sin enlace guardado, o si falla su lectura, el detalle dice dónde están los datos y no ofrece la ficha', async () => {
    for (const loadPaymentInstructions of [
      () => Promise.resolve({ ok: true as const, instructions: [] }),
      () => Promise.reject(new Error('sin red')),
    ]) {
      const view = renderScreen({ loadPaymentInstructions });
      fireEvent.click(await screen.findByRole('button', { name: text.seeDetailFor('Bloque uno') }));
      const detail = screen.getByRole('dialog', { name: text.detail.title });
      expect(await within(detail).findByText(text.detail.noSlip)).toBeVisible();
      expect(within(detail).queryByRole('link')).toBeNull();
      view.unmount();
    }
  });

  it('una compra pagada, o en espera con Mercado Pago, no pide ni muestra la ficha', async () => {
    const loadPaymentInstructions = vi.fn(() =>
      Promise.resolve({ ok: true as const, instructions: [] }),
    );
    renderScreen({
      loadPaymentInstructions,
      loadOrders: orders([
        order({ status: 'paid', method: 'oxxo', paidAt: '2027-01-14T12:30:00Z' }),
        order({
          id: IDS.block2,
          title: 'Bloque dos',
          method: 'mercadopago',
          expiresAt: '2027-01-20T12:00:00Z',
        }),
      ]),
    });
    fireEvent.click(await screen.findByRole('button', { name: text.seeDetailFor('Bloque uno') }));
    const detail = screen.getByRole('dialog', { name: text.detail.title });
    expect(detail).not.toHaveTextContent(text.detail.noSlip);
    expect(loadPaymentInstructions).not.toHaveBeenCalled();
  });

  it('un carrito pagado sin órdenes encontradas lo dice en lugar de inventar qué traía', async () => {
    renderScreen({
      loadOrders: orders([]),
      cartEnabled: true,
      loadCheckouts: checkouts([
        cart({ status: 'paid', method: 'card', itemCount: 3, paidAt: '2027-01-14T12:01:00Z' }),
      ]),
    });
    fireEvent.click(
      await screen.findByRole('button', { name: text.seeDetailFor(text.cartItems(3)) }),
    );
    const detail = screen.getByRole('dialog', { name: text.detail.title });
    expect(detail).toHaveTextContent(text.detail.itemsUnknown);
    expect(within(detail).queryByRole('table')).toBeNull();
    expect(detail).toHaveTextContent(`${text.detail.total}5 MXN`);
  });

  it('los textos nuevos van sin dos puntos ni signos de admiración', () => {
    const values = [
      text.seeDetail,
      text.seeDetailFor('x'),
      text.itemsLabel('x'),
      text.cartItems(1),
      text.cartItems(2),
      text.andMore(2),
      ...Object.values(text.kinds),
      ...Object.values(text.detail).map((value) =>
        typeof value === 'function' ? value('x') : value,
      ),
    ];
    for (const value of values) expect(value).not.toMatch(/[:!¡]/);
  });
});
