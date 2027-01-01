// @vitest-environment jsdom
// Las cinco pestañas de Ventas. Cuál abre según la dirección, las cuentas, y el camino a una compra o a lo pendiente
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { orderSearchApi } from '@/data/admin/orders/api';
import type { PanelSection } from '@/features/shared/panels/panelSections';
import { PanelPlaceContext } from '@/features/shared/panels/panelPlace';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { DETAIL, FOUND, listing } from '../orderSearchFakes';
import { targetState } from '../panelTarget';
import { SalesTabs } from './SalesTabs';
import { U, api, incident, request } from './refundFakes';
import type { CourseRefundsApi } from './refundsApi';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve({ rpc }) };
});
vi.mock('../payments/PaymentsTab', () => ({ PaymentsTab: () => <p>Pagos de prueba</p> }));

vi.setConfig({ testTimeout: 30_000 });
const copy = panelsLaneText.courseAdmin.salesDesk;
const orders = panelsLaneText.courseAdmin.orders;
const refunds = commerceLaneText.refunds.admin;
const sales = panelsNav.paths.adminSales;
const ids = panelsNav.adminTabs.sales;

const SECTION = {
  id: 'ventas',
  title: 'Ventas',
  tabs: [
    { id: ids.orders, label: 'Compras', title: 'Compras' },
    { id: ids.payments, label: 'Pagos', title: 'Pagos', hint: 'Pista de Pagos' },
  ],
} as unknown as PanelSection;

function Where() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="where">{search}</output>
      <output data-testid="path">{pathname}</output>
      <button
        onClick={() => {
          void navigate(-1);
        }}
      >
        Atrás
      </button>
    </>
  );
}
/** Como Administración, que esconde el apartado al pasar a otro y no lo quita */
function Place({ section, children }: { section: PanelSection; children: ReactNode }) {
  const hidden = useLocation().pathname !== sales;
  return (
    <div hidden={hidden}>
      <PanelPlaceContext value={{ section, visit: 1, hidden, keepVisited: true, lines: {} }}>
        {children}
      </PanelPlaceContext>
    </div>
  );
}
const where = () => screen.getByTestId('where').textContent;

function show(
  path: string | { pathname: string; search?: string; state?: unknown },
  fake: CourseRefundsApi = api([]),
  section: PanelSection = SECTION,
) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <Place section={section}>
        <SalesTabs refunds={fake} readSettings={() => Promise.resolve({ ok: true, value: {} })} />
      </Place>
      <Where />
    </MemoryRouter>,
  );
  return user;
}
const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(`^${name}`) });

