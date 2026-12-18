// @vitest-environment jsdom
// Administración, una sola pantalla (láminas 2 y 11). Lo que espera a alguien con sus enlaces, la gráfica y las ventas por
// instructor, cómo va cada panel, los dos cajones de la derecha y la guarda de rol. La nube es un objeto falso con datos de
// prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePreferences } from '@/app/preferences';
import type { FeatureFlag } from '@/config/featureFlags';
import { formatMxn } from '@/data/admin/courses/money';
import type { SalesInsightsApi } from '@/data/admin/sales/types';
import { adminText } from '@/i18n/admin';
import { t } from '@/i18n/es-MX';
import { invoicesText } from '@/i18n/invoices';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import type { StatusReaders } from '@/features/shared/panels/panelStatus';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { AdminBoardScreen } from './AdminBoardScreen';
import { NO_ATTENTION, type Attention } from './attention';

const holder = vi.hoisted((): { cloud: unknown; flags: Set<string> } => ({
  cloud: null,
  flags: new Set(),
}));
vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve(holder.cloud) };
});
vi.mock('@/config/featureFlags', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, isFeatureEnabled: (name: FeatureFlag) => holder.flags.has(name) };
});

vi.setConfig({ testTimeout: 30_000 });
const before = usePreferences.getState().role;
beforeEach(() => {
  usePreferences.setState({ role: 'admin' });
  holder.cloud = null;
  holder.flags = new Set();
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  usePreferences.setState({ role: before });
});

const text = boardsText.admin;
const top = adminBoardText;
const { adminSales, adminAlerts, adminCourses, adminPeople } = panelsNav.paths;
const FLAGGED = [text.panels.coupons, text.panels.reviews, text.panels.alumni, text.panels.blog];

// Sin lecturas, para probar lo demás. Lo que dice cada una se prueba en adminStatus.test.ts
const NO_STATUS: StatusReaders = {};

const fakeSales = () => ({
  series: vi.fn<SalesInsightsApi['series']>(() =>
    Promise.resolve({
      ok: true,
      value: {
        bucket: 'month',
        points: [
          { start: '2027-01-01T06:00:00Z', incomeMxn: 100, students: 2 },
          { start: '2027-02-01T06:00:00Z', incomeMxn: 250, students: 3 },
        ],
        totalMxn: 350,
        previousMxn: null,
      },
    }),
  ),
  byInstructor: vi.fn<SalesInsightsApi['byInstructor']>(() =>
    Promise.resolve({
      ok: true,
      value: [
        {
          instructorId: 'i1',
          name: 'Instructora de prueba',
          students: 12,
          promoterPct: 20,
          refundPct: 2,
          royaltyMxn: 30,
          balanceMxn: 270,
        },
        {
          instructorId: null,
          name: null,
          students: 1,
          promoterPct: 0,
          refundPct: 100,
          royaltyMxn: 0,
          balanceMxn: -4,
        },
      ],
    }),
  ),
  royalty: vi.fn<SalesInsightsApi['royalty']>(() => Promise.resolve({ ok: true, value: [] })),
  saveRoyalty: vi.fn<SalesInsightsApi['saveRoyalty']>(() =>
    Promise.resolve({ ok: true, value: true }),
  ),
  royaltySplit: vi.fn<SalesInsightsApi['royaltySplit']>(() =>
    Promise.resolve({
      ok: true,
      value: [
        { label: 'Parte A', amountMxn: 18 },
        { label: 'Parte B', amountMxn: 12 },
      ],
    }),
  ),
  order: vi.fn<SalesInsightsApi['order']>(() => Promise.resolve({ ok: true, value: null })),
});

const show = (
  attention: Partial<Attention> | null = {},
  path: string = panelsNav.paths.admin,
  status: StatusReaders = NO_STATUS,
  sales: SalesInsightsApi = fakeSales(),
) => {
  const load = vi.fn(() => Promise.resolve({ ...NO_ATTENTION, ...attention }));
  render(
    <MemoryRouter initialEntries={[path]}>
      {attention === null ? (
        <AdminBoardScreen status={status} sales={sales} />
      ) : (
        <AdminBoardScreen load={load} status={status} sales={sales} />
      )}
    </MemoryRouter>,
  );
  return load;
};
const board = () => screen.getByRole('group', { name: text.panelsLabel });
const panel = (title: string) => within(board()).getByRole('button', { name: title });
const line = () => screen.getAllByRole('status')[0] as HTMLElement;

