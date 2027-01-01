// @vitest-environment jsdom
// Administración. El menú con sus apartados y sus banderas, lo que espera a alguien con sus enlaces, la gráfica y las ventas
// por instructor, cómo va cada apartado, lo que se conserva al cambiar de uno a otro y la guarda de rol. La nube es un
// objeto falso con datos de prueba. Las tarjetas de Inicio se prueban en home/AdminHomeSection.test.tsx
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
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import type { StatusReaders } from '@/features/shared/panels/panelStatus';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { AdminBoardScreen } from './AdminBoardScreen';
import { FAILED_EMAILS_PATH } from './adminPlaces';
import { NO_ATTENTION, type Attention } from './attention';
import type { AdminHomeReaders } from './home/homeData';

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
const { adminApprovals, adminInvoices, adminOrders, adminPromoters } = panelsNav.paths;

// Los dos apartados que Por atender espera, leídos y sin nada pendiente. Lo que dice cada uno se prueba en adminStatus.test.ts
const NO_STATUS: StatusReaders = {
  [panelsNav.adminPanels.courses]: () =>
    Promise.resolve({ status: boardsText.admin.status.allPriced }),
  [panelsNav.adminPanels.commissions]: () =>
    Promise.resolve({ status: boardsText.admin.status.nothingToPay }),
};

// Las tarjetas que leen por su lado, sin nada que decir
const missing = () => Promise.resolve({ ok: false as const, missing: true });
const NO_READERS: AdminHomeReaders = {
  glance: missing,
  pending: missing,
  students: missing,
  top: missing,
  videos: missing,
  errors: missing,
  deletions: missing,
};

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
        <AdminBoardScreen status={status} sales={sales} readers={NO_READERS} />
      ) : (
        <AdminBoardScreen load={load} status={status} sales={sales} readers={NO_READERS} />
      )}
    </MemoryRouter>,
  );
  return load;
};
const menu = () => screen.getByRole('navigation', { name: text.panelsLabel });
const entry = (title: string) =>
  within(menu()).getByRole('link', { name: new RegExp(`^${title}( \\d+ por atender)?$`) });
const card = (title: string) => within(screen.getByRole('region', { name: title }));
const attention = () => card(panelHomeText.admin.attention.title);

