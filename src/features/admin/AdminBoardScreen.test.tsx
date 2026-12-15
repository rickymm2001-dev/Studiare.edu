// @vitest-environment jsdom
// Administración, una sola pantalla. Lo que espera a alguien con sus enlaces, los avisos junto a cada panel, los paneles
// que dependen de una bandera y la guarda de rol. La nube es un objeto falso con datos de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePreferences } from '@/app/preferences';
import type { FeatureFlag } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';
import { invoicesText } from '@/i18n/invoices';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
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
const { adminSales, adminAlerts } = panelsNav.paths;
const FLAGGED = [text.panels.coupons, text.panels.reviews, text.panels.profiles, text.panels.blog];

const show = (attention: Partial<Attention> | null = {}, path: string = panelsNav.paths.admin) => {
  const load = vi.fn(() => Promise.resolve({ ...NO_ATTENTION, ...attention }));
  render(
    <MemoryRouter initialEntries={[path]}>
      {attention === null ? <AdminBoardScreen /> : <AdminBoardScreen load={load} />}
    </MemoryRouter>,
  );
  return load;
};
const board = () => screen.getByRole('group', { name: text.panelsLabel });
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
      'avisos',
      'ajustes',
    ]);
    for (const header of headers) expect(header).toHaveAttribute('aria-expanded', 'false');
    expect(
      within(board()).getByRole('button', { name: text.panels.people.title }),
    ).toHaveAccessibleDescription(text.panels.people.hint);
    expect(await screen.findByText(text.nothing)).toBeInTheDocument();
  });

  it('cupones, reseñas, perfiles y blog salen solo con su bandera prendida', async () => {
    show();
    await screen.findByText(text.nothing);
    for (const panel of FLAGGED) {
      expect(within(board()).queryByRole('button', { name: panel.title })).not.toBeInTheDocument();
    }
    cleanup();
    holder.flags = new Set(['courseCart', 'courseReviews', 'instructorProfiles', 'blog']);
    show();
    await screen.findByText(text.nothing);
    for (const panel of FLAGGED) {
      expect(within(board()).getByRole('button', { name: panel.title })).toBeInTheDocument();
    }
  });

  it('lo que espera a alguien sale en una línea, y cada cosa lleva a su panel', async () => {
    show({ refunds: 2, charges: 1, invoices: 3, alerts: 1 });
    expect(await screen.findByText(text.attentionLabel)).toBeInTheDocument();
    const links = within(line()).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      [text.refunds(2), adminSales],
      [text.charges(1), adminSales],
      [text.invoices(3), adminSales],
      [text.alerts(1), adminAlerts],
    ]);
    expect(screen.queryByText(text.nothing)).not.toBeInTheDocument();
    // El encabezado de Ventas junta las tres cosas de dinero y el de Avisos lleva las suyas
    expect(
      within(board()).getByRole('button', {
        name: `${text.panels.sales.title} ${text.toSolve(6)}`,
      }),
    ).toBeInTheDocument();
    expect(
      within(board()).getByRole('button', {
        name: `${text.panels.alerts.title} ${text.alerts(1)}`,
      }),
    ).toBeInTheDocument();
  });

  it('solo nombra lo que tiene algo, y sin nada lo dice, sin enlaces ni avisos en los paneles', async () => {
    show({ invoices: 1 });
    expect(await screen.findByRole('link', { name: text.invoices(1) })).toBeInTheDocument();
    expect(within(line()).getAllByRole('link')).toHaveLength(1);
    expect(
      within(board()).getByRole('button', { name: text.panels.alerts.title }),
    ).toBeInTheDocument();
    cleanup();
    show();
    expect(await screen.findByText(text.nothing)).toBeInTheDocument();
    expect(screen.queryByText(text.attentionLabel)).not.toBeInTheDocument();
    expect(within(line()).queryByRole('link')).not.toBeInTheDocument();
    expect(
      within(board()).getByRole('button', { name: text.panels.sales.title }),
    ).toBeInTheDocument();
  });

  it('si algo no se pudo revisar no dice que no hay nada, y se puede revisar otra vez', async () => {
    const user = userEvent.setup();
    const nada = { refunds: 0, charges: 0, invoices: 0, alerts: 0 };
    const load = vi
      .fn()
      .mockResolvedValueOnce({ ...nada, incomplete: true })
      .mockResolvedValue(nada);
    render(
      <MemoryRouter>
        <AdminBoardScreen load={load} />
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
        <AdminBoardScreen load={() => new Promise(() => undefined)} />
      </MemoryRouter>,
    );
    expect(line()).toBeEmptyDOMElement();
  });

  it('el enlace de los avisos abre ese panel ahí mismo', async () => {
    const user = userEvent.setup();
    show({ alerts: 2 });
    await user.click(await screen.findByRole('link', { name: text.alerts(2) }));
    const header = within(board()).getByRole('button', {
      name: `${text.panels.alerts.title} ${text.alerts(2)}`,
    });
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(
      await screen.findByLabelText(panelsLaneText.courseAdmin.alerts.showResolved),
    ).toBeVisible();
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
        const data = name === 'admin_invoice_requests' && !issued ? [row] : [];
        return Promise.resolve({ data, error: null });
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
    expect(await screen.findByText(text.nothing)).toBeInTheDocument();
    expect(within(board()).getByRole('button', { name: text.panels.sales.title })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(
      screen.getByText(invoicesText.admin.invoices.markedIssued('Alumna de prueba')),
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
