// @vitest-environment jsdom
// Promotores y comisiones (E2), un panel de Administración. Saldos con la comisión y los alumnos de cada promotor, borrador
// del mes, cierre, pago por promotor, el archivo para la transferencia y, plegado, de dónde llegó cada alumno y las compras
// sin comisión. Con una API falsa, sin tocar la nube. Los montos y los porcentajes son datos de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { stubViewport } from '@/ui/hooks/stubViewport';
import type { CommissionsApi } from '@/data/admin/commissions/api';
import type {
  CommissionCut,
  CutLine,
  PromoterBalance,
  SkippedCommission,
} from '@/data/admin/commissions/commissionsApi';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { closedMonthOptions, monthLabel } from './commissionMonths';
import { CommissionsAdminScreen } from './CommissionsAdminScreen';

// Los promotores y la atribución se leen directo de la nube. Sin respuesta puesta, la nube no está
const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve(holder.cloud) };
});

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
  holder.cloud = null;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const copy = panelsLaneText.courseAdmin.commissions;
const attribution = referralsLaneText.admin;
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const CUT = '33333333-3333-4333-8333-333333333333';
const AT = '2027-03-02T12:00:00.000Z';

const ok = <T,>(value: T): CourseAdminResult<T> => ({ ok: true, value });
const fail = (reason: 'not_admin' | 'invalid', message?: string): CourseAdminResult<never> =>
  message ? { ok: false, reason, message } : { ok: false, reason };

const balance = (patch: Partial<PromoterBalance> = {}): PromoterBalance => ({
  promoterId: P1,
  alias: 'Ana Promotora',
  email: 'ana@ejemplo.mx',
  active: true,
  directPct: 20,
  secondPct: 10,
  availableMxn: 100,
  pendingMxn: 0,
  paidMxn: 0,
  balanceMxn: 100,
  ...patch,
});
const cut = (patch: Partial<CommissionCut> = {}): CommissionCut => ({
  id: CUT,
  month: '2027-02-01',
  cutoffAt: AT,
  status: 'draft',
  promoters: 1,
  payableMxn: 60,
  paidMxn: 0,
  createdAt: AT,
  closedAt: null,
  ...patch,
});
const line = (patch: Partial<CutLine> = {}): CutLine => ({
  promoterId: P1,
  alias: 'Ana Promotora',
  email: 'ana@x.mx',
  accruedMxn: 60,
  reversedMxn: 0,
  previousPaidMxn: 0,
  balanceMxn: 60,
  payableMxn: 60,
  paidMxn: 0,
  reference: null,
  paidAt: null,
  ...patch,
});

function fakeApi(over: Partial<Record<keyof CommissionsApi, unknown>> = {}) {
  const base: Record<keyof CommissionsApi, unknown> = {
    listBalances: vi.fn(() => Promise.resolve(ok([balance()]))),
    listCuts: vi.fn(() => Promise.resolve(ok([cut()]))),
    listCutLines: vi.fn(() => Promise.resolve(ok([line()]))),
    listSkipped: vi.fn(() => Promise.resolve(ok({ rows: [] as SkippedCommission[], total: 0 }))),
    draftCut: vi.fn(() => Promise.resolve(ok({ cutId: CUT, status: 'draft' as const }))),
    closeCut: vi.fn(() => Promise.resolve(ok({ cutId: CUT, status: 'closed' as const }))),
    recordPayout: vi.fn(() => Promise.resolve(ok(7))),
    abandonCut: vi.fn(() => Promise.resolve(ok({ unpaidMxn: 60 }))),
    retryCommission: vi.fn(() => Promise.resolve(ok({ rowsAdded: 1 }))),
  };
  const wrapped: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(over)) {
    wrapped[key] =
      typeof value === 'function' ? vi.fn(value as (...args: never[]) => unknown) : value;
  }
  return wrapped as unknown as CommissionsApi & {
    [K in keyof CommissionsApi]: ReturnType<typeof vi.fn>;
  };
}

describe('meses del corte', () => {
  it('ofrece los doce meses ya cerrados, del más reciente al más viejo', () => {
    const options = closedMonthOptions(new Date(2027, 2, 15));
    expect(options).toHaveLength(12);
    expect(options[0]?.value).toBe('2027-02-01');
    expect(options[11]?.value).toBe('2026-03-01');
    expect(monthLabel('2027-02-01')).toBe('febrero de 2027');
  });
});

