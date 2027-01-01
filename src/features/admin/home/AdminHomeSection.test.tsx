// @vitest-environment jsdom
// Inicio de Administración. Las cuentas de cada tarjeta con sus bordes, y la pantalla con datos, vacía, con pocos datos y
// con una tarjeta caída que no se lleva a las demás. Todos los datos son inventados
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatMxn } from '@/data/admin/courses/money';
import type { FoundOrder } from '@/data/admin/orders/types';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import type { SalesInsightsApi, SalesSeries } from '@/data/admin/sales/types';
import type { ClientErrorRow } from '@/data/cloud/clientErrors';
import type { AdminDeletions, DeletionRequest } from '@/data/courses/deletion/types';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { boardsText } from '@/i18n/lanes/boards';
import { panelDataText } from '@/i18n/lanes/panelData';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { panelsLaneText } from '@/i18n/lanes/panels';
import type { PanelStatus } from '@/features/shared/panels/panelStatus';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { FAILED_EMAILS_PATH } from '../adminPlaces';
import { NO_ATTENTION, type Attention } from '../attention';
import { AdminHomeContext } from './homeContext';
import { AdminHomeSection } from './AdminHomeSection';
import {
  errorCountsOf,
  glanceOf,
  newStudentsOf,
  pendingOf,
  readDeletionRequests,
  readNewStudentsCard,
  topSellersOf,
  TOP_MIN_ORDERS,
  type AdminHomeReaders,
} from './homeData';

vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve(null) };
});
vi.setConfig({ testTimeout: 30_000 });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const text = panelHomeText.admin;
const home = adminBoardText.home;
const { paths } = panelsNav;
const NOW = new Date('2027-02-10T18:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

const order = (over: Partial<FoundOrder>): FoundOrder => ({
  id: 'o1',
  userId: 'u1',
  alias: 'Alumna de prueba',
  email: null,
  kind: 'subject',
  title: 'Curso A',
  listPriceMxn: 10,
  creditsAppliedMxn: 0,
  chargedMxn: 10,
  method: 'card',
  status: 'paid',
  createdAt: daysAgo(1),
  paidAt: daysAgo(1),
  incidentCount: 0,
  discountMxn: 0,
  provider: null,
  couponCode: null,
  checkoutId: null,
  expiresAt: null,
  ...over,
});
const series = (days: number): SalesSeries => ({
  bucket: 'day',
  points: Array.from({ length: days }, (_, i) => ({
    start: daysAgo(days - 1 - i),
    incomeMxn: 1,
    students: 1,
  })),
  totalMxn: days,
  previousMxn: 0,
});
const student = (id: string, days: number): DirectoryRow => ({
  userId: id,
  alias: `alias ${id}`,
  fullName: null,
  email: null,
  university: null,
  role: 'student',
  promoter: false,
  courses: 0,
  createdAt: daysAgo(days),
});

describe('cuentas de Inicio', () => {
  it('hoy y los 7 días salen de sumar los días de la serie', () => {
    expect(glanceOf(series(32))).toEqual({ todayMxn: 1, weekMxn: 7 });
  });

  it('si no llegaron todas las pendientes no da un total corto', () => {
    const rows = [order({ id: 'a' }), order({ id: 'b' })];
    expect(pendingOf(rows, 2).amountMxn).toBe(20);
    expect(pendingOf(rows, 3).amountMxn).toBeNull();
  });

  it('cuenta los alumnos de 7 y de 30 días, y dice cuando puede haber más', () => {
    const rows = [student('a', 1), student('b', 6), student('c', 20), student('d', 40)];
    expect(newStudentsOf({ rows, total: 4 }, NOW)).toMatchObject({
      week: 2,
      month: 3,
      weekMore: false,
      monthMore: false,
    });
    expect(newStudentsOf({ rows: rows.slice(0, 3), total: 90 }, NOW)).toMatchObject({
      monthMore: true,
      weekMore: false,
    });
  });

  it('los alumnos nuevos salen de la base sin las migradas, y con la base de antes de Personas', async () => {
    const counted = {
      week: 1,
      month: 3,
      weekMigrated: 0,
      monthMigrated: 120,
      latest: [{ id: 'a', name: null, createdAt: daysAgo(1) }],
    };
    const listed = vi.fn(() =>
      Promise.resolve({ ok: true as const, value: { rows: [student('a', 1)], total: 1 } }),
    );
    expect(
      await readNewStudentsCard(() => Promise.resolve({ ok: true, value: counted }), listed, NOW),
    ).toEqual({
      ok: true,
      value: {
        week: 1,
        month: 3,
        weekMore: false,
        monthMore: false,
        latest: counted.latest,
        migrated: { week: 0, month: 120 },
      },
    });
    expect(listed).not.toHaveBeenCalled();
    // Sin la función cuenta con Personas, que no sabe cuáles son migradas
    const before = await readNewStudentsCard(
      () => Promise.resolve({ ok: false, reason: 'unavailable' }),
      listed,
      NOW,
    );
    expect(before).toMatchObject({ ok: true, value: { week: 1, month: 1 } });
    expect(before.ok && before.value.migrated).toBeUndefined();
    // Una falla de la función se dice, no se cubre con el conteo de antes
    listed.mockClear();
    expect(
      await readNewStudentsCard(
        () => Promise.resolve({ ok: false, reason: 'failed' }),
        listed,
        NOW,
      ),
    ).toEqual({ ok: false });
    expect(listed).not.toHaveBeenCalled();
  });

  it('lo más vendido junta por producto y deja fuera lo que no se pagó en el periodo', () => {
    const rows = [
      order({ id: '1' }),
      order({ id: '2', title: 'Curso B' }),
      order({ id: '3', title: 'Curso B' }),
      order({ id: '4', paidAt: daysAgo(60) }),
      order({ id: '5', paidAt: null }),
    ];
    const top = topSellersOf(rows, rows.length, daysAgo(29).slice(0, 10));
    expect(top.orders).toBe(3);
    expect(top.rows.map((row) => [row.title, row.orders])).toEqual([
      ['Curso B', 2],
      ['Curso A', 1],
    ]);
  });

  it('los errores de hace más de 7 días no cuentan', () => {
    const row = (days: number, occurrences: number, fingerprint: string) =>
      ({ last_seen: daysAgo(days), occurrences, fingerprint }) as ClientErrorRow;
    expect(errorCountsOf([row(1, 3, 'a'), row(2, 1, 'a'), row(9, 50, 'b')], NOW)).toMatchObject({
      times: 4,
      kinds: 1,
      lastSeen: daysAgo(1),
    });
  });
});

/** Los apartados que Por atender espera, ya leídos y sin nada pendiente */
const CLEAR: Record<string, PanelStatus | null> = {
  cursos: { status: boardsText.admin.status.allPriced },
  comisiones: { status: boardsText.admin.status.nothingToPay },
};
const ok =
  <T,>(value: T) =>
  () =>
    Promise.resolve({ ok: true as const, value });
const EMPTY: AdminHomeReaders = {
  glance: ok({ todayMxn: 0, weekMxn: 0 }),
  pending: ok({ total: 0, amountMxn: 0, latest: [] }),
  students: ok({ week: 0, month: 0, weekMore: false, monthMore: false, latest: [] }),
  top: ok({ orders: 0, capped: false, rows: [] }),
  videos: ok({ failed: 0, review: 0, processing: 0 }),
  errors: ok({ times: 0, kinds: 0, more: false, lastSeen: null }),
  deletions: ok(0),
};
const sales = {
  series: () => Promise.resolve({ ok: true, value: series(32) }),
  byInstructor: () => Promise.resolve({ ok: true, value: [] }),
  royaltySplit: () => Promise.resolve({ ok: true, value: [] }),
} as unknown as SalesInsightsApi;

interface Extra {
  attention?: Partial<Attention>;
  lines?: Record<string, PanelStatus | null>;
  /** Cómo van los precios. Por omisión lo mismo que dice el apartado de Cursos */
  prices?: PanelStatus | null | undefined;
  recount?: () => void;
}
const show = (
  readers: Partial<AdminHomeReaders> = {},
  api = sales,
  { attention = {}, lines = CLEAR, prices = lines.cursos, recount = vi.fn() }: Extra = {},
) =>
  render(
    <MemoryRouter>
      <AdminHomeContext
        value={{
          attention: { ...NO_ATTENTION, ...attention },
          lines,
          prices,
          version: 0,
          recount,
          sales: api,
          readers: { ...EMPTY, ...readers },
        }}
      >
        <AdminHomeSection />
      </AdminHomeContext>
    </MemoryRouter>,
  );
const card = (title: string) => within(screen.getByRole('region', { name: title }));
const figures = () => card(home.figures.title);
const tile = (label: string) => figures().getByRole('link', { name: new RegExp(`^${label}`) });

describe('AdminHomeSection', () => {
  it('sin nada lo dice en corto y cada cifra abre de dónde sale', async () => {
    show();
    await waitFor(() => {
      expect(tile(home.figures.pending)).toHaveTextContent('0');
    });
    expect(tile(home.figures.pending)).not.toHaveClass('bg-warning-soft');
    for (const [label, to] of [
      [panelDataText.home.withAccess, paths.adminPeople],
      [home.figures.newAccounts, paths.adminPeople],
      [home.figures.paid, paths.adminOrders],
      [home.figures.pending, paths.adminOrders],
    ] as const) {
      expect(tile(label)).toHaveAttribute('href', to);
    }
    // Sin la lectura no se inventa un cero
    expect(tile(panelDataText.home.withAccess)).toHaveTextContent(home.figures.unread);
    expect(card(home.top.title).getByText(text.top.empty)).toBeVisible();
    const rest = card(home.rest.title);
    expect(rest.getByRole('link', { name: home.rest.videosOk })).toHaveAttribute(
      'href',
      paths.adminCourses,
    );
    expect(rest.getByRole('link', { name: home.rest.errorsOk })).toHaveAttribute(
      'href',
      paths.adminSite,
    );
  });

  it('con datos da las cifras de cada una', async () => {
    show(
      {
        pending: ok(pendingOf([order({ status: 'pending', paidAt: null })], 1)),
        videos: ok({ failed: 1, review: 0, processing: 2 }),
        errors: ok({ times: 4, kinds: 1, more: false, lastSeen: null }),
      },
      sales,
      {
        attention: { activeStudents: 1234 },
        lines: { ...CLEAR, proximos: { status: '3 personas' } },
      },
    );
    const income = card(home.income.title);
    expect(await income.findByText(formatMxn(7))).toBeVisible();
    // Lo del último mes es la cifra de la gráfica, así que aquí no se repite
    expect(income.queryByText(formatMxn(32))).toBeNull();
    expect(card(adminBoardText.sales.title).getAllByText(formatMxn(32))[0]).toBeVisible();
    expect(tile(panelDataText.home.withAccess)).toHaveTextContent('1,234');
    expect(tile(home.figures.pending)).toHaveTextContent(home.figures.dueAmount(formatMxn(10)));
    // Solo lo que espera a alguien lleva color
    expect(tile(home.figures.pending)).toHaveClass('bg-warning-soft');
    expect(tile(panelDataText.home.withAccess)).not.toHaveClass('bg-warning-soft');
    const rest = card(home.rest.title);
    expect(rest.getByText(text.videos.failed(1))).toBeVisible();
    expect(rest.getByText(home.rest.videosWorking(2))).toBeVisible();
    expect(rest.queryByText(home.rest.videosOk)).toBeNull();
    expect(rest.getByText(home.rest.errors(4, false))).toBeVisible();
    expect(rest.getByRole('link', { name: home.rest.waitlist('3 personas') })).toBeVisible();
  });

  it('los ingresos van justo después de Por atender, antes de la gráfica, y se puede publicar un aviso', async () => {
    show();
    await card(home.income.title).findByText('Hoy');
    const order = screen
      .getAllByRole('region')
      .map((region) => region.querySelector('h2')?.textContent)
      .filter(Boolean);
    expect(order.slice(0, 3)).toEqual([
      text.attention.title,
      home.income.title,
      adminBoardText.sales.title,
    ]);
    expect(card(home.rest.title).getByRole('link', { name: home.rest.notice })).toHaveAttribute(
      'href',
      '/admin/avisos?tab=aviso',
    );
  });

  it('en una ventana de 640 las ventas por instructor van apiladas, con Balance a la vista', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: Number(/min-width: (\d+)rem/.exec(query)?.[1] ?? 99) * 16 <= 640,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const row = {
      instructorId: 'i1',
      name: 'Instructora de prueba',
      students: 2,
      promoterPct: 0,
      refundPct: 0,
      royaltyMxn: 3,
      balanceMxn: 21,
    };
    show({}, { ...sales, byInstructor: () => Promise.resolve({ ok: true, value: [row] }) });
    const list = card(adminBoardText.byInstructor.title);
    expect(await list.findByText(formatMxn(21))).toBeVisible();
    expect(list.getByText(adminBoardText.byInstructor.columns.balance)).toBeVisible();
    expect(list.queryByRole('table')).toBeNull();
  });

  it('las cuentas nuevas dicen aparte las migradas, y sin el dato que pueden ir dentro', async () => {
    const students = { week: 1, month: 2, weekMore: false, monthMore: false, latest: [] };
    show({ students: ok({ ...students, migrated: { week: 5, month: 120 } }) });
    expect(await figures().findByText(home.figures.migrated(120))).toBeVisible();
    expect(tile(home.figures.newAccounts)).toHaveTextContent('2');
    expect(figures().queryByText(home.figures.mayIncludeMigrated)).toBeNull();
    cleanup();
    show({ students: ok({ ...students, migrated: { week: 0, month: 0 } }) });
    await waitFor(() => {
      expect(tile(home.figures.newAccounts)).toHaveTextContent('2');
    });
    expect(figures().queryByText(home.figures.migrated(0))).toBeNull();
    expect(figures().queryByText(home.figures.mayIncludeMigrated)).toBeNull();
    cleanup();
    show({ students: ok({ ...students, monthMore: true }) });
    expect(await figures().findByText(home.figures.mayIncludeMigrated)).toBeVisible();
    expect(tile(home.figures.newAccounts)).toHaveTextContent(home.figures.atLeast(2, true));
  });

  it('con muy pocas compras lo más vendido sigue calibrando', async () => {
    show({ top: ok({ orders: TOP_MIN_ORDERS - 1, capped: false, rows: [] }) });
    expect(await card(home.top.title).findByText(new RegExp(text.top.unit))).toBeVisible();
  });

  it('lo más vendido nombra tres y junta lo demás, y las partes suman el total', async () => {
    const rows = ['A', 'B', 'C', 'D'].map((title, i) => ({
      key: title,
      title: `Curso ${title}`,
      orders: 5 - i,
      incomeMxn: 1,
    }));
    show({ top: ok({ orders: 14, capped: false, rows }) });
    const list = within(await card(home.top.title).findByRole('list'));
    expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      `Curso A ${text.top.share(5, 36)}`,
      `Curso B ${text.top.share(4, 29)}`,
      `Curso C ${text.top.share(3, 21)}`,
      `${home.top.rest} ${text.top.share(2, 14)}`,
    ]);
  });

  it('una parte caída y una gráfica que truena no se llevan a las demás, y se reintenta', async () => {
    const user = userEvent.setup();
    const students = vi
      .fn<AdminHomeReaders['students']>()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockImplementation(EMPTY.students);
    show({ students }, { ...sales, series: () => Promise.reject(new Error('sin red')) });
    expect(await figures().findByRole('alert')).toHaveTextContent(panelFrameText.card.failed);
    expect(tile(home.figures.newAccounts)).toHaveTextContent(home.figures.unread);
    expect(await card(home.income.title).findByRole('alert')).toBeVisible();
    expect(await card(adminBoardText.sales.title).findByRole('alert')).toBeVisible();
    expect(tile(home.figures.pending)).toHaveTextContent('0');
    await user.click(figures().getByRole('button'));
    await waitFor(() => {
      expect(tile(home.figures.newAccounts)).toHaveTextContent('0');
    });
    expect(figures().queryByRole('alert')).toBeNull();
  });
});