describe('AdminBoardScreen', () => {
  it('lleva un solo título y los paneles cerrados, en orden y cada uno con su pista', async () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: text.title })).toBeInTheDocument();
    const headers = within(board()).getAllByRole('button');
    expect(headers.map((header) => header.getAttribute('data-panel-header'))).toEqual([
      'cursos',
      'personas',
      'ventas',
      'comisiones',
      'proximos',
      'sitio',
      'funciones',
      'bitacora',
    ]);
    for (const header of headers) expect(header).toHaveAttribute('aria-expanded', 'false');
    expect(
      within(board()).getByRole('button', { name: text.panels.people.title }),
    ).toHaveAccessibleDescription(text.panels.people.hint);
    expect(await screen.findByText(text.nothing)).toBeInTheDocument();
  });

  it('cupones, reseñas, exalumnos y blog salen solo con su bandera prendida', async () => {
    show();
    await screen.findByText(text.nothing);
    for (const panel of FLAGGED) {
      expect(within(board()).queryByRole('button', { name: panel.title })).not.toBeInTheDocument();
    }
    cleanup();
    holder.flags = new Set(['courseCart', 'courseReviews', 'alumniReviews', 'blog']);
    show();
    await screen.findByText(text.nothing);
    for (const panel of FLAGGED) {
      expect(within(board()).getByRole('button', { name: panel.title })).toBeInTheDocument();
    }
  });

  it('lo que espera a alguien sale en una línea, y cada cosa lleva a su panel', async () => {
    show({ approvals: 4, profiles: 1, refunds: 2, charges: 1, invoices: 3, alerts: 1 });
    expect(await screen.findByText(text.attentionLabel)).toBeInTheDocument();
    const links = within(line()).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      [text.approvals(4), adminCourses],
      [text.profiles(1), adminPeople],
      [text.refunds(2), adminSales],
      [text.charges(1), adminSales],
      [text.invoices(3), adminSales],
      [text.alerts(1), adminAlerts],
    ]);
    expect(screen.queryByText(text.nothing)).not.toBeInTheDocument();
    // Cada panel dice lo suyo. Ventas junta las tres cosas de dinero
    expect(panel(text.panels.courses.title)).toHaveAccessibleDescription(text.approvals(4));
    expect(panel(text.panels.people.title)).toHaveAccessibleDescription(text.profiles(1));
    expect(panel(text.panels.sales.title)).toHaveAccessibleDescription(text.status.toSolve(6));
    const card = within(screen.getByRole('region', { name: top.alerts.title }));
    expect(card.getByText(top.alerts.toReview(1))).toBeInTheDocument();
  });

  it('un solo aviso dice cuál es, y con varios o uno que no conoce da la cuenta', async () => {
    show({ alerts: 1, alertKind: 'checkout_failed' });
    expect(
      await screen.findByRole('link', {
        name: panelsLaneText.courseAdmin.alerts.kinds.checkout_failed ?? '',
      }),
    ).toHaveAttribute('href', adminAlerts);
    cleanup();
    show({ alerts: 1, alertKind: 'algo_nuevo' });
    expect(await screen.findByRole('link', { name: text.alerts(1) })).toBeInTheDocument();
  });

  it('cada panel dice cómo va en lugar de su pista, y lo que no se pudo saber la deja', async () => {
    const status: StatusReaders = {
      [panelsNav.adminPanels.courses]: () =>
        Promise.resolve({ status: 'Faltan 5 precios en 2 cursos', alert: true }),
      [panelsNav.adminPanels.commissions]: () => Promise.resolve(null),
      [panelsNav.adminPanels.waitlist]: () => Promise.reject(new Error('sin red')),
    };
    show({}, panelsNav.paths.admin, status);
    await waitFor(() => {
      expect(panel(text.panels.courses.title)).toHaveAccessibleDescription(
        'Faltan 5 precios en 2 cursos',
      );
    });
    expect(panel(text.panels.commissions.title)).toHaveAccessibleDescription(
      text.panels.commissions.hint,
    );
    expect(panel(text.panels.waitlist.title)).toHaveAccessibleDescription(
      text.panels.waitlist.hint,
    );
  });

  it('solo nombra lo que tiene algo, y sin nada lo dice, sin enlaces, también en los paneles', async () => {
    show({ invoices: 1 });
    expect(await screen.findByRole('link', { name: text.invoices(1) })).toBeInTheDocument();
    expect(within(line()).getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText(top.alerts.none)).toBeInTheDocument();
    cleanup();
    show();
    expect(await screen.findByText(text.nothing)).toBeInTheDocument();
    expect(screen.queryByText(text.attentionLabel)).not.toBeInTheDocument();
    expect(within(line()).queryByRole('link')).not.toBeInTheDocument();
    expect(panel(text.panels.sales.title)).toHaveAccessibleDescription(text.status.nothingToSolve);
  });

  it('si algo no se pudo revisar no dice que no hay nada, y se puede revisar otra vez', async () => {
    const user = userEvent.setup();
    const load = vi
      .fn()
      .mockResolvedValueOnce({ ...NO_ATTENTION, incomplete: true })
      .mockResolvedValue(NO_ATTENTION);
    render(
      <MemoryRouter>
        <AdminBoardScreen load={load} status={NO_STATUS} sales={fakeSales()} />
      </MemoryRouter>,
    );
    expect(await screen.findByText(text.incomplete)).toBeInTheDocument();
    expect(panel(text.panels.sales.title)).toHaveAccessibleDescription(text.panels.sales.hint);
    expect(screen.queryByText(text.nothing)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: text.checkAgain }));
    expect(await screen.findByText(text.nothing)).toBeInTheDocument();
    expect(screen.queryByText(text.incomplete)).not.toBeInTheDocument();
  });

  it('mientras cuenta no dice que no hay nada', () => {
    render(
      <MemoryRouter>
        <AdminBoardScreen
          load={() => new Promise(() => undefined)}
          status={NO_STATUS}
          sales={fakeSales()}
        />
      </MemoryRouter>,
    );
    expect(line()).toBeEmptyDOMElement();
  });

  it('el enlace de los avisos y Abrir pestaña abren el cajón de la derecha, y al cerrarlo el panel sigue abierto', async () => {
    const user = userEvent.setup();
    show({ alerts: 2 }, adminSales);
    await user.click(await screen.findByRole('link', { name: text.alerts(2) }));
    const drawer = await screen.findByRole('dialog', { name: top.alerts.title });
    expect(
      within(drawer).getByLabelText(panelsLaneText.courseAdmin.alerts.showResolved),
    ).toBeVisible();
    await user.click(within(drawer).getByRole('button', { name: top.alerts.close }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(panel(text.panels.sales.title)).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: top.alerts.openTab }));
    expect(await screen.findByRole('dialog', { name: top.alerts.title })).toBeVisible();
  });

  it('las ventas por instructor dicen la regalía, a quién le toca y lo que cobra cada quien', async () => {
    const user = userEvent.setup();
    const sales = fakeSales();
    show({}, panelsNav.paths.admin, NO_STATUS, sales);
    const card = within(screen.getByRole('region', { name: top.byInstructor.title }));
    const line = within(
      (await card.findByText('Instructora de prueba')).closest('tr') as HTMLElement,
    );
    expect(line.getByText('12')).toBeVisible();
    expect(line.getByText(formatMxn(30))).toBeVisible();
    expect(card.getByText(top.byInstructor.noInstructor)).toBeVisible();
    expect(
      await card.findByText(
        top.byInstructor.split([`Parte A ${formatMxn(18)}`, `Parte B ${formatMxn(12)}`]),
      ),
    ).toBeVisible();
    expect(card.getByText(top.byInstructor.period(top.sales.rangeNames.MAX))).toBeVisible();
    // Un botón de periodo mueve la gráfica y la tabla a la vez
    await user.click(screen.getByRole('button', { name: `1M, ${top.sales.rangeNames['1M']}` }));
    await waitFor(() => {
      expect(sales.byInstructor).toHaveBeenLastCalledWith('1M');
    });
    expect(card.getByText(top.byInstructor.period(top.sales.rangeNames['1M']))).toBeVisible();
    expect(sales.series).toHaveBeenLastCalledWith('1M');
    expect(sales.royaltySplit).toHaveBeenLastCalledWith('1M');
    await user.click(card.getByRole('button', { name: top.byInstructor.close }));
    expect(card.queryByText('Instructora de prueba')).not.toBeVisible();
  });

  it('sin regalía capturada dice dónde se pone', async () => {
    const sales = fakeSales();
    sales.royaltySplit.mockResolvedValue({ ok: true, value: [] });
    show({}, panelsNav.paths.admin, NO_STATUS, sales);
    expect(await screen.findByText(top.byInstructor.noRoyalty)).toBeVisible();
  });

  it('marcar una factura en Ventas vuelve a contar lo que espera', async () => {
    const row = {
      id: 'f1',
      user_id: 'u1',
      alias: 'Alumna de prueba',
      account_email: null,
      payment_id: null,
      amount_mxn: null,
      paid_at: null,
      plan: null,
      method: null,
      rfc: 'XAXX010101000',
      legal_name: 'Razón de prueba',
      tax_regime: '605',
      postal_code: '97000',
      cfdi_use: 'D10',
      email: 'prueba@ejemplo.mx',
      status: 'pending',
      admin_note: null,
      created_at: '2027-01-12T12:00:00Z',
      issued_at: null,
      total: 1,
    };
    let issued = false;
    holder.cloud = {
      rpc: vi.fn((name: string) => {
        if (name === 'admin_set_invoice_status') issued = true;
        const replies: Record<string, unknown> = {
          admin_invoice_requests: issued ? [] : [row],
          admin_pending_counts: { lessons: 0, subjects: 0 },
          admin_people_counts: { active_students: 0, active_instructors: 0, profiles_to_review: 0 },
        };
        return Promise.resolve({ data: replies[name] ?? [], error: null });
      }),
    };
    const user = userEvent.setup();
    // Sin cuentas inyectadas, para que cuente con lo mismo que lee el panel
    show(null, adminSales);
    expect(await screen.findByRole('link', { name: text.invoices(1) })).toHaveAttribute(
      'href',
      adminSales,
    );
    await user.click(
      await screen.findByRole('button', { name: invoicesText.admin.invoices.markIssued }),
    );
    // Marcar emitida pide confirmar
    await user.click(
      screen.getByRole('button', {
        name: panelsLaneText.courseAdmin.confirms.invoiceIssued.confirm,
      }),
    );
    expect(await screen.findByText(text.nothing)).toBeInTheDocument();
    expect(within(board()).getByRole('button', { name: text.panels.sales.title })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(
      screen.getByText(invoicesText.admin.invoices.markedIssued('Alumna de prueba')),
    ).toBeInTheDocument();
  });

  it('Ventas trae plegados los cobros que entraron, y no los lee hasta que se abren', async () => {
    const payment = {
      id: 'p1',
      user_id: 'u1',
      alias: 'Alumna de prueba',
      plan: null,
      purpose: 'course',
      method: 'card',
      provider: 'stripe',
      amount_mxn: 2.5,
      discount_mxn: null,
      promotion_code: null,
      status: 'paid',
      paid_at: '2027-01-12T12:00:00Z',
      created_at: '2027-01-12T12:00:00Z',
      total: 1,
    };
    const rpc = vi.fn((name: string) =>
      Promise.resolve({ data: name === 'admin_recent_payments' ? [payment] : [], error: null }),
    );
    holder.cloud = { rpc };
    const user = userEvent.setup();
    show({}, adminSales);
    const extras = panelsLaneText.courseAdmin.salesExtras;
    const fold = await screen.findByText(extras.paymentsTitle);
    // El buscador de compras sí se lee al abrir Ventas
    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith('admin_search_orders', expect.anything());
    });
    expect(rpc).not.toHaveBeenCalledWith('admin_recent_payments', expect.anything());
    await user.click(fold);
    const card = await screen.findByRole('region', { name: invoicesText.admin.payments.title });
    expect(await within(card).findByText(/Alumna de prueba/)).toBeInTheDocument();
    expect(within(card).getByText(invoicesText.admin.payments.statuses.paid ?? '')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('admin_recent_payments', { p_limit: 50, p_offset: 0 });
    // Un cobro de curso no se devuelve desde aquí. Eso va por las devoluciones de arriba
    expect(
      within(card).queryByRole('button', { name: invoicesText.admin.payments.markRefunded }),
    ).not.toBeInTheDocument();
  });

  it('Sitio y registros abre los errores del navegador y cómo nos conocieron', async () => {
    holder.cloud = { rpc: vi.fn(() => Promise.resolve({ data: [], error: null })) };
    show({}, `${panelsNav.paths.admin}#${panelsNav.adminPanels.site}`);
    expect(panel(text.panels.site.title)).toHaveAttribute('aria-expanded', 'true');
    expect(
      await screen.findByRole('region', { name: adminText.clientErrors.title }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: t.accounts.admin.sources.title }),
    ).toBeInTheDocument();
  });

  it('es de admin y de dueño. Los demás no ven paneles ni se cuenta nada', async () => {
    for (const role of ['student', 'physician'] as const) {
      usePreferences.setState({ role });
      const load = show({ refunds: 2 });
      expect(screen.getByText(t.access.description)).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: text.panelsLabel })).not.toBeInTheDocument();
      expect(load).not.toHaveBeenCalled();
      cleanup();
    }
    usePreferences.setState({ role: 'owner' });
    const load = show({ refunds: 2 });
    expect(board()).toBeInTheDocument();
    await waitFor(() => {
      expect(load).toHaveBeenCalledTimes(1);
    });
  });
});
