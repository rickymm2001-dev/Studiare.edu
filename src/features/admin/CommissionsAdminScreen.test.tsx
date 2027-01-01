// @vitest-environment jsdom
// Promotores y comisiones (lámina 8), un panel de Administración. Los promotores con sus dos comisiones editables, su saldo y
// su pago, los cortes de cada mes, el archivo para la transferencia y, en sus cajones, de dónde llegó cada alumno y las compras sin
// comisión. Con una API falsa, sin tocar la nube. Los montos y los porcentajes son datos de prueba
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
  LedgerEntry,
  PromoterBalance,
  SkippedCommission,
} from '@/data/admin/commissions/commissionsApi';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import type { PeopleApi } from '@/data/admin/people/peopleApi';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { peopleLaneText } from '@/i18n/lanes/people';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { monthLabel } from './commissionMonths';
import { CommissionsAdminScreen } from './CommissionsAdminScreen';
import { todayInMerida } from './courseAdminDates';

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
  status: 'closed',
  promoters: 1,
  payableMxn: 60,
  paidMxn: 0,
  createdAt: AT,
  closedAt: AT,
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
    listCreditBalances: vi.fn(() => Promise.resolve(ok([]))),
    listLedger: vi.fn(() => Promise.resolve(ok({ rows: [] as LedgerEntry[], total: 0 }))),
    retryCommission: vi.fn(() => Promise.resolve(ok({ rowsAdded: 1 }))),
    payBalance: vi.fn(() => Promise.resolve(ok(100))),
    refreshCuts: vi.fn(() => Promise.resolve(ok(0))),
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

const savePromoter = () =>
  vi.fn<PeopleApi['savePromoter']>(() => Promise.resolve({ ok: true, value: undefined } as never));

const mount = (
  api: CommissionsApi = fakeApi(),
  people: Pick<PeopleApi, 'savePromoter'> = { savePromoter: savePromoter() },
) => render(<CommissionsAdminScreen api={api} people={people} />, { wrapper: MemoryRouter });

/** Las comisiones y los alumnos salen al abrir el renglón del promotor */
const openRow = async (user: ReturnType<typeof userEvent.setup>, name = 'Ana Promotora') => {
  await user.click((await promoters()).getByRole('button', { name }));
};

const promoters = async () =>
  within(await screen.findByRole('table', { name: copy.balancesTitle }));