describe('CommissionsAdminScreen', () => {
  it('muestra los saldos y avisa del saldo negativo que se arrastra', async () => {
    const api = fakeApi({
      listBalances: () =>
        Promise.resolve(
          ok([
            balance(),
            balance({ promoterId: P2, alias: 'Beto', email: null, balanceMxn: -50, active: false }),
          ]),
        ),
    });
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    expect(await screen.findByText('Ana Promotora')).toBeInTheDocument();
    expect(screen.getByText('Beto')).toBeInTheDocument();
    expect(screen.getByText(copy.carried)).toBeInTheDocument();
    expect(screen.getByText(copy.inactive)).toBeInTheDocument();
  });

  it('junto al saldo dice la comisión y los alumnos de cada promotor', async () => {
    holder.cloud = {
      rpc: (name: string) =>
        Promise.resolve({
          data:
            name === 'admin_list_promoters'
              ? [
                  {
                    user_id: P1,
                    alias: 'Ana Promotora',
                    email: null,
                    direct_pct: '7.50',
                    second_pct: '2.00',
                    since: AT,
                    revoked_at: null,
                    students: 3,
                  },
                ]
              : [],
          error: null,
        }),
    };
    render(<CommissionsAdminScreen api={fakeApi()} />, { wrapper: MemoryRouter });
    const table = await screen.findByRole('table', { name: copy.balancesTitle });
    expect(
      await within(table).findByText(copy.rates(attribution.pct(7.5), attribution.pct(2))),
    ).toBeInTheDocument();
    expect(within(table).getByRole('cell', { name: '3' })).toBeInTheDocument();
  });

  it('de dónde llegó cada alumno se lee hasta que se abre', async () => {
    const rpc = vi.fn((name: string) =>
      Promise.resolve({
        data:
          name === 'admin_list_attribution'
            ? [
                {
                  user_id: 'u1',
                  alias: 'Alumna de prueba',
                  email: null,
                  source: 'link',
                  reason: null,
                  inviter_id: P1,
                  inviter_alias: 'Ana Promotora',
                  root_promoter_id: P1,
                  root_alias: 'Ana Promotora',
                  created_at: AT,
                },
              ]
            : [],
        error: null,
      }),
    );
    holder.cloud = { rpc };
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={fakeApi()} />, { wrapper: MemoryRouter });
    await screen.findByText('Ana Promotora');
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('admin_list_attribution');
    await user.click(screen.getByText(attribution.attributionTitle, { selector: 'summary span' }));
    const list = await screen.findByRole('table', { name: attribution.attributionTitle });
    expect(within(list).getByText('Alumna de prueba')).toBeInTheDocument();
    expect(within(list).getByText(attribution.sourceLink)).toBeInTheDocument();
  });

  it('arma el borrador del mes elegido y abre su corte', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    await screen.findByText('Ana Promotora');
    await user.click(screen.getByRole('button', { name: copy.draftButton }));
    await waitFor(() => {
      expect(api.draftCut).toHaveBeenCalledTimes(1);
    });
    expect(api.draftCut.mock.calls[0]?.[0]).toMatch(/^\d{4}-\d{2}-01$/);
    expect(await screen.findByText(copy.drafted)).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: copy.linesTitle('febrero de 2027') }),
    ).toBeInTheDocument();
  });

  it('un error de la base al armar el borrador se dice en español', async () => {
    const api = fakeApi({
      draftCut: () => Promise.resolve(fail('invalid', 'Primero termina el corte anterior')),
    });
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    await screen.findByText('Ana Promotora');
    await user.click(screen.getByRole('button', { name: copy.draftButton }));
    expect(await screen.findByText('Primero termina el corte anterior')).toBeInTheDocument();
  });

  it('cierra el borrador solo después de confirmar', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    await user.click(await screen.findByRole('button', { name: copy.openFor('febrero de 2027') }));
    // Al abrir un corte el foco pasa a su detalle, que queda abajo de la lista
    const detail = (
      await screen.findByRole('heading', { name: copy.linesTitle('febrero de 2027') })
    ).closest<HTMLElement>('[tabindex="-1"]');
    expect(detail).toHaveFocus();
    await user.click(await screen.findByRole('button', { name: copy.closeButton }));
    expect(api.closeCut).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: copy.closeConfirm }));
    await waitFor(() => {
      expect(api.closeCut).toHaveBeenCalledWith(CUT);
    });
    // El aviso sale dentro del corte, junto a lo que se hizo, y no lejos arriba
    const done = await screen.findByText(copy.closed);
    const heading = await screen.findByRole('heading', {
      name: copy.linesTitle('febrero de 2027'),
    });
    expect(heading.closest('[tabindex="-1"]')?.contains(done)).toBe(true);
  });

  it('si el libro cambió, el cierre rechazado muestra el texto del servidor', async () => {
    const api = fakeApi({
      closeCut: () =>
        Promise.resolve(fail('invalid', 'El libro cambió después de armar el borrador')),
    });
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    await user.click(await screen.findByRole('button', { name: copy.openFor('febrero de 2027') }));
    await user.click(await screen.findByRole('button', { name: copy.closeButton }));
    await user.click(screen.getByRole('button', { name: copy.closeConfirm }));
    expect(
      await screen.findByText('El libro cambió después de armar el borrador'),
    ).toBeInTheDocument();
  });

  it('registra el pago con su referencia y no sin ella', async () => {
    const api = fakeApi({
      listCuts: () => Promise.resolve(ok([cut({ status: 'closed', closedAt: AT })])),
    });
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    await user.click(await screen.findByRole('button', { name: copy.openFor('febrero de 2027') }));
    await user.click(await screen.findByRole('button', { name: copy.payFor('Ana Promotora') }));
    await user.click(screen.getByRole('button', { name: copy.payConfirm }));
    expect(await screen.findByText(copy.referenceRequired)).toBeInTheDocument();
    expect(api.recordPayout).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(copy.referenceLabel), 'SPEI-123');
    await user.click(screen.getByRole('button', { name: copy.payConfirm }));
    await waitFor(() => {
      expect(api.recordPayout).toHaveBeenCalledWith(CUT, P1, 'SPEI-123');
    });
    expect(await screen.findByText(copy.paid)).toBeInTheDocument();
  });

  it('al admin no se le ofrece registrar su propio pago y se le dice quién lo hace', async () => {
    useCloud.setState({ state: { status: 'linked', identity: { authId: P1 } } as never });
    const api = fakeApi({
      listCuts: () => Promise.resolve(ok([cut({ status: 'closed', closedAt: AT })])),
    });
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    await user.click(await screen.findByRole('button', { name: copy.openFor('febrero de 2027') }));
    expect(await screen.findByText(copy.ownPayment)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: copy.payFor('Ana Promotora') }),
    ).not.toBeInTheDocument();
    useCloud.setState({ state: { status: 'signed-out' } as never });
  });

  it('en el teléfono los saldos son tarjetas', async () => {
    stubViewport('narrow');
    render(<CommissionsAdminScreen api={fakeApi()} />, { wrapper: MemoryRouter });
    expect(await screen.findByRole('list', { name: copy.balancesTitle })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('da por terminado un corte cerrado, con su nota', async () => {
    const api = fakeApi({
      listCuts: () => Promise.resolve(ok([cut({ status: 'closed', closedAt: AT })])),
    });
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    await user.click(await screen.findByRole('button', { name: copy.openFor('febrero de 2027') }));
    await user.click(await screen.findByRole('button', { name: copy.abandonButton }));
    await user.click(screen.getByRole('button', { name: copy.abandonConfirm }));
    expect(await screen.findByText(copy.abandonNoteRequired)).toBeInTheDocument();
    expect(api.abandonCut).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(copy.abandonNoteLabel), 'Sin cuenta bancaria');
    await user.click(screen.getByRole('button', { name: copy.abandonConfirm }));
    await waitFor(() => {
      expect(api.abandonCut).toHaveBeenCalledWith(CUT, 'Sin cuenta bancaria');
    });
    expect(await screen.findByText(copy.abandoned)).toBeInTheDocument();
  });

  it('un renglón ya pagado muestra su referencia y no ofrece pagar otra vez', async () => {
    const api = fakeApi({
      listCuts: () => Promise.resolve(ok([cut({ status: 'paid', closedAt: AT })])),
      listCutLines: () =>
        Promise.resolve(ok([line({ paidMxn: 60, reference: 'SPEI-9', paidAt: AT })])),
    });
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    await user.click(await screen.findByRole('button', { name: copy.openFor('febrero de 2027') }));
    expect(await screen.findByText(/SPEI-9/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: copy.payFor('Ana Promotora') }),
    ).not.toBeInTheDocument();
  });

  it('un saldo negativo no se paga y se dice que se arrastra', async () => {
    const api = fakeApi({
      listCuts: () => Promise.resolve(ok([cut({ status: 'closed', closedAt: AT })])),
      listCutLines: () =>
        Promise.resolve(
          ok([
            line({
              balanceMxn: -50,
              payableMxn: 0,
              accruedMxn: 50,
              reversedMxn: -50,
              previousPaidMxn: -50,
            }),
          ]),
        ),
    });
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    await user.click(await screen.findByRole('button', { name: copy.openFor('febrero de 2027') }));
    const table = await screen.findByRole('table', { name: copy.linesTitle('febrero de 2027') });
    expect(within(table).getByText(copy.carried)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: copy.payFor('Ana Promotora') }),
    ).not.toBeInTheDocument();
  });

  it('baja el archivo de la transferencia con nombre y monto, sin cuentas bancarias', async () => {
    const api = fakeApi({
      listCuts: () => Promise.resolve(ok([cut({ status: 'closed', closedAt: AT })])),
      listCutLines: () =>
        Promise.resolve(
          ok([
            line(),
            line({ promoterId: P2, alias: '=Cuenta', payableMxn: 0, balanceMxn: -5 }),
            line({ promoterId: P2, alias: 'Paga, S.A.', payableMxn: 10.5 }),
          ]),
        ),
    });
    let saved = '';
    let savedName = '';
    // jsdom no trae createObjectURL ni revokeObjectURL. Se ponen y al final se quitan
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: (blob: Blob) => {
        void blob.text().then((value) => {
          saved = value;
        });
        return 'blob:prueba';
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      savedName = this.download;
    });
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    await user.click(await screen.findByRole('button', { name: copy.openFor('febrero de 2027') }));
    await user.click(await screen.findByRole('button', { name: copy.csvButton }));
    await waitFor(() => {
      expect(saved).not.toBe('');
    });
    expect(savedName).toBe(copy.csvFile('2027-02'));
    expect(saved).toContain('Promotor,Id,Correo,Monto,Concepto');
    expect(saved).toContain('Ana Promotora,11111111,ana@x.mx,60.00,Comisiones 2027-02');
    expect(saved).toContain('"Paga, S.A.",22222222,ana@x.mx,10.50,Comisiones 2027-02');
    expect(saved).not.toContain('=Cuenta');
    expect(saved.toLowerCase()).not.toContain('clabe');
    Reflect.deleteProperty(URL, 'createObjectURL');
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  });

  it('lista las compras sin comisión con su razón', async () => {
    const api = fakeApi({
      listSkipped: () =>
        Promise.resolve(
          ok({
            rows: [
              {
                orderId: CUT,
                promoterId: P1,
                alias: 'Ana Promotora',
                reason: 'same_email',
                createdAt: AT,
              },
            ],
            total: 1,
          }),
        ),
    });
    const user = userEvent.setup();
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    const reason = await screen.findByText(copy.skippedReasons.same_email ?? '');
    // Va plegada, porque no pide una decisión
    expect(reason).not.toBeVisible();
    await user.click(screen.getByText(copy.skippedTitle, { selector: 'summary span' }));
    expect(reason).toBeVisible();
  });

  it('sin permiso de admin lo dice y deja reintentar', async () => {
    const api = fakeApi({ listBalances: () => Promise.resolve(fail('not_admin')) });
    render(<CommissionsAdminScreen api={api} />, { wrapper: MemoryRouter });
    expect(
      await screen.findByText(panelsLaneText.courseAdmin.failed.not_admin),
    ).toBeInTheDocument();
  });

  it('ningún texto de la pantalla lleva dos puntos ni cifras de porcentaje o de precio', () => {
    const strings: string[] = [];
    const walk = (value: unknown) => {
      if (typeof value === 'string') strings.push(value);
      else if (typeof value === 'function') {
        try {
          strings.push(String((value as (...a: string[]) => unknown)('x', 'y')));
        } catch {
          /* texto con otra forma */
        }
      } else if (value && typeof value === 'object') Object.values(value).forEach(walk);
    };
    walk(copy);
    for (const item of strings) {
      expect(item).not.toContain(':');
      expect(item).not.toMatch(/\d\s*%|\$\s*\d/);
    }
  });
});