describe('Por atender', () => {
  const board = boardsText.admin;
  const links = () =>
    card(text.attention.title)
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]);

  it('va por zonas, con cuánto dinero es y a dónde se resuelve', async () => {
    show({ deletions: ok(1) }, sales, {
      attention: {
        approvals: 4,
        profiles: 1,
        refunds: 3,
        refundsToPay: 1,
        charges: 1,
        amounts: { refundsToResolve: 30, refundsToPay: 10 },
        invoices: 3,
        emails: 2,
        alumniReviews: 2,
      },
      lines: {
        cursos: { status: `${board.approvals(4)} • Faltan 5 precios`, alert: true },
        comisiones: { status: '$12 en comisiones' },
      },
      prices: { status: 'Faltan 5 precios', alert: true },
    });
    await card(text.attention.title).findByRole('heading', { name: home.attention.zones.sales });
    expect(links()).toEqual([
      [`${home.attention.refundsToResolve(2)} ${formatMxn(30)}`, paths.adminSales],
      [`${home.attention.refundsToPay(1)} ${formatMxn(10)}`, paths.adminSales],
      [board.charges(1), paths.adminSales],
      [board.invoices(3), paths.adminInvoices],
      ['$12 en comisiones', paths.adminPromoters],
      [board.approvals(4), paths.adminApprovals],
      [board.deletions(1), `${paths.adminApprovals}&filtro=eliminaciones`],
      ['Faltan 5 precios', paths.adminCourses],
      [board.profiles(1), paths.adminPeople],
      [home.attention.alumniReviews(2), '/admin/exalumnos'],
      [board.emails(2), FAILED_EMAILS_PATH],
    ]);
    // La zona dice solo su nombre. Su número sumaba cosas que el menú no cuenta y no cuadraba con él
    expect(
      card(text.attention.title)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(Object.values(home.attention.zones));
  });

  it('una zona sin nada no sale, y no deber comisiones no espera a nadie', async () => {
    show({}, sales, {
      attention: { invoices: 1 },
      lines: CLEAR,
    });
    await card(text.attention.title).findByRole('link', { name: board.invoices(1) });
    expect(links()).toHaveLength(1);
    expect(card(text.attention.title).getAllByRole('heading', { level: 3 })).toHaveLength(1);
  });

  it.each([
    ['cursos', 'los precios'],
    ['comisiones', 'las comisiones'],
  ])('con %s en camino sigue contando, y si falla dice que falta revisar', async (id) => {
    const recount = vi.fn();
    const user = userEvent.setup();
    const coming = Object.fromEntries(Object.entries(CLEAR).filter(([key]) => key !== id));
    show({}, sales, { attention: { invoices: 1 }, lines: coming });
    // Lo que ya llegó se ve, sin afirmar que es todo
    expect(
      await card(text.attention.title).findByRole('link', { name: board.invoices(1) }),
    ).toBeVisible();
    expect(card(text.attention.title).getByText(board.counting)).toBeVisible();
    cleanup();
    show({}, sales, { lines: coming });
    await waitFor(() => {
      expect(tile(home.figures.pending)).toHaveTextContent('0');
    });
    expect(card(text.attention.title).getByText(board.counting)).toBeVisible();
    expect(card(text.attention.title).queryByText(board.nothing)).toBeNull();
    cleanup();
    show({}, sales, { lines: { ...CLEAR, [id]: null }, recount });
    expect(await card(text.attention.title).findByText(board.incomplete)).toBeVisible();
    expect(card(text.attention.title).queryByText(board.nothing)).toBeNull();
    await user.click(card(text.attention.title).getByRole('button', { name: board.checkAgain }));
    expect(recount).toHaveBeenCalledTimes(1);
  });

  it('los avisos van por su nombre, los iguales juntos y los demás en cuenta', async () => {
    const name = panelsLaneText.courseAdmin.alerts.kinds.course_refund_failed ?? '';
    const kind = 'course_refund_failed';
    show({}, sales, { attention: { alerts: 6, alertKinds: [kind, kind, 'algo_nuevo'] } });
    await card(text.attention.title).findByRole('heading', { level: 3 });
    expect(links()).toEqual([
      [home.attention.repeated(name, 2), paths.adminAlerts],
      [home.attention.moreAlerts(4), paths.adminAlerts],
    ]);
    cleanup();
    show({}, sales, { attention: { alerts: 1, alertKinds: ['algo_nuevo'] } });
    await card(text.attention.title).findByRole('heading', { level: 3 });
    expect(links()).toEqual([[board.alerts(1), paths.adminAlerts]]);
  });
});