describe('CommissionsAdminScreen', () => {
  it('el mes de un corte va con letra', () => {
    expect(monthLabel('2027-02-01')).toBe('febrero de 2027');
  });

  it('pone los cortes al corriente una vez antes de leer', async () => {
    const order: string[] = [];
    const api = fakeApi({
      refreshCuts: () => {
        order.push('corte');
        return Promise.resolve(ok(1));
      },
      listBalances: () => {
        order.push('saldos');
        return Promise.resolve(ok([balance()]));
      },
      listCuts: () => {
        order.push('cortes');
        return Promise.resolve(ok([cut()]));
      },
    });
    mount(api);
    await promoters();
    expect(await screen.findByRole('table', { name: copy.cutsTitle })).toBeVisible();
    expect(order[0]).toBe('corte');
    expect(api.refreshCuts).toHaveBeenCalledTimes(1);
  });

  it('si el corte no se pudo poner al corriente, lo demás sale igual', async () => {
    mount(fakeApi({ refreshCuts: () => Promise.resolve(fail('invalid', 'No se pudo')) }));
    expect((await promoters()).getByText('Ana Promotora')).toBeVisible();
  });

  it('muestra a cada promotor con su estado, sus dos comisiones y su saldo', async () => {
    mount(
      fakeApi({
        listBalances: () =>
          Promise.resolve(
            ok([
              balance({ availableMxn: 70, pendingMxn: 12, paidMxn: 30 }),
              balance({
                promoterId: P2,
                alias: 'Beto',
                email: null,
                balanceMxn: -50,
                active: false,
              }),
            ]),
          ),
      }),
    );
    const user = userEvent.setup();
    const table = await promoters();
    // Las dos comisiones van en el detalle, que empieza cerrado
    expect(table.queryByText(copy.colDirect)).toBeNull();
    await openRow(user);
    expect(table.getByText(copy.colDirect)).toBeVisible();
    expect(table.getByText(copy.colSecond)).toBeVisible();
    await openRow(user, 'Beto');
    expect(table.getAllByText(attribution.pct(20))).toHaveLength(2);
    expect(table.getByText(copy.active)).toBeVisible();
    expect(table.getByText(copy.inactive)).toBeVisible();
    for (const amount of [70, 12, 30, -50]) {
      expect(table.getAllByText(formatMxn(amount)).length).toBeGreaterThan(0);
    }
    // De baja solo se lee, sus comisiones no son botón
    expect(
      table.queryByRole('button', { name: copy.changeRate.direct('Beto', attribution.pct(20)) }),
    ).not.toBeInTheDocument();
  });

  it('dice los alumnos que trajo cada promotor', async () => {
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
    const user = userEvent.setup();
    mount();
    await openRow(user);
    expect(await (await promoters()).findByText('3')).toBeVisible();
  });

  it('un clic en una comisión la edita y guarda las dos', async () => {
    const people = { savePromoter: savePromoter() };
    const api = fakeApi();
    const user = userEvent.setup();
    mount(api, people);
    const table = await promoters();
    await openRow(user);
    await user.click(
      table.getByRole('button', {
        name: copy.changeRate.second('Ana Promotora', attribution.pct(10)),
      }),
    );
    // Se editan en su cajón, no dentro del renglón
    const drawer = screen.getByRole('dialog', { name: copy.ratesTitle('Ana Promotora') });
    const second = within(drawer).getByLabelText(copy.colSecond);
    expect(second).toHaveValue('10');
    await user.clear(second);
    await user.type(second, '25');
    await user.click(screen.getByRole('button', { name: copy.ratesSave }));
    expect(await screen.findByText(peopleLaneText.promoter.secondRange)).toBeVisible();
    expect(people.savePromoter).not.toHaveBeenCalled();
    await user.clear(second);
    await user.type(second, '2,5');
    await user.click(screen.getByRole('button', { name: copy.ratesSave }));
    await waitFor(() => {
      expect(people.savePromoter).toHaveBeenCalledWith(P1, {
        directPct: 20,
        secondPct: 2.5,
        note: null,
      });
    });
    expect(await screen.findByText(copy.ratesSaved('Ana Promotora'))).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.listBalances).toHaveBeenCalledTimes(2);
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
    mount();
    await screen.findByText('Ana Promotora');
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('admin_list_attribution');
    await user.click(screen.getByRole('button', { name: attribution.attributionTitle }));
    const list = await screen.findByRole('table', { name: attribution.attributionTitle });
    expect(within(list).getByText('Alumna de prueba')).toBeInTheDocument();
    expect(within(list).getByText(attribution.sourceLink)).toBeInTheDocument();
  });

  it('registra el pago de todo el saldo con su referencia, y no sin ella', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    mount(api);
    await user.click(
      (await promoters()).getByRole('button', { name: copy.payFor('Ana Promotora') }),
    );
    expect(screen.getByText(copy.payBody('Ana Promotora', formatMxn(100)))).toBeVisible();
    await user.click(screen.getByRole('button', { name: copy.payConfirm }));
    expect(await screen.findByText(copy.referenceRequired)).toBeVisible();
    expect(api.payBalance).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(copy.referenceLabel), ' SPEI 123 ');
    await user.click(screen.getByRole('button', { name: copy.payConfirm }));
    await waitFor(() => {
      expect(api.payBalance).toHaveBeenCalledWith(P1, 'SPEI 123', 100);
    });
    expect(await screen.findByText(copy.paid)).toBeVisible();
    expect(api.listBalances).toHaveBeenCalledTimes(2);
  });

  it('si el saldo cambió mientras se hacía la transferencia, lo dice y no cierra', async () => {
    const api = fakeApi({
      payBalance: () => Promise.resolve(fail('invalid', 'El saldo cambió')),
    });
    const user = userEvent.setup();
    mount(api);
    await user.click(
      (await promoters()).getByRole('button', { name: copy.payFor('Ana Promotora') }),
    );
    await user.type(screen.getByLabelText(copy.referenceLabel), 'SPEI');
    await user.click(screen.getByRole('button', { name: copy.payConfirm }));
    expect(await screen.findByText('El saldo cambió')).toBeVisible();
    expect(screen.getByLabelText(copy.referenceLabel)).toHaveValue('SPEI');
  });

  it('el pago solo se ofrece si se puede registrar, y si no dice por qué', async () => {
    useCloud.setState({
      state: {
        status: 'linked',
        identity: { authId: P1, alias: 'Ana', role: 'admin', plan: 'gratis', localId: 'u1' },
      },
    } as never);
    const api = fakeApi({
      listBalances: () =>
        Promise.resolve(
          ok([
            balance(),
            balance({ promoterId: P2, alias: 'Beto', balanceMxn: -50 }),
            balance({ promoterId: CUT, alias: 'Caro', balanceMxn: 0 }),
          ]),
        ),
    });
    const user = userEvent.setup();
    mount(api);
    const table = await promoters();
    expect(table.getByText(copy.ownPayment)).toBeVisible();
    expect(table.getByText(copy.carried)).toBeVisible();
    expect(table.getByText(copy.nothingToPay)).toBeVisible();
    expect(table.queryByText(copy.payButton)).toBeNull();
    // Tampoco cambia sus propias comisiones
    await openRow(user);
    expect(table.getByText(copy.colDirect)).toBeVisible();
    expect(
      table.queryByRole('button', {
        name: copy.changeRate.direct('Ana Promotora', attribution.pct(20)),
      }),
    ).not.toBeInTheDocument();
    useCloud.setState({ state: { status: 'disconnected' } } as never);
  });

  it('en el teléfono los promotores son tarjetas', async () => {
    stubViewport('narrow');
    mount();
    expect(await screen.findByRole('list', { name: copy.balancesTitle })).toBeVisible();
    expect(screen.queryByRole('table', { name: copy.balancesTitle })).not.toBeInTheDocument();
  });

  it('abre el último corte desde el promotor, con lo que ya se pagó y lo que pasó al siguiente', async () => {
    const api = fakeApi({
      listCuts: () =>
        Promise.resolve(
          ok([cut({ status: 'abandoned' }), cut({ id: P2, month: '2027-01-01', status: 'paid' })]),
        ),
      listCutLines: () =>
        Promise.resolve(
          ok([
            line(),
            line({ promoterId: P2, alias: 'Beto', paidMxn: 60, paidAt: AT, reference: 'SPEI 9' }),
            line({ promoterId: CUT, alias: 'Caro', payableMxn: 0, balanceMxn: -5 }),
          ]),
        ),
    });
    const user = userEvent.setup();
    mount(api);
    await user.click(
      (await promoters()).getByRole('button', { name: copy.openCutOf('Ana Promotora') }),
    );
    const title = copy.linesTitle('febrero de 2027');
    const lines = within(await screen.findByRole('list', { name: title }));
    expect(api.listCutLines).toHaveBeenCalledWith(CUT);
    expect(lines.getByText(copy.movedOn)).toBeVisible();
    expect(lines.getByText('SPEI 9')).toBeVisible();
    expect(lines.getByText(copy.carried)).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: panelsLaneText.courseAdmin.payments.close }),
    );
    await user.click(screen.getByRole('button', { name: copy.openFor('enero de 2027') }));
    expect(
      await screen.findByRole('heading', { name: copy.linesTitle('enero de 2027') }),
    ).toBeVisible();
  });

  it('sin ningún corte todavía lo dice', async () => {
    const user = userEvent.setup();
    mount(fakeApi({ listCuts: () => Promise.resolve(ok([])) }));
    expect(await screen.findByText(copy.cutsEmpty)).toBeVisible();
    await user.click(
      (await promoters()).getByRole('button', { name: copy.openCutOf('Ana Promotora') }),
    );
    expect(await screen.findByText(copy.noCutYet)).toBeVisible();
  });

  it('baja el archivo de la transferencia con el saldo de hoy, sin cuentas bancarias', async () => {
    const api = fakeApi({
      listBalances: () =>
        Promise.resolve(
          ok([
            balance(),
            balance({ promoterId: P2, alias: '=Cuenta', balanceMxn: -5 }),
            balance({ promoterId: P2, alias: 'Paga, S.A.', balanceMxn: 10.5 }),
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
    mount(api);
    await user.click(await screen.findByRole('button', { name: copy.openFor('febrero de 2027') }));
    await user.click(await screen.findByRole('button', { name: copy.csvButton }));
    await waitFor(() => {
      expect(saved).not.toBe('');
    });
    const today = todayInMerida();
    expect(savedName).toBe(copy.csvFile(today));
    expect(saved).toContain('Promotor,Id,Correo,Monto,Concepto');
    expect(saved).toContain(`Ana Promotora,11111111,ana@ejemplo.mx,100.00,Comisiones ${today}`);
    expect(saved).toContain(`"Paga, S.A.",22222222,ana@ejemplo.mx,10.50,Comisiones ${today}`);
    expect(saved).not.toContain('=Cuenta');
    expect(saved.toLowerCase()).not.toContain('clabe');
    Reflect.deleteProperty(URL, 'createObjectURL');
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  });

  it('el libro de comisiones se pide al abrir y solo se lee', async () => {
    const user = userEvent.setup();
    const ledger = adminSettingsText.ledger;
    const api = fakeApi({
      listLedger: () =>
        Promise.resolve(
          ok({
            rows: [
              {
                id: 9,
                kind: 'payout' as const,
                promoterId: P1,
                alias: 'Ana Promotora',
                orderId: null,
                level: null,
                pct: null,
                baseMxn: null,
                amountMxn: -40,
                availableAt: null,
                reason: null,
                cutId: CUT,
                reference: 'SPEI-LIBRO',
                createdAt: AT,
              },
            ],
            total: 1,
          }),
        ),
    });
    mount(api);
    const title = await screen.findByRole('button', { name: ledger.title });
    expect(api.listLedger).not.toHaveBeenCalled();
    await user.click(title);
    const table = within(await screen.findByRole('list', { name: ledger.title }));
    expect(api.listLedger).toHaveBeenCalledWith(0);
    expect(table.getByText(ledger.reference('SPEI-LIBRO'))).toBeVisible();
    expect(table.getByText(formatMxn(-40))).toBeVisible();
    expect(table.queryByRole('button')).toBeNull();
  });

  it('los créditos de los alumnos se piden al abrir, con su saldo y lo que debe cada quien', async () => {
    const api = fakeApi({
      listCreditBalances: () =>
        Promise.resolve(
          ok([
            {
              userId: P1,
              alias: 'Alumna de prueba',
              email: 'alumna@x.mx',
              availableMxn: 0,
              pendingMxn: 33.5,
              reservedMxn: 0,
              usedMxn: 100,
              netMxn: -20,
            },
          ]),
        ),
    });
    const user = userEvent.setup();
    mount(api);
    const title = await screen.findByRole('button', { name: copy.credits.title });
    expect(api.listCreditBalances).not.toHaveBeenCalled();
    await user.click(title);
    expect((await screen.findAllByText('Alumna de prueba'))[0]).toBeVisible();
    expect(screen.getAllByText('33.5 créditos')[0]).toBeVisible();
    expect(screen.getAllByText(copy.credits.debt('20 créditos'))[0]).toBeVisible();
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
    mount(api);
    // Va en su cajón, porque no pide una decisión. El renglón dice cuántas son
    expect(await screen.findByText(copy.purchases(1))).toBeVisible();
    expect(screen.queryByText(copy.skippedReasons.same_email ?? '')).toBeNull();
    await user.click(screen.getByRole('button', { name: copy.skippedTitle }));
    expect(await screen.findByText(copy.skippedReasons.same_email ?? '')).toBeVisible();
  });

  it('sin permiso de admin lo dice y deja reintentar', async () => {
    const api = fakeApi({ listBalances: () => Promise.resolve(fail('not_admin')) });
    mount(api);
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