describe('AdminBoardScreen', () => {
  it('abre en Inicio, con un solo título, y el menú trae cada apartado con su dirección', async () => {
    show();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: text.title })).toBeInTheDocument();
    const links = within(menu()).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/',
      ...['', '/cursos', '/ventas', '/personas', '/avisos', '/ajustes'].map(
        (end) => `/admin${end}`,
      ),
    ]);
    expect(entry(panelFrameText.home)).toHaveAttribute('aria-current', 'page');
    expect(links.filter((link) => link.hasAttribute('aria-current'))).toHaveLength(1);
    expect(await screen.findByText(text.nothing)).toBeInTheDocument();
  });

  it('con todo prendido son ocho apartados, y Comunidad y Blog salen solo con su bandera', async () => {
    holder.flags = new Set([
      'courseCart',
      'courseSupport',
      'courseReviews',
      'alumniReviews',
      'blog',
    ]);
    show();
    await screen.findByText(text.nothing);
    expect(
      within(menu())
        .getAllByRole('link')
        .slice(1)
        .map((link) => link.textContent.trim()),
    ).toEqual([
      'Inicio',
      'Cursos',
      'Ventas',
      'Personas',
      'Comunidad',
      'Por revisar',
      'Blog',
      'Ajustes',
    ]);
    cleanup();
    holder.flags = new Set();
    show();
    await screen.findByText(text.nothing);
    for (const { title } of [text.sections.community, text.sections.blog]) {
      expect(within(menu()).queryByRole('link', { name: title })).not.toBeInTheDocument();
    }
  });

  it.each([
    ['blog', text.title, panelFrameText.home],
    ['resenas', text.title, panelFrameText.home],
    ['cupones', text.sections.courses.title, text.sections.courses.title],
  ])('apagado con su bandera, /admin/%s no se abre y lleva a %s', async (id, heading, active) => {
    show({}, `${panelsNav.paths.admin}/${id}`);
    expect(entry(active)).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    if (active === text.sections.courses.title)
      await screen.findByRole('tab', { name: text.tabs.prices });
    expect(screen.queryByRole('tab', { name: text.tabs.coupons })).toBeNull();
  });

  it.each([
    ['cupones', text.sections.courses.title, text.tabs.coupons],
    ['proximos', text.sections.courses.title, text.tabs.waitlist],
    ['comisiones', text.sections.sales.title, text.tabs.payments],
    ['seguimiento', text.sections.community.title, text.tabs.support],
    ['resenas', text.sections.community.title, text.tabs.reviews],
    ['exalumnos', text.sections.community.title, text.tabs.alumni],
    ['funciones', text.sections.settings.title, text.tabs.features],
    ['reglas', text.sections.settings.title, text.tabs.rules],
    ['aprobar', text.sections.courses.title, text.tabs.approvals],
    ['bitacora', text.sections.settings.title, text.tabs.log],
    ['sitio', text.sections.settings.title, text.tabs.site],
  ])('/admin/%s y /admin#%s de antes abren %s en su pestaña', async (id, title, tab) => {
    holder.flags = new Set(['courseCart', 'courseSupport', 'courseReviews', 'alumniReviews']);
    for (const old of [`${panelsNav.paths.admin}/${id}`, `${panelsNav.paths.admin}#${id}`]) {
      show({}, old);
      expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
      expect(entry(title)).toHaveAttribute('aria-current', 'page');
      expect(await screen.findByRole('tab', { name: tab })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      cleanup();
    }
  });

  it('Pagos dice cómo va con los promotores, y trae las regalías y las comisiones', async () => {
    const status: StatusReaders = {
      [panelsNav.adminPanels.commissions]: () =>
        Promise.resolve({ status: text.status.nothingToPay }),
    };
    const user = userEvent.setup();
    show({}, panelsNav.paths.adminCommissions, status);
    expect(
      await screen.findByRole('heading', { name: royaltyTaxesText.report.title }),
    ).toBeVisible();
    // Las comisiones no se dicen del lado de los instructores
    expect(screen.queryByText(text.status.nothingToPay)).toBeNull();
    await user.click(
      screen.getByRole('button', { name: panelsLaneText.courseAdmin.payments.promoters }),
    );
    expect(
      await screen.findByRole('heading', { name: text.panels.commissions.title }),
    ).toBeVisible();
    expect(await screen.findByText(text.status.nothingToPay)).toBeVisible();
  });

  it('lo que espera a alguien sale en Inicio, y cada cosa lleva a su apartado', async () => {
    show({ approvals: 4, profiles: 1, refunds: 2, charges: 1, invoices: 3, emails: 2, alerts: 1 });
    await attention().findByRole('link', { name: text.approvals(4) });
    const links = attention().getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      [top.home.attention.refundsToResolve(2), adminSales],
      [text.charges(1), adminSales],
      [text.invoices(3), adminInvoices],
      [text.approvals(4), adminApprovals],
      [text.profiles(1), adminPeople],
      [text.alerts(1), adminAlerts],
      [text.emails(2), FAILED_EMAILS_PATH],
    ]);
    expect(screen.queryByText(text.nothing)).not.toBeInTheDocument();
    // El menú dice cuánto espera en cada apartado. Ventas junta las tres cosas de dinero
    expect(entry(text.sections.courses.title)).toHaveTextContent(panelFrameText.pending(4));
    expect(entry(text.sections.people.title)).toHaveTextContent(panelFrameText.pending(1));
    expect(entry(text.sections.sales.title)).toHaveTextContent(panelFrameText.pending(6));
    expect(entry(text.sections.settings.title)).toHaveTextContent(panelFrameText.pending(2));
    expect(entry(text.sections.review.title)).toHaveTextContent(panelFrameText.pending(1));
  });

  it('un solo aviso dice cuál es, y con varios o uno que no conoce da la cuenta', async () => {
    show({ alerts: 1, alertKinds: ['course_refund_failed'] });
    expect(
      await screen.findByRole('link', {
        name: panelsLaneText.courseAdmin.alerts.kinds.course_refund_failed ?? '',
      }),
    ).toHaveAttribute('href', adminAlerts);
    cleanup();
    show({ alerts: 1, alertKinds: ['algo_nuevo'] });
    expect(await screen.findByRole('link', { name: text.alerts(1) })).toBeInTheDocument();
  });

  it('los precios que faltan salen en Por atender, y lo que no se pudo saber pide revisar otra vez', async () => {
    const commissions = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ status: text.status.nothingToPay });
    const status: StatusReaders = {
      [panelsNav.adminPanels.courses]: () =>
        Promise.resolve({ status: 'Faltan 5 precios en 2 cursos', alert: true }),
      [panelsNav.adminPanels.commissions]: commissions,
      [panelsNav.adminPanels.waitlist]: () => Promise.reject(new Error('sin red')),
    };
    const user = userEvent.setup();
    show({}, panelsNav.paths.admin, status);
    expect(
      await attention().findByRole('link', { name: 'Faltan 5 precios en 2 cursos' }),
    ).toHaveAttribute('href', adminCourses);
    expect(await attention().findByText(text.incomplete)).toBeVisible();
    // Los próximos cursos no se pudieron leer, así que no se dice nada de ellos
    expect(screen.queryByText(/^Próximos cursos,/)).not.toBeInTheDocument();
    await user.click(attention().getByRole('button', { name: text.checkAgain }));
    await waitFor(() => {
      expect(attention().queryByText(text.incomplete)).not.toBeInTheDocument();
    });
    expect(attention().getAllByRole('link')).toHaveLength(1);
  });

  it('lo que se debe a promotores sale en Por atender y los registrados en el renglón final', async () => {
    const status: StatusReaders = {
      [panelsNav.adminPanels.courses]: () => Promise.resolve({ status: text.status.allPriced }),
      [panelsNav.adminPanels.commissions]: () =>
        Promise.resolve({ status: text.status.toPay(formatMxn(12.5), 2) }),
      [panelsNav.adminPanels.waitlist]: () =>
        Promise.resolve({ status: text.status.registered(3) }),
    };
    show({}, panelsNav.paths.admin, status);
    expect(
      await attention().findByRole('link', { name: text.status.toPay(formatMxn(12.5), 2) }),
    ).toHaveAttribute('href', adminPromoters);
    expect(attention().getAllByRole('link')).toHaveLength(1);
    expect(
      card(top.home.rest.title).getByRole('link', {
        name: top.home.rest.waitlist(text.status.registered(3)),
      }),
    ).toBeVisible();
  });

  it('solo nombra lo que tiene algo, y sin nada lo dice, sin enlaces', async () => {
    show({ invoices: 1 });
    expect(await screen.findByRole('link', { name: text.invoices(1) })).toBeInTheDocument();
    expect(attention().getAllByRole('link')).toHaveLength(1);
    cleanup();
    show();
    expect(await screen.findByText(text.nothing)).toBeInTheDocument();
    expect(attention().queryByRole('link')).not.toBeInTheDocument();
  });

  it('si algo no se pudo revisar no dice que no hay nada, y se puede revisar otra vez', async () => {
    const user = userEvent.setup();
    const load = vi
      .fn()
      .mockResolvedValueOnce({ ...NO_ATTENTION, incomplete: true })
      .mockResolvedValue(NO_ATTENTION);
    render(
      <MemoryRouter>
        <AdminBoardScreen load={load} status={NO_STATUS} sales={fakeSales()} readers={NO_READERS} />
      </MemoryRouter>,
    );
    expect(await screen.findByText(text.incomplete)).toBeInTheDocument();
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
          readers={NO_READERS}
        />
      </MemoryRouter>,
    );
    expect(attention().getByRole('status')).toHaveTextContent(text.counting);
    expect(screen.queryByText(text.nothing)).not.toBeInTheDocument();
  });

  it('el enlace de los avisos abre su apartado completo, sin recargar ni perder el menú', async () => {
    const user = userEvent.setup();
    show({ alerts: 2 });
    const before = menu();
    await user.click(await screen.findByRole('link', { name: text.alerts(2) }));
    expect(
      screen.getByRole('heading', { level: 1, name: text.sections.review.title }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: panelsLaneText.courseAdmin.alerts.showResolved }),
    ).toBeVisible();
    expect(entry(text.sections.review.title)).toHaveAttribute('aria-current', 'page');
    expect(menu()).toBe(before);
  });

  it('las direcciones de antes, con # de por medio, abren su apartado', async () => {
    show({}, `${panelsNav.paths.admin}#${panelsNav.adminDrawers.alerts}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: text.sections.review.title }),
    ).toBeInTheDocument();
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
    expect(card.getByText(top.byInstructor.period(top.sales.rangeNames['1M']))).toBeVisible();
    // Un botón de periodo mueve la gráfica y la tabla a la vez
    await user.click(screen.getByRole('radio', { name: /^MAX,/ }));
    await waitFor(() => {
      expect(sales.byInstructor).toHaveBeenLastCalledWith('MAX');
    });
    expect(card.getByText(top.byInstructor.period(top.sales.rangeNames.MAX))).toBeVisible();
    expect(sales.series).toHaveBeenLastCalledWith('MAX');
    expect(sales.royaltySplit).toHaveBeenLastCalledWith('MAX');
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
    show(null, adminInvoices);
    await waitFor(() => {
      expect(entry(text.sections.sales.title)).toHaveTextContent(panelFrameText.pending(1));
    });
    await user.click(
      await screen.findByRole('button', { name: invoicesText.admin.invoices.markIssued }),
    );
    // Marcar emitida pide confirmar
    await user.click(
      screen.getByRole('button', {
        name: panelsLaneText.courseAdmin.confirms.invoiceIssued.confirm,
      }),
    );
    await waitFor(() => {
      expect(entry(text.sections.sales.title)).not.toHaveTextContent(panelFrameText.pending(1));
    });
    expect(entry(text.sections.sales.title)).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByText(invoicesText.admin.invoices.markedIssued('Alumna de prueba')),
    ).toBeInTheDocument();
  });

  it('Ventas no trae los cobros de planes y pases, que son de la otra edición', async () => {
    const rpc = vi.fn(() => Promise.resolve({ data: [], error: null }));
    holder.cloud = { rpc };
    show({}, adminOrders);
    // El buscador de compras sí se lee al abrir Ventas
    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith('admin_search_orders', expect.anything());
    });
    expect(rpc).not.toHaveBeenCalledWith('admin_recent_payments', expect.anything());
    expect(
      screen.queryByRole('region', { name: invoicesText.admin.payments.title }),
    ).not.toBeInTheDocument();
  });

  it('Sitio y registros abre los errores del navegador y cómo nos conocieron', async () => {
    holder.cloud = { rpc: vi.fn(() => Promise.resolve({ data: [], error: null })) };
    show({}, `${panelsNav.paths.admin}/${panelsNav.adminPanels.site}`);
    expect(await screen.findByRole('tab', { name: text.tabs.site })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(entry(text.sections.settings.title)).toHaveAttribute('aria-current', 'page');
    expect(
      await screen.findByRole('region', { name: adminText.clientErrors.title }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: t.accounts.admin.sources.title }),
    ).toBeInTheDocument();
  });

  it('es de admin y de dueño. Los demás no ven el menú ni se cuenta nada', async () => {
    for (const role of ['student', 'physician'] as const) {
      usePreferences.setState({ role });
      const load = show({ refunds: 2 });
      expect(screen.getByText(t.access.description)).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: text.panelsLabel })).not.toBeInTheDocument();
      expect(load).not.toHaveBeenCalled();
      cleanup();
    }
    usePreferences.setState({ role: 'owner' });
    const load = show({ refunds: 2 });
    expect(menu()).toBeInTheDocument();
    await waitFor(() => {
      expect(load).toHaveBeenCalledTimes(1);
    });
  });
});
