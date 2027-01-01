// @vitest-environment jsdom
// Bitácora. Con una API falsa, sin tocar la nube. Lista quién, qué, cuándo y sobre qué, filtra por tipo y por fechas, va
// por páginas, abre el historial de precios de un renglón y, si el servidor no tiene la función, lo dice sin romperse.
// Los montos son datos de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PriceHistoryEntry } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import { ACTION_LOG_PAGE_SIZE } from '@/data/admin/log/actionLogApi';
import type { ActionLogApi, ActionLogEntry, ActionLogResult } from '@/data/admin/log/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { showDate } from '../courseAdminDates';
import { fail, ok } from '../courseAdminFakeApi';
import { ActionLogPanel } from './ActionLogPanel';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const copy = adminSettingsText.log;
const prices = adminSettingsText.prices;
const PRODUCT = '11111111-1111-4111-8111-111111111111';
const PRICE = '22222222-2222-4222-8222-222222222222';
const AT = '2027-03-01T10:00:00+00:00';

const entry = (patch: Partial<ActionLogEntry> = {}): ActionLogEntry => ({
  at: AT,
  source: 'panel',
  action: 'coupon_created',
  group: 'coupons',
  actorAlias: 'Admin de prueba',
  actorRole: 'admin',
  targetAlias: null,
  targetLabel: 'CUPONDEPRUEBA',
  targetId: null,
  detail: {},
  ...patch,
});

const priceRow = entry({
  action: 'price_added',
  group: 'prices',
  targetLabel: 'Curso de prueba',
  targetId: PRICE,
  detail: { product: PRODUCT, amount_mxn: 12, before_amount_mxn: 10 },
});
const roleRow = entry({
  action: 'role_changed',
  source: 'role',
  group: 'roles',
  actorAlias: 'Dueña de prueba',
  actorRole: 'owner',
  targetAlias: 'Persona de prueba',
  targetLabel: null,
  detail: { old_role: 'student', new_role: 'instructor' },
});

function fakeLog(rows: ActionLogEntry[] = [entry(), priceRow, roleRow], total = rows.length) {
  const list = vi.fn<ActionLogApi['list']>(() => Promise.resolve(ok({ rows, total })));
  return { list } satisfies ActionLogApi;
}

const history: PriceHistoryEntry[] = [
  {
    id: PRICE,
    amountMxn: 12,
    billing: 'one_time',
    validFrom: AT,
    stripePriceId: null,
    createdBy: null,
    isCurrent: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    amountMxn: 10,
    billing: 'one_time',
    validFrom: '2027-01-01T10:00:00+00:00',
    stripePriceId: null,
    createdBy: null,
    isCurrent: false,
  },
];

const table = async () => within(await screen.findByRole('table', { name: copy.caption }));

