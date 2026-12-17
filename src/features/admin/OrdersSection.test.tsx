// @vitest-environment jsdom
// Compras (D2), dentro del panel Ventas. Lista con filtro por estado, sin botones de dinero, y el historial de avisos de
// pago, que se lee hasta que se abre
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminOrder } from '@/data/admin/courses/courseAdminApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { stubViewport } from '@/ui/hooks/stubViewport';

import { OrdersSection, PaymentLog } from './OrdersSection';
import { fail, fakeApi, ok } from './courseAdminFakeApi';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const admin = panelsLaneText.courseAdmin;
const copy = admin.orders;
const O1 = '11111111-1111-4111-8111-111111111111';
const AT = '2027-03-10T12:00:00.000Z';

const ORDER = (patch: object = {}) => ({
  id: O1,
  userId: '22222222-2222-4222-8222-222222222222',
  alias: 'Ana',
  email: 'ana@ejemplo.mx',
  kind: 'subject',
  title: 'Anatomía',
  listPriceMxn: 2.5,
  creditsAppliedMxn: 0,
  chargedMxn: 2.5,
  method: 'oxxo',
  status: 'paid',
  createdAt: AT,
  paidAt: AT,
  incidentCount: 0,
  ...patch,
});

describe('OrdersSection', () => {
  it('una compra pendiente dice Por cobrar con el precio de lista, no $0.00', async () => {
    const api = fakeApi({
      listOrders: () =>
        Promise.resolve(
          ok({ rows: [ORDER({ status: 'pending', chargedMxn: 0, listPriceMxn: 2.5 })], total: 1 }),
        ),
    });
    render(<OrdersSection api={api} />);
    expect(await screen.findByText(/^Por cobrar .*2\.50/)).toBeInTheDocument();
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
  });

  it('una pendiente con tarjeta dice Sin terminar y Sin cobrar, no Pendiente ni Por cobrar', async () => {
    const api = fakeApi({
      listOrders: () =>
        Promise.resolve(
          ok({
            rows: [ORDER({ status: 'pending', method: 'card', chargedMxn: 0, paidAt: null })],
            total: 1,
          }),
        ),
    });
    render(<OrdersSection api={api} />);
    const table = await screen.findByRole('table');
    expect(within(table).getByText(copy.unfinished)).toBeInTheDocument();
    expect(within(table).getByText(/^Sin cobrar .*2\.50/)).toBeInTheDocument();
    expect(within(table).queryByText(copy.statuses.pending)).not.toBeInTheDocument();
    expect(within(table).queryByText(/^Por cobrar/)).not.toBeInTheDocument();
  });

  it('con Mercado Pago dice Sin terminar solo si el vencimiento dice que no hay ficha', async () => {
    const pending = (id: string, title: string, patch: object) =>
      ORDER({ id, title, status: 'pending', method: 'mercadopago', paidAt: null, ...patch });
    const api = fakeApi({
      listOrders: () =>
        Promise.resolve(
          ok({
            rows: [
              // La preferencia que nadie pagó vence a los 60 minutos de abrirse
              pending('a', 'Sin ficha', { expiresAt: '2027-03-10T13:00:00.000Z' }),
              pending('b', 'Con ficha', { expiresAt: '2027-03-13T12:00:00.000Z' }),
              // El servidor todavía no manda el vencimiento. No se supone nada
              pending('c', 'Sin dato', {}),
            ],
            total: 3,
          }),
        ),
    });
    render(<OrdersSection api={api} />);
    const table = await screen.findByRole('table');
    const row = (title: string) => within(table).getByText(title).closest('tr') as HTMLElement;
    expect(within(row('Sin ficha')).getByText(copy.unfinished)).toBeInTheDocument();
    expect(within(row('Sin ficha')).getByText(/^Sin cobrar/)).toBeInTheDocument();
    for (const title of ['Con ficha', 'Sin dato']) {
      expect(within(row(title)).getByText(copy.statuses.pending)).toBeInTheDocument();
      expect(within(row(title)).getByText(/^Por cobrar/)).toBeInTheDocument();
      expect(within(row(title)).queryByText(copy.unfinished)).not.toBeInTheDocument();
    }
  });

  it('en el teléfono cada compra es una tarjeta', async () => {
    stubViewport('narrow');
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER({ status: 'paid' })], total: 1 })),
    });
    render(<OrdersSection api={api} />);
    const list = await screen.findByRole('list', { name: copy.title });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(list).getByText(copy.colAmount)).toBeInTheDocument();
    expect(within(list).getByText(copy.statuses.paid)).toBeInTheDocument();
  });

  it('muestra estado, método, monto, fecha y alumno de cada compra, sin ningún botón de dinero', async () => {
    const api = fakeApi({
      listOrders: () =>
        Promise.resolve(
          ok({ rows: [ORDER(), ORDER({ id: 'x', status: 'refunded', method: null })], total: 2 }),
        ),
    });
    render(<OrdersSection api={api} />);
    const table = await screen.findByRole('table');
    expect(within(table).getAllByText('Ana')).toHaveLength(2);
    expect(within(table).getByText(copy.statuses.paid)).toBeInTheDocument();
    expect(within(table).getByText(copy.statuses.refunded)).toBeInTheDocument();
    expect(within(table).getByText(copy.methods.oxxo)).toBeInTheDocument();
    expect(within(table).getByText(copy.noMethod)).toBeInTheDocument();
    expect(within(table).getAllByText('Anatomía')).toHaveLength(2);
    expect(within(table).getAllByText(copy.kinds.subject)).toHaveLength(2);
    expect(within(table).getAllByText(/2\.50/)).not.toHaveLength(0);
    // Las devoluciones y las comisiones se atienden en otro lado. Aquí solo se lee
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('desde un aviso sale solo esa compra, con el camino para ver todas', async () => {
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER(), ORDER({ id: 'x' })], total: 2 })),
    });
    const loadOrder = vi.fn(() => Promise.resolve(ok(ORDER() as AdminOrder)));
    const user = userEvent.setup();
    render(<OrdersSection api={api} orderId={O1} loadOrder={loadOrder} />);
    const one = await screen.findByRole('table', { name: copy.oneTitle });
    expect(within(one).getByText('Anatomía')).toBeInTheDocument();
    expect(loadOrder).toHaveBeenCalledWith(O1);
    expect(api.listOrders).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: copy.showAll }));
    const all = await screen.findByRole('table', { name: copy.title });
    expect(within(all).getAllByText('Anatomía')).toHaveLength(2);
  });

  it('si la compra del aviso ya no existe lo dice', async () => {
    render(
      <OrdersSection api={fakeApi()} orderId={O1} loadOrder={() => Promise.resolve(ok(null))} />,
    );
    expect(await screen.findByText(copy.oneMissing)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.showAll })).toBeInTheDocument();
  });

  it('una compra de Mercado Pago dice Mercado Pago como método', async () => {
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER({ method: 'mercadopago' })], total: 1 })),
    });
    render(<OrdersSection api={api} />);
    const table = await screen.findByRole('table');
    expect(within(table).getByText(copy.methods.mercadopago)).toBeInTheDocument();
    expect(within(table).queryByText('mercadopago')).not.toBeInTheDocument();
  });

  it('el filtro pide solo ese estado y vuelve a la primera página', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<OrdersSection api={api} />);
    // Sin filtro no dice «con ese estado», porque no hay estado elegido
    expect(await screen.findByText(copy.emptyAll)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(copy.filterLabel), 'disputed');
    expect(await screen.findByText(copy.empty)).toBeInTheDocument();
    await waitFor(() => {
      expect(api.listOrders).toHaveBeenLastCalledWith({ status: 'disputed', page: 0 });
    });
  });

  it('pagina con Siguiente cuando hay más de una página', async () => {
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER()], total: 60 })),
    });
    const user = userEvent.setup();
    render(<OrdersSection api={api} />);
    await screen.findByRole('table');
    await user.click(screen.getAllByRole('button', { name: 'Siguiente' }).at(0) as HTMLElement);
    await waitFor(() => {
      expect(api.listOrders).toHaveBeenLastCalledWith({ status: null, page: 1 });
    });
  });

  it('una compra con avisos de pago lo dice junto a su estado, y con créditos enseña la resta', async () => {
    const api = fakeApi({
      listOrders: () =>
        Promise.resolve(
          ok({
            rows: [ORDER({ incidentCount: 2, creditsAppliedMxn: 0.5, chargedMxn: 2 })],
            total: 1,
          }),
        ),
    });
    render(<OrdersSection api={api} />);
    const table = await screen.findByRole('table');
    expect(within(table).getByText(copy.incidents(2))).toBeInTheDocument();
    expect(
      within(table).getByText(/^Precio de lista .*2\.50.*Créditos aplicados .*0\.50/),
    ).toBeVisible();
  });

  it('una falla se dice y se puede reintentar', async () => {
    let calls = 0;
    const api = fakeApi({
      listOrders: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('network') : ok({ rows: [ORDER()], total: 1 }));
      },
    });
    const user = userEvent.setup();
    render(<OrdersSection api={api} />);
    expect(await screen.findByText(/No hubo conexión con el servidor/)).toBeInTheDocument();
    await user.click(
      screen.getAllByRole('button', { name: 'Intentar de nuevo' }).at(0) as HTMLElement,
    );
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('muestra el cargando mientras espera', () => {
    const api = fakeApi({ listOrders: () => new Promise(() => undefined) });
    render(<OrdersSection api={api} />);
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
  });
});