beforeEach(() => {
  stubViewport('wide');
  rpc.mockReset();
  rpc.mockResolvedValue({ data: [], error: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SalesTabs', () => {
  it('abre en Por resolver con su cuenta, y las demás no piden sus datos', async () => {
    show(sales, api([request(), request({ requestId: 'x', status: 'refunded' })], [incident]));
    expect(
      await screen.findByRole('heading', { name: `${refunds.pendingTitle} (1)` }),
    ).toBeInTheDocument();
    expect(tab(copy.tabs.toSolve)).toHaveAttribute('aria-selected', 'true');
    expect(tab(copy.tabs.toSolve)).toHaveTextContent('2');
    expect(screen.getAllByRole('tab')).toHaveLength(5);
    expect(rpc).not.toHaveBeenCalledWith('admin_search_orders', expect.anything());
  });

  it('cada pestaña tiene su dirección, y Pagos conserva la suya', async () => {
    const user = show(`${sales}?ver=facturas`);
    expect(tab(copy.tabs.invoices)).toHaveAttribute('aria-selected', 'true');
    await user.click(tab(copy.tabs.refunds));
    expect(where()).toBe('?ver=devoluciones');
    await user.click(tab('Pagos'));
    expect(where()).toBe(`?tab=${ids.payments}`);
    expect(await screen.findByText('Pagos de prueba')).toBeVisible();
    // Lo de al lado son comisiones, que no tocan a los instructores
    expect(screen.queryByText('Pista de Pagos')).toBeNull();
    await user.click(tab(orders.title));
    expect(where()).toBe('?ver=compras');
    await user.click(tab(copy.tabs.toSolve));
    expect(where()).toBe('');
    expect(await screen.findByText(refunds.nothingPending)).toBeVisible();
  });

  it('del lado de los promotores, Pagos dice cómo van las comisiones', async () => {
    show(`${sales}?tab=${ids.payments}&de=promotores`);
    expect(await screen.findByText('Pagos de prueba')).toBeVisible();
    expect(screen.getByText('Pista de Pagos')).toBeVisible();
  });

  it('sin la bandera de Pagos salen cuatro', () => {
    show(sales, api([]), { ...SECTION, tabs: SECTION.tabs?.slice(0, 1) });
    expect(screen.getAllByRole('tab')).toHaveLength(4);
  });

  it('un enlace a una compra abre Compras con esa compra', async () => {
    show({ pathname: sales, state: targetState({ orderId: U }) });
    expect(tab(orders.title)).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('button', { name: orders.showAll })).toBeInTheDocument();
  });

  it('desde un cobro por revisar se llega a su compra', async () => {
    const user = show(sales, api([], [incident]));
    await user.click(await screen.findByRole('link', { name: /compra/i }));
    await waitFor(() => {
      expect(tab(orders.title)).toHaveAttribute('aria-selected', 'true');
    });
    expect(await screen.findByRole('button', { name: orders.showAll })).toBeInTheDocument();
  });

  it('al volver a Por resolver se lee otra vez sin quitar lo que había', async () => {
    let rows = [request()];
    const loadQueue = vi.fn(() => Promise.resolve({ ok: true as const, value: rows }));
    const user = show(sales, api([], [], { loadQueue }));
    await screen.findByText('Mediastino');
    await user.click(tab(copy.tabs.invoices));
    rows = [request(), request({ requestId: 'n', title: 'Tórax' })];
    await user.click(tab(copy.tabs.toSolve));
    expect(screen.getByText('Mediastino')).toBeInTheDocument();
    expect(await screen.findByText('Tórax')).toBeInTheDocument();
    expect(loadQueue).toHaveBeenCalledTimes(2);
  });

  it('lo que se escribió en el buscador de Compras sigue ahí al regresar', async () => {
    const user = show(`${sales}?ver=compras`);
    await user.type(await screen.findByLabelText(orders.search.emailLabel), 'ana@x.mx');
    await user.click(tab(copy.tabs.toSolve));
    await user.click(tab(orders.title));
    expect(screen.getByLabelText(orders.search.emailLabel)).toHaveValue('ana@x.mx');
  });

  describe('el cajón se cierra al salir de ahí', () => {
    const openOrder = async (fake?: CourseRefundsApi) => {
      vi.spyOn(orderSearchApi, 'search').mockImplementation(
        listing([FOUND({ status: 'paid' })]).search,
      );
      vi.spyOn(orderSearchApi, 'detail').mockResolvedValue({
        ok: true,
        value: DETAIL({ refund: null, reversal: null, dispute: null }),
      });
      const user = show(`${sales}?ver=compras`, fake);
      const opener = await screen.findByRole('button', { name: /^Ver el detalle/ });
      await user.click(opener);
      return { user, opener, drawer: await screen.findByRole('dialog') };
    };
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('al ir a Por resolver', async () => {
      const { user, opener, drawer } = await openOrder(api([]));
      const inside = within(drawer);
      await user.click(await inside.findByRole('button', { name: copy.refundOrder.button }));
      await user.type(inside.getByLabelText(refunds.exceptionNote), 'Cobro doble');
      await user.click(inside.getByRole('button', { name: refunds.exceptionOpen }));
      await user.click(await inside.findByRole('button', { name: copy.refundOrder.seeToSolve }));
      expect(where()).toBe('');
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(opener).not.toHaveFocus();
      // Al regresar tampoco vuelve a salir
      await user.click(tab(orders.title));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('al abrir la ficha de la persona', async () => {
      const { user, opener, drawer } = await openOrder();
      await user.click(within(drawer).getByRole('link'));
      expect(screen.getByTestId('path')).toHaveTextContent(panelsNav.paths.adminPeople);
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(opener).not.toHaveFocus();
    });

    it('cerrado a mano, el foco regresa a su botón', async () => {
      const { user, opener } = await openOrder();
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(opener).toHaveFocus();
      });
    });

    it('con Atrás desde Devolver una compra', async () => {
      const user = show(sales);
      await user.click(tab(copy.tabs.refunds));
      await user.click(await screen.findByRole('button', { name: refunds.exceptionTitle }));
      await screen.findByRole('dialog');
      // El botón del navegador queda fuera del cajón, que atrapa los clics
      screen.getByText('Atrás').click();
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(tab(copy.tabs.toSolve)).toHaveAttribute('aria-selected', 'true');
    });
  });

  it('resolver desde Devoluciones lleva a Por resolver', async () => {
    const user = show(`${sales}?ver=devoluciones`, api([request()]));
    const table = await screen.findByRole('table');
    await user.click(within(table).getByRole('button', { name: /^Resolver/ }));
    expect(where()).toBe('');
    expect(await screen.findByRole('button', { name: /^Aprobar/ })).toBeVisible();
  });
});