describe('ActionLogPanel', () => {
  it('lista quién, qué, cuándo y sobre qué, sin filtros al abrir', async () => {
    const api = fakeLog();
    render(<ActionLogPanel api={api} />, { wrapper: MemoryRouter });
    const rows = await table();
    expect(api.list).toHaveBeenCalledWith(
      { group: null, from: '', to: '' },
      { limit: ACTION_LOG_PAGE_SIZE, offset: 0 },
    );
    expect(rows.getAllByText(showDate(AT)).length).toBe(3);
    expect(rows.getByText(copy.actions.coupon_created)).toBeVisible();
    expect(rows.getByText('CUPONDEPRUEBA')).toBeVisible();
    expect(rows.getAllByText('Admin de prueba').length).toBe(2);
    // El rol de la administración no se repite en cada renglón
    expect(rows.queryByText(copy.roles.admin)).toBeNull();
    // El cambio de precio dice de cuánto a cuánto
    expect(rows.getByText(copy.priceChange(formatMxn(10), formatMxn(12)))).toBeVisible();
    // El cambio de rol dice sobre quién y de cuál a cuál
    expect(rows.getByText('Persona de prueba')).toBeVisible();
    expect(
      rows.getByText(copy.roleChange(copy.roles.student, copy.roles.instructor)),
    ).toBeVisible();
    expect(screen.getByText(copy.total(3))).toBeVisible();
  });

  it('dice el rol cuando no es de la administración, y sin nada que abrir no lleva la columna', async () => {
    render(<ActionLogPanel api={fakeLog([entry({ actorRole: 'instructor' })])} />, {
      wrapper: MemoryRouter,
    });
    const rows = await table();
    expect(rows.getByText(copy.roles.instructor)).toBeVisible();
    expect(rows.queryByText(copy.colActions)).toBeNull();
    cleanup();
    stubViewport('narrow');
    render(<ActionLogPanel api={fakeLog()} />, { wrapper: MemoryRouter });
    // En el teléfono, quién y cuándo van juntos en la segunda línea
    const list = within(await screen.findByRole('list', { name: copy.caption }));
    expect(list.getAllByText(`Admin de prueba · ${showDate(AT)}`)).toHaveLength(2);
    expect(
      list.getByRole('button', { name: copy.priceHistoryFor('Curso de prueba') }),
    ).toBeVisible();
  });

  it('no ofrece editar ni borrar nada', async () => {
    render(<ActionLogPanel api={fakeLog()} />, { wrapper: MemoryRouter });
    const rows = await table();
    const names = rows.getAllByRole('button').map((button) => button.textContent);
    expect(names).toEqual([copy.priceHistory]);
  });

  it('filtra por tipo y por fechas', async () => {
    const user = userEvent.setup();
    const api = fakeLog();
    render(<ActionLogPanel api={api} />, { wrapper: MemoryRouter });
    await table();
    await user.selectOptions(screen.getByLabelText(copy.group), copy.groups.prices);
    await user.type(screen.getByLabelText(copy.from), '2027-03-01');
    await user.type(screen.getByLabelText(copy.to), '2027-03-31');
    await user.click(screen.getByRole('button', { name: copy.apply }));
    await waitFor(() => {
      expect(api.list).toHaveBeenLastCalledWith(
        { group: 'prices', from: '2027-03-01', to: '2027-03-31' },
        { limit: ACTION_LOG_PAGE_SIZE, offset: 0 },
      );
    });
    // Quitar los filtros vuelve a pedir todo
    await user.click(screen.getByRole('button', { name: copy.clear }));
    await waitFor(() => {
      expect(api.list).toHaveBeenLastCalledWith(
        { group: null, from: '', to: '' },
        { limit: ACTION_LOG_PAGE_SIZE, offset: 0 },
      );
    });
    expect(screen.getByLabelText(copy.group)).toHaveValue('all');
  });

  it('con las fechas al revés lo dice y no pide nada', async () => {
    const user = userEvent.setup();
    const api = fakeLog();
    render(<ActionLogPanel api={api} />, { wrapper: MemoryRouter });
    await table();
    await user.type(screen.getByLabelText(copy.from), '2027-03-31');
    await user.type(screen.getByLabelText(copy.to), '2027-03-01');
    await user.click(screen.getByRole('button', { name: copy.apply }));
    expect(screen.getByText(copy.datesError)).toBeVisible();
    expect(api.list).toHaveBeenCalledTimes(1);
  });

  it('va por páginas', async () => {
    const user = userEvent.setup();
    const api = fakeLog([entry()], ACTION_LOG_PAGE_SIZE * 2 + 1);
    render(<ActionLogPanel api={api} />, { wrapper: MemoryRouter });
    await table();
    await user.click(screen.getByRole('button', { name: panelsLaneText.courseAdmin.next }));
    await waitFor(() => {
      expect(api.list).toHaveBeenLastCalledWith(
        { group: null, from: '', to: '' },
        { limit: ACTION_LOG_PAGE_SIZE, offset: ACTION_LOG_PAGE_SIZE },
      );
    });
  });

  it('abre el historial de precios del producto de un renglón', async () => {
    const user = userEvent.setup();
    const loadPrices = vi.fn(() => Promise.resolve(ok(history)));
    render(<ActionLogPanel api={fakeLog()} loadPrices={loadPrices} />, { wrapper: MemoryRouter });
    await table();
    expect(loadPrices).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: copy.priceHistoryFor('Curso de prueba') }));
    const box = within(
      await screen.findByRole('region', { name: prices.title('Curso de prueba') }),
    );
    expect(loadPrices).toHaveBeenCalledWith(PRODUCT);
    expect(await box.findByText(formatMxn(12))).toBeVisible();
    expect(box.getByText(formatMxn(10))).toBeVisible();
    expect(box.getAllByText(prices.current)).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: copy.closePriceHistory }));
    expect(screen.queryByRole('region', { name: prices.title('Curso de prueba') })).toBeNull();
  });

  it('sin acciones lo dice', async () => {
    render(<ActionLogPanel api={fakeLog([])} />, { wrapper: MemoryRouter });
    expect(await screen.findByText(copy.emptyAll)).toBeVisible();
  });

  it('si el servidor todavía no tiene la bitácora, lo dice y no rompe', async () => {
    const unavailable: ActionLogResult<never> = { ok: false, reason: 'unavailable' };
    const api: ActionLogApi = { list: vi.fn(() => Promise.resolve(unavailable)) };
    render(<ActionLogPanel api={api} />, { wrapper: MemoryRouter });
    expect(await screen.findByText(copy.unavailable)).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('una falla de permiso sale con su reintento', async () => {
    const api: ActionLogApi = { list: vi.fn(() => Promise.resolve(fail('not_admin'))) };
    render(<ActionLogPanel api={api} />, { wrapper: MemoryRouter });
    expect(await screen.findByText(panelsLaneText.courseAdmin.failed.not_admin)).toBeVisible();
    expect(screen.getByRole('button', { name: panelsLaneText.courseAdmin.retry })).toBeVisible();
  });
});
