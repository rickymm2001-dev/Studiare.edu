// @vitest-environment jsdom
// Compras (D2), dentro del panel Ventas. El buscador por correo, fechas, estado, forma de pago e identificador, sin
// botones de dinero, y el historial de avisos de pago, que se lee hasta que se abre. El detalle, el CSV y la lista de
// antes cuando el servidor todavía no tiene el buscador están en OrderDetail.test.tsx
import { cleanup, render as renderAlone, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminOrder } from '@/data/admin/courses/courseAdminApi';
import { NO_ORDER_FILTERS } from '@/data/admin/orders/types';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { stubViewport } from '@/ui/hooks/stubViewport';

import { OrdersSection, PaymentLog } from './OrdersSection';
import { fail, fakeApi, ok } from './courseAdminFakeApi';
import { AT, FIRST_PAGE, FOUND, O1, ORDER, fakeSearch, listing } from './orderSearchFakes';

const render = (ui: ReactElement) => renderAlone(ui, { wrapper: MemoryRouter });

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
const search = copy.search;

describe('OrdersSection', () => {
  it('una compra pendiente dice Por cobrar con el precio de lista, no $0.00', async () => {
    const found = listing([FOUND({ status: 'pending', chargedMxn: 0, listPriceMxn: 2.5 })]);
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    expect(await screen.findByText(/^Por cobrar .*2\.50/)).toBeInTheDocument();
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
  });

  it('una pendiente con tarjeta dice Sin terminar y Sin cobrar, no Pendiente ni Por cobrar', async () => {
    const found = listing([
      FOUND({ status: 'pending', method: 'card', chargedMxn: 0, paidAt: null }),
    ]);
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    const table = await screen.findByRole('table');
    expect(within(table).getByText(copy.unfinished)).toBeInTheDocument();
    expect(within(table).getByText(/^Sin cobrar .*2\.50/)).toBeInTheDocument();
    expect(within(table).queryByText(copy.statuses.pending)).not.toBeInTheDocument();
    expect(within(table).queryByText(/^Por cobrar/)).not.toBeInTheDocument();
  });

  it('con Mercado Pago dice Sin terminar solo si el vencimiento dice que no hay ficha', async () => {
    const pending = (id: string, title: string, patch: object) =>
      FOUND({ id, title, status: 'pending', method: 'mercadopago', paidAt: null, ...patch });
    const found = listing([
      // La preferencia que nadie pagó vence a los 60 minutos de abrirse
      pending('a', 'Sin ficha', { expiresAt: '2027-03-10T13:00:00.000Z' }),
      pending('b', 'Con ficha', { expiresAt: '2027-03-13T12:00:00.000Z' }),
    ]);
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    const table = await screen.findByRole('table');
    const row = (title: string) => within(table).getByText(title).closest('tr') as HTMLElement;
    expect(within(row('Sin ficha')).getByText(copy.unfinished)).toBeInTheDocument();
    expect(within(row('Sin ficha')).getByText(/^Sin cobrar/)).toBeInTheDocument();
    expect(within(row('Con ficha')).getByText(copy.statuses.pending)).toBeInTheDocument();
    expect(within(row('Con ficha')).getByText(/^Por cobrar/)).toBeInTheDocument();
    expect(within(row('Con ficha')).queryByText(copy.unfinished)).not.toBeInTheDocument();
  });

  it('en el teléfono cada compra es un renglón corto que se toca entero', async () => {
    stubViewport('narrow');
    render(<OrdersSection api={fakeApi()} searchApi={listing([FOUND({ status: 'paid' })])} />);
    const list = await screen.findByRole('list', { name: copy.title });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    // El monto va junto al nombre, sin su etiqueta
    expect(within(list).getByText(/2\.50/)).toBeInTheDocument();
    expect(within(list).queryByText(copy.colAmount)).toBeNull();
    expect(within(list).getByText(copy.statuses.paid)).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: /^Ver el detalle/ })).toBeInTheDocument();
  });

  it('muestra estado, método, monto, fecha y alumno de cada compra, sin ningún botón de dinero', async () => {
    const found = listing([FOUND(), FOUND({ id: 'x', status: 'refunded', method: null })]);
    const api = fakeApi();
    render(<OrdersSection api={api} searchApi={found} />);
    const table = await screen.findByRole('table');
    expect(within(table).getAllByText('Ana')).toHaveLength(2);
    expect(within(table).getByText(copy.statuses.paid)).toBeInTheDocument();
    expect(within(table).getByText(copy.statuses.refunded)).toBeInTheDocument();
    expect(within(table).getByText(copy.methods.oxxo)).toBeInTheDocument();
    expect(within(table).getByText(copy.noMethod)).toBeInTheDocument();
    expect(within(table).getAllByText('Anatomía')).toHaveLength(2);
    expect(within(table).getAllByText(copy.kinds.subject)).toHaveLength(2);
    expect(within(table).getAllByText(/2\.50/)).not.toHaveLength(0);
    expect(screen.getByText(search.found(2))).toBeInTheDocument();
    // Las devoluciones y las comisiones se atienden en otro lado. Aquí solo se lee
    const names = screen.getAllByRole('button').map((button) => button.textContent);
    expect(screen.getByRole('button', { name: search.submit })).toBeInTheDocument();
    expect(new Set(names)).toEqual(
      new Set([
        // El de buscar es un icono
        '',
        search.periods.today,
        search.periods.week,
        search.periods.month,
        search.more,
        copy.exportCsv.button,
        // El nombre de cada compra abre su detalle
        'Anatomía',
      ]),
    );
    // Con el buscador en el servidor no se pide la lista de antes
    expect(api.listOrders).not.toHaveBeenCalled();
  });

  it('al abrir pide las compras más recientes, sin filtros', async () => {
    const found = fakeSearch();
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    expect(await screen.findByText(copy.emptyAll)).toBeInTheDocument();
    expect(found.search).toHaveBeenCalledWith(NO_ORDER_FILTERS, FIRST_PAGE);
  });

  it('busca por correo, fechas e identificador al enviar, sin espacios de sobra', async () => {
    const found = fakeSearch();
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    await screen.findByText(copy.emptyAll);
    await user.type(screen.getByLabelText(search.emailLabel), '  ana@ejemplo.mx ');
    await user.type(screen.getByLabelText(search.fromLabel), '2027-03-01');
    await user.type(screen.getByLabelText(search.toLabel), '2027-03-31');
    await user.type(screen.getByLabelText(search.referenceLabel), ' pi_prueba ');
    // Escribir no busca. Se busca al enviar
    expect(found.search).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: search.submit }));
    await waitFor(() => {
      expect(found.search).toHaveBeenLastCalledWith(
        {
          email: 'ana@ejemplo.mx',
          from: '2027-03-01',
          to: '2027-03-31',
          status: null,
          method: null,
          reference: 'pi_prueba',
        },
        FIRST_PAGE,
      );
    });
    // Con filtros y sin resultados no dice que todavía no hay compras
    expect(await screen.findByText(search.empty)).toBeInTheDocument();
  });

  it('el estado y la forma de pago buscan al elegirse', async () => {
    const found = fakeSearch();
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    await screen.findByText(copy.emptyAll);
    await user.selectOptions(screen.getByLabelText(search.statusLabel), 'paid');
    await waitFor(() => {
      expect(found.search).toHaveBeenLastCalledWith(
        { ...NO_ORDER_FILTERS, status: 'paid' },
        FIRST_PAGE,
      );
    });
    await user.selectOptions(screen.getByLabelText(search.methodLabel), 'mercadopago');
    await waitFor(() => {
      expect(found.search).toHaveBeenLastCalledWith(
        { ...NO_ORDER_FILTERS, status: 'paid', method: 'mercadopago' },
        FIRST_PAGE,
      );
    });
    // Están plegados hasta abrir Más filtros, que dice cuántos hay puestos
    const more = screen.getByRole('button', { name: new RegExp(`^${search.more}`) });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveTextContent('2');
    await user.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    const methods = within(screen.getByLabelText(search.methodLabel)).getAllByRole('option');
    expect(methods.map((option) => option.textContent)).toEqual([
      search.methodAll,
      copy.methods.card,
      copy.methods.oxxo,
      copy.methods.spei,
      copy.methods.mercadopago,
    ]);
  });

  it('Hoy, 7 días y Este mes buscan al oprimirse, y oprimirlo otra vez lo quita', async () => {
    vi.useFakeTimers({ now: new Date('2027-03-10T18:00:00Z'), toFake: ['Date'] });
    try {
      const found = fakeSearch();
      const user = userEvent.setup();
      render(<OrdersSection api={fakeApi()} searchApi={found} />);
      await screen.findByText(copy.emptyAll);
      for (const [period, from] of [
        ['today', '2027-03-10'],
        ['week', '2027-03-04'],
        ['month', '2027-03-01'],
      ] as const) {
        await user.click(screen.getByRole('button', { name: search.periods[period] }));
        await waitFor(() => {
          expect(found.search).toHaveBeenLastCalledWith({ ...NO_ORDER_FILTERS, from }, FIRST_PAGE);
        });
      }
      const month = screen.getByRole('button', { name: search.periods.month });
      expect(month).toHaveAttribute('aria-pressed', 'true');
      await user.click(month);
      await waitFor(() => {
        expect(found.search).toHaveBeenLastCalledWith(NO_ORDER_FILTERS, FIRST_PAGE);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('un filtro mal escrito se dice junto a su campo y no busca', async () => {
    const found = fakeSearch();
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    await screen.findByText(copy.emptyAll);
    await user.type(screen.getByLabelText(search.emailLabel), 'an');
    await user.type(screen.getByLabelText(search.referenceLabel), 'pi_');
    await user.type(screen.getByLabelText(search.fromLabel), '2027-03-31');
    await user.type(screen.getByLabelText(search.toLabel), '2027-03-01');
    await user.click(screen.getByRole('button', { name: search.submit }));
    expect(screen.getByText(search.emailShort)).toBeInTheDocument();
    // Lo mal escrito nunca queda plegado
    expect(screen.getByText(search.referenceShort)).toBeVisible();
    expect(screen.getByText(search.datesOrder)).toBeInTheDocument();
    expect(screen.getByLabelText(search.emailLabel)).toBeInvalid();
    expect(found.search).toHaveBeenCalledTimes(1);
  });

  it('Limpiar quita los filtros y vuelve a las más recientes', async () => {
    const found = fakeSearch();
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    await screen.findByText(copy.emptyAll);
    expect(screen.queryByRole('button', { name: search.clear })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(search.emailLabel), 'ana@ejemplo.mx{Enter}');
    await screen.findByText(search.empty);
    await user.click(screen.getByRole('button', { name: search.clear }));
    await waitFor(() => {
      expect(found.search).toHaveBeenLastCalledWith(NO_ORDER_FILTERS, FIRST_PAGE);
    });
    expect(screen.getByLabelText(search.emailLabel)).toHaveValue('');
    expect(screen.getByLabelText(search.emailLabel)).toHaveFocus();
    expect(screen.queryByRole('button', { name: search.clear })).not.toBeInTheDocument();
  });

  it('buscar otra vez lo mismo vuelve a leer', async () => {
    const found = fakeSearch();
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    await screen.findByText(copy.emptyAll);
    await user.click(screen.getByRole('button', { name: search.submit }));
    await waitFor(() => {
      expect(found.search).toHaveBeenCalledTimes(2);
    });
  });

  it('lo que rechaza la base se dice con su texto', async () => {
    const found = fakeSearch({
      search: () => Promise.resolve(fail('invalid', 'Ese estado de orden no existe')),
    });
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    expect(await screen.findByText('Ese estado de orden no existe')).toBeInTheDocument();
  });

  it('desde un aviso sale solo esa compra, con el camino para ver todas', async () => {
    const found = listing([FOUND(), FOUND({ id: 'x' })]);
    const loadOrder = vi.fn(() => Promise.resolve(ok(ORDER() as AdminOrder)));
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} orderId={O1} loadOrder={loadOrder} />);
    const one = await screen.findByRole('table', { name: copy.oneTitle });
    expect(within(one).getByText('Anatomía')).toBeInTheDocument();
    expect(within(one).getByRole('button', { name: /^Ver el detalle/ })).toBeInTheDocument();
    expect(loadOrder).toHaveBeenCalledWith(O1);
    expect(found.search).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: copy.showAll }));
    const all = await screen.findByRole('table', { name: copy.title });
    expect(within(all).getAllByText('Anatomía')).toHaveLength(2);
  });

  it('si la compra del aviso ya no existe lo dice', async () => {
    render(
      <OrdersSection
        api={fakeApi()}
        searchApi={fakeSearch()}
        orderId={O1}
        loadOrder={() => Promise.resolve(ok(null))}
      />,
    );
    expect(await screen.findByText(copy.oneMissing)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.showAll })).toBeInTheDocument();
  });

  it('una compra de Mercado Pago dice Mercado Pago como método', async () => {
    render(
      <OrdersSection api={fakeApi()} searchApi={listing([FOUND({ method: 'mercadopago' })])} />,
    );
    const table = await screen.findByRole('table');
    expect(within(table).getByText(copy.methods.mercadopago)).toBeInTheDocument();
    expect(within(table).queryByText('mercadopago')).not.toBeInTheDocument();
  });

  it('pagina con Siguiente cuando hay más de una página, con los mismos filtros', async () => {
    const found = listing([FOUND()], 60);
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    await screen.findByRole('table');
    await user.selectOptions(screen.getByLabelText(search.statusLabel), 'paid');
    await waitFor(() => {
      expect(found.search).toHaveBeenCalledTimes(2);
    });
    await user.click(await screen.findByRole('button', { name: 'Siguiente' }));
    await waitFor(() => {
      expect(found.search).toHaveBeenLastCalledWith(
        { ...NO_ORDER_FILTERS, status: 'paid' },
        { limit: 25, offset: 25 },
      );
    });
  });

  it('una compra con avisos de pago lo dice junto a su estado, y con créditos enseña la resta', async () => {
    const found = listing([FOUND({ incidentCount: 2, creditsAppliedMxn: 0.5, chargedMxn: 2 })]);
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    const table = await screen.findByRole('table');
    expect(within(table).getByText(copy.incidents(2))).toBeInTheDocument();
    expect(
      within(table).getByText(/^Precio de lista .*2\.50.*Créditos aplicados .*0\.50/),
    ).toBeVisible();
  });

  it('una compra que cubrieron los créditos dice Créditos como forma de pago', async () => {
    const found = listing([FOUND({ method: 'card', creditsAppliedMxn: 2.5, chargedMxn: 0 })]);
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    const table = await screen.findByRole('table');
    expect(within(table).getByText(copy.creditsMethod)).toBeInTheDocument();
  });

  it('una falla se dice y se puede reintentar', async () => {
    let calls = 0;
    const found = fakeSearch({
      search: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('network') : ok({ rows: [FOUND()], total: 1 }));
      },
    });
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
    expect(await screen.findByText(/No hubo conexión con el servidor/)).toBeInTheDocument();
    await user.click(
      screen.getAllByRole('button', { name: 'Intentar de nuevo' }).at(0) as HTMLElement,
    );
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('muestra el cargando mientras espera', () => {
    const found = fakeSearch({ search: () => new Promise(() => undefined) });
    render(<OrdersSection api={fakeApi()} searchApi={found} />);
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
