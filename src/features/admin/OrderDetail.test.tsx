// @vitest-environment jsdom
// El detalle de una compra, el CSV del buscador y lo que pasa cuando el servidor todavía no tiene el buscador (la
// migración 20270121000003 sin aplicar). Lo demás de Compras está en OrdersSection.test.tsx
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NO_ORDER_FILTERS, type FoundOrder, type OrderSearchApi } from '@/data/admin/orders/types';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { stubViewport } from '@/ui/hooks/stubViewport';

import { OrdersSection } from './OrdersSection';
import { fail, fakeApi, ok } from './courseAdminFakeApi';
import { downloadTextFile } from './downloadTextFile';
import { AT, DETAIL, FOUND, O1, ORDER, U1, fakeSearch, oldServer } from './orderSearchFakes';

vi.mock('./downloadTextFile', () => ({ downloadTextFile: vi.fn() }));

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
  vi.mocked(downloadTextFile).mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const copy = panelsLaneText.courseAdmin.orders;
const search = copy.search;
const labels = copy.detail;

describe('bajar el resultado a CSV', () => {
  it('baja todas las compras de la búsqueda, no solo la página que se ve', async () => {
    const rows = [FOUND(), FOUND({ id: 'x', alias: 'Beto', email: 'beto@ejemplo.mx' })];
    const found = fakeSearch({
      search: (_filters, page) =>
        Promise.resolve(ok({ rows: page.limit === 25 ? rows.slice(0, 1) : rows, total: 2 })),
    });
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    await screen.findByRole('table');
    await user.selectOptions(screen.getByLabelText(search.statusLabel), 'paid');
    await waitFor(() => {
      expect(found.search).toHaveBeenCalledTimes(2);
    });
    await user.click(await screen.findByRole('button', { name: copy.exportCsv.button }));
    expect(await screen.findByText(copy.exportCsv.done(2))).toBeInTheDocument();
    expect(found.search).toHaveBeenLastCalledWith(
      { ...NO_ORDER_FILTERS, status: 'paid' },
      { limit: 1000, offset: 0 },
    );
    expect(downloadTextFile).toHaveBeenCalledTimes(1);
    const [filename, content, type] = vi.mocked(downloadTextFile).mock.calls[0] ?? [];
    expect(filename).toMatch(/^compras-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(type).toBe('text/csv');
    expect(content?.split('\r\n')).toHaveLength(4);
    expect(content).toContain('"beto@ejemplo.mx"');
  });

  it('si no se puede armar lo dice y no baja nada', async () => {
    const found = fakeSearch({
      search: (_filters, page) =>
        Promise.resolve(page.limit === 25 ? ok({ rows: [FOUND()], total: 1 }) : fail('network')),
    });
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    await user.click(await screen.findByRole('button', { name: copy.exportCsv.button }));
    expect(await screen.findByText(/No hubo conexión con el servidor/)).toBeInTheDocument();
    expect(downloadTextFile).not.toHaveBeenCalled();
  });

  it('sin resultados no hay qué bajar', async () => {
    render(<OrdersSection api={fakeApi()} searchApi={fakeSearch()} />);
    await screen.findByText(copy.emptyAll);
    expect(screen.queryByRole('button', { name: copy.exportCsv.button })).not.toBeInTheDocument();
  });
});

describe('el detalle de una compra', () => {
  function Where() {
    const location = useLocation();
    return (
      <output data-testid="where">
        {location.pathname}
        {location.search}
        {location.hash}|{JSON.stringify(location.state)}
      </output>
    );
  }

  const open = async (found: ReturnType<typeof fakeSearch>) => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[panelsNav.paths.adminSales]}>
        <OrdersSection api={fakeApi()} searchApi={found} />
        <Where />
      </MemoryRouter>,
    );
    await user.click(
      await screen.findByRole('button', { name: labels.openFor('Anatomía', 'Ana') }),
    );
    const region = await screen.findByRole('region', { name: labels.regionLabel('Anatomía') });
    return { user, region };
  };

  const one = (detail: OrderSearchApi['detail'], row: FoundOrder = FOUND()) =>
    fakeSearch({ search: () => Promise.resolve(ok({ rows: [row], total: 1 })), detail });

  it('muestra qué se compró, el monto, el cupón, la pasarela, las fechas y el acceso', async () => {
    const found = one(() => Promise.resolve(ok(DETAIL())));
    const { region } = await open(found);
    expect(found.detail).toHaveBeenCalledWith(O1);
    const inside = within(region);
    expect(await inside.findByText('Clase de prueba')).toBeInTheDocument();
    expect(inside.getByText('Unidad de prueba')).toBeInTheDocument();
    expect(inside.getByText('Curso de prueba')).toBeInTheDocument();
    expect(inside.getByText(labels.months(12))).toBeInTheDocument();
    expect(inside.getByText('MXN')).toBeInTheDocument();
    expect(inside.getByText('PRUEBA')).toBeInTheDocument();
    expect(inside.getByText(/^\$2\.00$/)).toBeInTheDocument();
    expect(inside.getByText(/^\$0\.50$/)).toBeInTheDocument();
    expect(inside.getByText(copy.methods.card)).toBeInTheDocument();
    expect(inside.getByText('Stripe')).toBeInTheDocument();
    expect(inside.getByText('pi_prueba')).toBeInTheDocument();
    expect(inside.getByText('cs_test_prueba')).toBeInTheDocument();
    expect(inside.getByText(O1)).toBeInTheDocument();
    expect(inside.getByText(labels.created)).toBeInTheDocument();
    expect(inside.getByText(labels.paid)).toBeInTheDocument();
    expect(inside.getByText(labels.accessStates.active)).toBeInTheDocument();
    expect(inside.getByText(labels.accessUntil)).toBeInTheDocument();
    expect(inside.getByText(labels.refundNone)).toBeInTheDocument();
    expect(inside.queryByRole('alert')).not.toBeInTheDocument();
    // Solo se lee. Dentro del detalle no hay ningún botón
    expect(inside.queryByRole('button')).not.toBeInTheDocument();
  });

  it('una hija del carrito dice lo que se cobró por todo el carrito', async () => {
    const checkoutId = '33333333-3333-4333-8333-333333333333';
    const found = one(() =>
      Promise.resolve(ok(DETAIL({ checkoutId, checkoutItems: 2, checkoutChargedMxn: 7 }))),
    );
    const { region } = await open(found);
    expect(await within(region).findByText(labels.cartCharged(2))).toBeInTheDocument();
    expect(within(region).getByText(/^\$7\.00$/)).toBeInTheDocument();
    expect(within(region).getByText(checkoutId)).toBeInTheDocument();
  });

  it('una pagada que no dejó acceso se dice como alerta', async () => {
    const found = one(() => Promise.resolve(ok(DETAIL({ access: null }))));
    const { region } = await open(found);
    expect(await within(region).findByRole('alert')).toHaveTextContent(labels.accessMissing);
  });

  it('una pendiente sin acceso no alarma, y un plan dice que su acceso va por suscripción', async () => {
    const found = fakeSearch({
      search: () =>
        Promise.resolve(
          ok({ rows: [FOUND(), FOUND({ id: 'x', title: 'Plan', alias: 'Beto' })], total: 2 }),
        ),
      detail: (id) =>
        Promise.resolve(
          ok(
            id === O1
              ? DETAIL({ status: 'pending', paidAt: null, access: null, paymentIntentId: null })
              : DETAIL({ kind: 'plan', access: null }),
          ),
        ),
    });
    const { user, region } = await open(found);
    expect(await within(region).findByText(labels.accessNone)).toBeInTheDocument();
    expect(within(region).getByText(labels.notPaid)).toBeInTheDocument();
    expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
    // Lo que la pasarela todavía no da se dice, no se esconde
    expect(within(region).getAllByText(labels.none).length).toBeGreaterThan(0);
    // Abrir otra cierra la anterior
    await user.click(screen.getByRole('button', { name: labels.openFor('Plan', 'Beto') }));
    const plan = await screen.findByRole('region', { name: labels.regionLabel('Plan') });
    expect(await within(plan).findByText(labels.accessByPlan)).toBeInTheDocument();
    expect(screen.getAllByRole('region', { name: /^Detalle de la compra/ })).toHaveLength(1);
  });

  it('con devolución, reversa y disputa lo dice, con el acceso quitado', async () => {
    const found = one(
      () =>
        Promise.resolve(
          ok(
            DETAIL({
              status: 'refunded',
              access: {
                id: '44444444-4444-4444-8444-444444444444',
                scope: 'lesson',
                startsAt: AT,
                endsAt: '2028-03-10T12:00:00.000Z',
                state: 'revoked',
                revokedAt: AT,
                revokeReason: 'refund',
              },
              refund: {
                status: 'refunded',
                payout: 'stripe',
                isException: true,
                requestedAt: AT,
                resolvedAt: AT,
                stripeRefundId: 're_prueba',
                transferReference: null,
                transferredAt: null,
              },
              reversal: { reason: 'refund', createdAt: AT },
              dispute: { kind: 'opened', createdAt: AT },
            }),
          ),
        ),
      FOUND({ status: 'refunded' }),
    );
    const { region } = await open(found);
    const inside = within(region);
    expect(await inside.findByText(labels.accessStates.revoked)).toBeInTheDocument();
    expect(inside.getByText(/Por devolución$/)).toBeInTheDocument();
    expect(inside.getByText(`Devuelta. ${labels.refundException}`)).toBeInTheDocument();
    expect(inside.getByText('Reembolso a la tarjeta')).toBeInTheDocument();
    expect(inside.getByText('re_prueba')).toBeInTheDocument();
    expect(inside.getByText(/^Se devolvió el dinero\./)).toBeInTheDocument();
    expect(inside.getByText(/^Abierta\./)).toBeInTheDocument();
    expect(inside.queryByText(labels.refundNone)).not.toBeInTheDocument();
  });

  it('el enlace a Personas lleva la cuenta en el estado de la navegación, nunca en la dirección', async () => {
    const found = one(() => Promise.resolve(ok(DETAIL())));
    const { user, region } = await open(found);
    const link = within(region).getByRole('link', { name: labels.personFor('Ana') });
    expect(link).toHaveAttribute('href', panelsNav.paths.adminPeople);
    await user.click(link);
    const where = screen.getByTestId('where').textContent;
    expect(where.startsWith(`${panelsNav.paths.adminPeople}|`)).toBe(true);
    expect(JSON.parse(where.slice(where.indexOf('|') + 1))).toEqual({
      panelTarget: { person: { userId: U1, email: 'ana@ejemplo.mx', alias: 'Ana' } },
    });
  });

  it('se cierra con su botón', async () => {
    const found = one(() => Promise.resolve(ok(DETAIL())));
    const { user } = await open(found);
    const close = screen.getByRole('button', { name: labels.closeFor('Anatomía', 'Ana') });
    expect(close).toHaveAttribute('aria-expanded', 'true');
    await user.click(close);
    expect(screen.queryByRole('region', { name: /^Detalle de la compra/ })).not.toBeInTheDocument();
  });

  it('si el detalle falla lo dice y se puede reintentar, y si la compra ya no existe también', async () => {
    let calls = 0;
    const found = one(() => {
      calls += 1;
      return Promise.resolve(calls === 1 ? fail('network') : ok(null));
    });
    const { user, region } = await open(found);
    expect(await within(region).findByText(/No hubo conexión con el servidor/)).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: 'Intentar de nuevo' }));
    expect(await within(region).findByText(labels.missing)).toBeInTheDocument();
  });
});