describe('Ventas', () => {
  const copy = adminBoardText.sales;
  const chart = () => card(copy.title);

  it('empieza en lo acumulado del último mes y cambia de vista', async () => {
    const user = userEvent.setup();
    show();
    expect(
      await chart().findByText(copy.heading(copy.running, copy.rangeNames['1M'])),
    ).toBeVisible();
    expect(chart().getByText(`${copy.income} ${copy.point.day}`)).toBeVisible();
    expect(
      chart().getByRole('img', { name: copy.caption(copy.running, copy.rangeNames['1M']) }),
    ).toBeVisible();
    expect(chart().getByText(copy.fromZero)).toBeVisible();
    await user.click(chart().getByRole('button', { name: copy.students }));
    expect(chart().getByText(`${copy.buyers} ${copy.point.day}`)).toBeVisible();
  });

  it('los ocho periodos se pueden elegir y cada uno pide el suyo, también a la tabla', async () => {
    stubViewport('wide');
    const user = userEvent.setup();
    const api = {
      ...sales,
      series: vi.fn<SalesInsightsApi['series']>(() =>
        Promise.resolve({ ok: true, value: series(32) }),
      ),
      byInstructor: vi.fn<SalesInsightsApi['byInstructor']>(() =>
        Promise.resolve({ ok: true, value: [] }),
      ),
    };
    show({}, api);
    const ranges = within(await chart().findByRole('group', { name: 'Periodo de la gráfica' }));
    for (const range of ['1D', '5D', '6M', 'YTD', '1A', '5A', 'MAX', '1M'] as const) {
      const radio = ranges.getByRole('radio', { name: new RegExp(`^${range},`) });
      expect(radio).toBeEnabled();
      await user.click(radio);
      await waitFor(() => {
        expect(api.byInstructor).toHaveBeenLastCalledWith(range);
      });
      expect(api.series).toHaveBeenCalledWith(range);
      expect(
        await chart().findByRole('heading', { level: 3, name: copy.rangeNames[range] }),
      ).toBeVisible();
    }
  });
});