describe('PaymentLog', () => {
  const INCIDENT = (patch: object = {}) => ({
    id: 1,
    orderId: O1,
    kind: 'duplicate_payment',
    detail: {},
    createdAt: AT,
    orderStatus: 'paid',
    alias: 'Ana',
    ...patch,
  });
  const openLog = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByText(copy.incidentsTitle, { selector: 'summary span' }));
  };

  it('sale cerrado con su cuenta, y al abrirlo muestra cada aviso con su explicación', async () => {
    const api = fakeApi({
      listIncidents: () => Promise.resolve(ok({ rows: [INCIDENT()], total: 1 })),
    });
    const user = userEvent.setup();
    render(<PaymentLog api={api} />);
    expect(await screen.findByText(copy.incidents(1))).toBeVisible();
    expect(api.listIncidents).toHaveBeenCalledWith(0);
    await openLog(user);
    const list = screen.getByRole('list', { name: copy.incidentsTitle });
    expect(within(list).getByText(copy.incidentKinds.duplicate_payment ?? '')).toBeInTheDocument();
    // El estado de la compra se lee en español, no como viene de la base, y la fecha lleva el año
    expect(within(list).getByText(/Compra pagada/)).toBeInTheDocument();
    expect(within(list).queryByText(/Compra paid/)).toBeNull();
    expect(within(list).getByText(/2027/)).toBeInTheDocument();
  });

  it('sin avisos no sale nada, y una falla sí se dice y se puede reintentar', async () => {
    let calls = 0;
    const api = fakeApi({
      listIncidents: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('network') : ok({ rows: [], total: 0 }));
      },
    });
    const user = userEvent.setup();
    const { container } = render(<PaymentLog api={api} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(admin.failed.network);
    await user.click(screen.getByRole('button', { name: admin.retry }));
    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
    expect(api.listIncidents).toHaveBeenCalledTimes(2);
  });

  it('con más de una página pide la siguiente', async () => {
    const api = fakeApi({
      listIncidents: () => Promise.resolve(ok({ rows: [INCIDENT()], total: 60 })),
    });
    const user = userEvent.setup();
    render(<PaymentLog api={api} />);
    await screen.findByText(copy.incidents(60));
    await openLog(user);
    await user.click(await screen.findByRole('button', { name: admin.next }));
    await waitFor(() => {
      expect(api.listIncidents).toHaveBeenLastCalledWith(1);
    });
  });
});