describe('con el servidor sin el buscador', () => {
  it('avisa, muestra las compras con la lista de antes y deja filtrar por estado', async () => {
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER()], total: 1 })),
    });
    const found = oldServer();
    const user = userEvent.setup();
    render(<OrdersSection api={api} searchApi={found} />);
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Anatomía')).toBeInTheDocument();
    expect(screen.getByText(search.legacy)).toBeInTheDocument();
    expect(api.listOrders).toHaveBeenLastCalledWith({ status: null, page: 0 });
    // Lo que el servidor todavía no sabe hacer no se ofrece
    expect(screen.queryByLabelText(search.emailLabel)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(search.referenceLabel)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.exportCsv.button })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(copy.filterLabel), 'disputed');
    await waitFor(() => {
      expect(api.listOrders).toHaveBeenLastCalledWith({ status: 'disputed', page: 0 });
    });
    // Ya sabe que no está. No vuelve a preguntar en cada búsqueda
    expect(found.search).toHaveBeenCalledTimes(1);
  });

  it('sin compras dice lo de siempre, con o sin estado elegido', async () => {
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={oldServer()} />);
    // Sin filtro no dice «con ese estado», porque no hay estado elegido
    expect(await screen.findByText(copy.emptyAll)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(copy.filterLabel), 'disputed');
    expect(await screen.findByText(copy.empty)).toBeInTheDocument();
  });

  it('pagina la lista de antes', async () => {
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER()], total: 60 })),
    });
    const user = userEvent.setup();
    render(<OrdersSection api={api} searchApi={oldServer()} />);
    await screen.findByRole('table');
    await user.click(screen.getAllByRole('button', { name: 'Siguiente' }).at(0) as HTMLElement);
    await waitFor(() => {
      expect(api.listOrders).toHaveBeenLastCalledWith({ status: null, page: 1 });
    });
  });

  it('una pendiente de Mercado Pago sin vencimiento sigue como pendiente, no se supone nada', async () => {
    const api = fakeApi({
      listOrders: () =>
        Promise.resolve(
          ok({
            rows: [ORDER({ status: 'pending', method: 'mercadopago', paidAt: null })],
            total: 1,
          }),
        ),
    });
    render(<OrdersSection api={api} searchApi={oldServer()} />);
    const table = await screen.findByRole('table');
    expect(within(table).getByText(copy.statuses.pending)).toBeInTheDocument();
    expect(within(table).getByText(/^Por cobrar/)).toBeInTheDocument();
    expect(within(table).queryByText(copy.unfinished)).not.toBeInTheDocument();
  });

  it('el detalle dice que llega después y deja el alumno y su enlace a Personas', async () => {
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER()], total: 1 })),
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <OrdersSection api={api} searchApi={oldServer()} />
      </MemoryRouter>,
    );
    await user.click(
      await screen.findByRole('button', { name: labels.openFor('Anatomía', 'Ana') }),
    );
    const region = await screen.findByRole('region', { name: labels.regionLabel('Anatomía') });
    expect(await within(region).findByText(labels.unavailable)).toBeInTheDocument();
    expect(within(region).getByText('ana@ejemplo.mx')).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: labels.personFor('Ana') })).toBeInTheDocument();
    expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('si la lista de antes también falla se dice y se puede reintentar', async () => {
    let calls = 0;
    const api = fakeApi({
      listOrders: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('network') : ok({ rows: [ORDER()], total: 1 }));
      },
    });
    const user = userEvent.setup();
    render(<OrdersSection api={api} searchApi={oldServer()} />);
    expect(await screen.findByText(/No hubo conexión con el servidor/)).toBeInTheDocument();
    await user.click(
      screen.getAllByRole('button', { name: 'Intentar de nuevo' }).at(0) as HTMLElement,
    );
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });
});