describe('La cifra de Ventas', () => {
  const copy = adminBoardText.sales;
  const chart = () => screen.getByRole('region', { name: copy.title });
  /** El encabezado de la gráfica. En reposo lleva el total, y al recorrer un punto, el suyo con su fecha */
  const head = () => within(chart().querySelector('section section > div') as HTMLElement);
  const api = {
    ...sales,
    series: () => Promise.resolve({ ok: true, value: { ...series(4), previousMxn: 2 } }),
  } as unknown as SalesInsightsApi;

  it('en reposo da el total con una sola comparación, también por día', async () => {
    const user = userEvent.setup();
    show({}, api);
    await within(chart()).findByRole('img');
    const change = copy.more('100%', '+$2.00');
    for (const view of [copy.running, copy.per.day]) {
      await user.click(within(chart()).getByRole('button', { name: view }));
      expect(head().getByText(formatMxn(4))).toBeVisible();
      expect(within(chart()).getAllByText(change)).toHaveLength(1);
    }
    // Los alumnos no se suman ni se comparan con dinero. Va el último punto con su fecha
    await user.click(within(chart()).getByRole('button', { name: copy.students }));
    expect(head().getByText(copy.studentsValue(1))).toBeVisible();
    expect(head().getByText('10 de febrero de 2027')).toBeVisible();
    expect(within(chart()).queryByText(change)).toBeNull();
  });

  it('con la serie al detalle, un año con ventas y hoy sin ninguna no dice cero alumnos', async () => {
    const user = userEvent.setup();
    const sold = new Set([10, 200]);
    const points = series(366).points.map((point, i) => ({
      ...point,
      incomeMxn: sold.has(i) ? 2 : 0,
      students: sold.has(i) ? 2 : 0,
      sales: sold.has(i) ? 4 : 0,
    }));
    // Los alumnos de cada semana salen de la serie de cinco años, que la base ya da por semana
    const weeks = points.filter((_, i) => i % 7 === 0).map((point) => ({ ...point, students: 2 }));
    show({}, {
      ...sales,
      series: (range: string) =>
        Promise.resolve({
          ok: true,
          value: {
            bucket: range === '5A' ? 'week' : 'day',
            points: range === '5A' ? weeks : points,
            totalMxn: 4,
            previousMxn: 0,
            totalSales: 8,
            previousSales: 0,
            // Uno de los dos compró en las dos fechas
            totalStudents: 3,
            previousStudents: 0,
          },
        }),
    } as unknown as SalesInsightsApi);
    await within(chart()).findByRole('img');
    expect(
      within(chart()).getByText(
        `${copy.income} ${copy.point.week} ${panelDataText.sales.total(8)}`,
      ),
    ).toBeVisible();
    await user.click(within(chart()).getByRole('button', { name: copy.students }));
    expect(head().getByText(copy.studentsValue(3))).toBeVisible();
    expect(head().queryByText(copy.studentsValue(0))).toBeNull();
    expect(head().queryByText('10 de febrero de 2027')).toBeNull();
    expect(within(chart()).getByText(`${copy.buyers} ${copy.point.week}`)).toBeVisible();
  });

  it('al recorrer un punto van su valor y su fecha, sin la comparación del periodo', async () => {
    const user = userEvent.setup();
    show({}, api);
    const image = await within(chart()).findByRole('img');
    const change = copy.more('100%', '+$2.00');
    const range = copy.rangeNames['1M'];
    expect(head().getByRole('heading', { level: 3 })).toHaveTextContent(range);
    expect(head().queryByText(/de febrero de 2027/)).toBeNull();
    image.focus();
    await user.keyboard('{ArrowLeft}');
    expect(head().getByText(/de febrero de 2027/)).toBeVisible();
    expect(head().getByRole('heading', { level: 3 })).toHaveTextContent(
      copy.heading(copy.running, range),
    );
    expect(head().queryByText(change)).toBeNull();
    await user.keyboard('{Escape}');
    expect(head().getByText(change)).toBeVisible();
  });
});

describe('solicitudes para eliminar cursos en Por atender', () => {
  const board = boardsText.admin;
  const attention = () => card(text.attention.title);
  const listOf = (n: number) =>
    vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        value: {
          pending: Array.from({ length: n }, () => ({}) as DeletionRequest),
          removed: [],
        } satisfies AdminDeletions,
      }),
    );

  it.each([
    [1, '1 solicitud para eliminar un curso'],
    [2, '2 solicitudes para eliminar cursos'],
  ])('con %i pendientes lo dice y lleva a la cola con solo las solicitudes', async (n, label) => {
    const list = listOf(n);
    show({ deletions: () => readDeletionRequests({ list }, true) });
    expect(await attention().findByRole('link', { name: label })).toHaveAttribute(
      'href',
      `${panelsNav.paths.adminApprovals}&filtro=eliminaciones`,
    );
    expect(attention().queryByText(board.nothing)).toBeNull();
  });

  it('con cero pendientes no sale nada', async () => {
    const list = listOf(0);
    show({ deletions: () => readDeletionRequests({ list }, true) });
    expect(await attention().findByText(board.nothing)).toBeVisible();
    expect(attention().queryByRole('link')).toBeNull();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('con la bandera apagada no llama al servidor', async () => {
    const list = listOf(3);
    show({ deletions: () => readDeletionRequests({ list }, false) });
    expect(await attention().findByText(board.nothing)).toBeVisible();
    expect(list).not.toHaveBeenCalled();
  });

  it.each([
    [
      'contesta con falla',
      () => Promise.resolve({ ok: false as const, reason: 'network' as const }),
    ],
    ['truena', () => Promise.reject(new Error('sin red'))],
  ])('si la lectura %s, dice que falta revisar y deja reintentar', async (_, list) => {
    show({ deletions: () => readDeletionRequests({ list }, true) });
    expect(await attention().findByText(board.incomplete)).toBeVisible();
    expect(attention().getByRole('button', { name: board.checkAgain })).toBeVisible();
    expect(attention().queryByText(board.nothing)).toBeNull();
    expect(tile(home.figures.pending)).toHaveTextContent('0');
  });

  it('sin la función en el servidor no falta revisar nada', async () => {
    const list = () => Promise.resolve({ ok: false as const, reason: 'unavailable' as const });
    show({ deletions: () => readDeletionRequests({ list }, true) });
    expect(await attention().findByText(board.nothing)).toBeVisible();
    expect(attention().queryByText(board.incomplete)).toBeNull();
  });
});
