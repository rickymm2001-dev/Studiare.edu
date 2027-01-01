// @vitest-environment jsdom
// Regalías del mes, la tarjeta de Ventas. Los pasos de la cuenta, el total, los cursos sin instructor, el archivo, cambiar
// de mes, las tasas con confirmación y lo que dice mientras el servidor no tiene la función. Montos y tasas de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SERVER_UPDATE_NEEDED,
  type RoyaltyReport,
  type RoyaltyReportApi,
  type RoyaltySteps,
} from '@/data/admin/royalty/royaltyReport';
import type { PayoutLedger, PayoutLedgerApi } from '@/data/admin/royalty/payoutLedger';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { downloadTextFile } from '../downloadTextFile';
import { monthLabel } from '../commissionMonths';
import { buildRoyaltyCsv, comingMonths, recentMonths } from './royaltyReportView';
import { RoyaltyReportCard } from './RoyaltyReportCard';

vi.setConfig({ testTimeout: 30_000 });
vi.mock('@/data/admin/sales/api', () => ({
  salesInsightsApi: {
    royalty: () => Promise.resolve({ ok: true, value: [] }),
    saveRoyalty: () => Promise.resolve({ ok: true, value: true }),
  },
}));
const asked = vi.hoisted(() => ({ secondFactor: vi.fn() }));
vi.mock('@/features/physician/secondFactor', () => ({ askSecondFactor: asked.secondFactor }));
vi.mock('../downloadTextFile', () => ({ downloadTextFile: vi.fn() }));
// Pagos a instructores tiene sus propias pruebas. Aquí el libro por omisión contesta que el servidor todavía no lo tiene
vi.mock('@/data/admin/royalty/payoutLedger', async (importOriginal) => {
  const real: object = await importOriginal();
  const missing = { ok: false, reason: 'unknown', message: 'server_update_needed' } as const;
  return {
    ...real,
    payoutLedgerApi: {
      balance: () => Promise.resolve(missing),
      closeMonth: () => Promise.resolve(missing),
      recordPayout: () => Promise.resolve(missing),
      voidPayout: () => Promise.resolve(missing),
    },
  };
});

const text = royaltyTaxesText.report;
const tax = royaltyTaxesText.taxes;
const ledger = royaltyTaxesText.ledger;

beforeEach(() => {
  asked.secondFactor.mockReset();
  vi.mocked(downloadTextFile).mockClear();
});
afterEach(cleanup);

const STEPS: RoyaltySteps = {
  orders: 1,
  grossMxn: 1000,
  ivaMxn: 137.93,
  netOfIvaMxn: 862.07,
  refundedMxn: 0,
  commissionMxn: 200,
  royaltyBaseMxn: 662.07,
  royaltyMxn: 66.21,
  balanceMxn: 595.86,
  unassignedMxn: 0,
  isrWithholdingMxn: 0,
  ivaWithholdingMxn: 0,
};
const INITIAL = {
  ivaPct: 16,
  isrWithholdingPct: 0,
  ivaWithholdingPct: 0,
  since: null,
  changedAt: '2027-01-01T18:00:00Z',
  changedBy: null,
};
const reportOf = (month: string, patch: Partial<RoyaltyReport> = {}): RoyaltyReport => ({
  month,
  taxes: {
    ivaPct: 16,
    isrWithholdingPct: 0,
    ivaWithholdingPct: 0,
    since: null,
    configured: true,
  },
  history: [INITIAL],
  rows: [
    { ...STEPS, instructorId: 'i1', name: 'Instructor de prueba', courses: ['Curso A'] },
    {
      ...STEPS,
      commissionMxn: 0,
      royaltyBaseMxn: 862.07,
      royaltyMxn: 0,
      balanceMxn: 0,
      unassignedMxn: 862.07,
      instructorId: null,
      name: null,
      courses: ['Curso B'],
    },
  ],
  instructors: STEPS,
  total: {
    ...STEPS,
    orders: 2,
    grossMxn: 2000,
    ivaMxn: 275.86,
    netOfIvaMxn: 1724.14,
    royaltyBaseMxn: 1524.14,
    unassignedMxn: 862.07,
  },
  unassigned: ['Curso B', 'Curso C'],
  ...patch,
});
const fakeApi = (patch: Partial<RoyaltyReport> = {}) => ({
  report: vi.fn<RoyaltyReportApi['report']>((month) =>
    Promise.resolve({ ok: true, value: reportOf(month, patch) }),
  ),
  saveTaxes: vi.fn<RoyaltyReportApi['saveTaxes']>(() => Promise.resolve({ ok: true, value: true })),
});

// Sin matchMedia la tabla se pinta como tarjetas, una por renglón
const cards = async () =>
  within(await screen.findByRole('list', { name: text.title })).getAllByRole('listitem');

const openTaxes = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: tax.title }));
};

describe('RoyaltyReportCard', () => {
  it('enseña cada paso de la cuenta, el renglón sin instructor y el total', async () => {
    const user = userEvent.setup();
    render(<RoyaltyReportCard api={fakeApi()} />);
    const [first, instructors, nobody, total] = await cards();
    expect(first).toHaveTextContent('Instructor de prueba');
    // Cerrado enseña cuatro montos. El resto de la cuenta sale al abrir el renglón
    expect(first).toHaveTextContent('$1,000.00');
    expect(first).not.toHaveTextContent('$137.93');
    await user.click(screen.getByRole('button', { name: 'Instructor de prueba' }));
    expect(screen.getByRole('img', { name: text.split('Instructor de prueba') })).toBeVisible();
    for (const amount of [
      '$1,000.00',
      '$137.93',
      '$862.07',
      '$200.00',
      '$662.07',
      '$66.21',
      '$595.86',
    ]) {
      expect(first).toHaveTextContent(amount);
    }
    // Lo que hay que pagar no trae lo del curso sin instructor
    expect(instructors).toHaveTextContent(text.instructorsTotal);
    expect(instructors).toHaveTextContent('$595.86');
    expect(nobody).toHaveTextContent(text.unassigned);
    expect(total).toHaveTextContent(text.total);
    expect(total).toHaveTextContent('$2,000.00');
    expect(total).toHaveTextContent('$595.86');
    expect(screen.getByText(text.applied(16, null))).toBeVisible();
    expect(screen.getByText(text.nobody('$862.07', ['Curso B', 'Curso C']))).toBeVisible();
    // Las retenciones se explican en el cajón de las tasas
    expect(screen.queryByText(tax.withholdingNote)).toBeNull();
    await openTaxes(user);
    expect(screen.getByText(tax.withholdingNote)).toBeVisible();
  });

  it('cambia de mes y baja el archivo del que se ve', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    render(<RoyaltyReportCard api={api} />);
    await cards();
    const before = recentMonths(2)[1] ?? '';
    await user.selectOptions(screen.getByLabelText(text.month), before);
    await waitFor(() => {
      expect(api.report).toHaveBeenLastCalledWith(before);
    });
    await cards();
    await user.click(screen.getByRole('button', { name: text.csv }));
    expect(downloadTextFile).toHaveBeenCalledWith(
      text.csvFile(before),
      buildRoyaltyCsv(reportOf(before)),
      'text/csv',
    );
    expect(screen.getByText(text.csvDone)).toBeVisible();
  });

  it('un mes sin ventas lo dice y no deja bajar un archivo vacío', async () => {
    render(<RoyaltyReportCard api={fakeApi({ rows: [], unassigned: [] })} />);
    expect(await screen.findByText(text.empty)).toBeVisible();
    expect(screen.getByRole('button', { name: text.csv })).toBeDisabled();
  });

  it('las tasas piden confirmar, se guardan y el reporte se vuelve a leer', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    render(<RoyaltyReportCard api={api} />);
    await cards();
    await openTaxes(user);
    const save = () => screen.getByRole('button', { name: tax.save });
    expect(save()).toBeDisabled();
    const iva = screen.getByLabelText(tax.iva);
    await user.clear(iva);
    expect(screen.getByText(tax.invalid)).toBeVisible();
    expect(save()).toBeDisabled();
    await user.type(iva, '0');
    await user.click(save());
    expect(api.saveTaxes).not.toHaveBeenCalled();
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: tax.confirm }),
    );
    expect(api.saveTaxes).toHaveBeenCalledWith(
      { ivaPct: 0, isrWithholdingPct: 0, ivaWithholdingPct: 0 },
      comingMonths(1)[0],
    );
    expect(await screen.findByText(tax.saved)).toBeVisible();
    expect(api.report).toHaveBeenCalledTimes(2);
  });

  it('guarda desde un mes que viene, con las tasas de ese mes como punto de partida', async () => {
    const user = userEvent.setup();
    const next = comingMonths(2)[1] ?? '';
    const api = fakeApi({
      history: [{ ...INITIAL, ivaPct: 8, since: next, changedBy: 'Admin de prueba' }, INITIAL],
    });
    render(<RoyaltyReportCard api={api} />);
    await cards();
    await openTaxes(user);
    const save = () => screen.getByRole('button', { name: tax.save });
    // Este mes ya tiene 16. El que sigue tiene 8, así que ahí 16 sí es un cambio
    expect(save()).toBeDisabled();
    await user.selectOptions(screen.getByLabelText(tax.from), next);
    await user.click(save());
    expect(screen.getByText(tax.confirmBody(monthLabel(next)))).toBeVisible();
    await user.click(screen.getByRole('button', { name: tax.confirm }));
    expect(api.saveTaxes).toHaveBeenCalledWith(
      { ivaPct: 16, isrWithholdingPct: 0, ivaWithholdingPct: 0 },
      next,
    );
  });

  it('el historial dice desde cuándo vale cada cambio y quién lo guardó', async () => {
    const change = { ...INITIAL, ivaPct: 8, since: '2027-03-01', changedBy: 'Admin de prueba' };
    const user = userEvent.setup();
    render(<RoyaltyReportCard api={fakeApi({ history: [change, INITIAL] })} />);
    await openTaxes(user);
    const list = await screen.findByRole('list', { name: tax.history });
    const [first, last] = within(list).getAllByRole('listitem');
    expect(first).toHaveTextContent(tax.since(monthLabel('2027-03-01')));
    expect(first).toHaveTextContent('Admin de prueba');
    expect(last).toHaveTextContent(tax.since(null));
  });

  it('dice desde cuándo vale la tasa del mes que se ve', async () => {
    const taxes = {
      ivaPct: 8,
      isrWithholdingPct: 0,
      ivaWithholdingPct: 0,
      since: '2027-03-01',
      configured: true,
    };
    render(<RoyaltyReportCard api={fakeApi({ taxes })} />);
    expect(await screen.findByText(text.applied(8, monthLabel('2027-03-01')))).toBeVisible();
  });

  it('sin la tasa guardada queda pendiente, sin montos ni archivo, y deja guardarla', async () => {
    const taxes = {
      ivaPct: 0,
      isrWithholdingPct: 0,
      ivaWithholdingPct: 0,
      since: null,
      configured: false,
    };
    const user = userEvent.setup();
    render(<RoyaltyReportCard api={fakeApi({ taxes, history: [] })} />);
    expect(await screen.findByText(text.notConfigured)).toBeVisible();
    expect(screen.queryByRole('list', { name: text.title })).toBeNull();
    expect(screen.getByRole('button', { name: text.csv })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: text.setRate }));
    expect(screen.getByRole('button', { name: tax.save })).toBeEnabled();
  });

  it('si falta el segundo factor lo pide y no cierra la confirmación', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.saveTaxes.mockResolvedValue({ ok: false, reason: 'not_admin' });
    render(<RoyaltyReportCard api={api} />);
    await cards();
    await openTaxes(user);
    await user.type(screen.getByLabelText(tax.isrWithholding), '.5');
    await user.click(screen.getByRole('button', { name: tax.save }));
    await user.click(screen.getByRole('button', { name: tax.confirm }));
    await waitFor(() => {
      expect(asked.secondFactor).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('alertdialog')).toBeVisible();
    expect(api.report).toHaveBeenCalledTimes(1);
  });

  it('la falla de un intento no sale al volver a pedir la confirmación', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.saveTaxes.mockResolvedValue({ ok: false, reason: 'network' });
    render(<RoyaltyReportCard api={api} />);
    await cards();
    await openTaxes(user);
    await user.type(screen.getByLabelText(tax.isrWithholding), '.5');
    await user.click(screen.getByRole('button', { name: tax.save }));
    await user.click(screen.getByRole('button', { name: tax.confirm }));
    expect(await screen.findByRole('alert')).toBeVisible();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: tax.save }));
    expect(screen.getByRole('alertdialog')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('cierra el mes, anota un pago y anula otro, y cada vez vuelve a leer el saldo', async () => {
    const user = userEvent.setup();
    const [month = ''] = recentMonths(1);
    const [, before = ''] = recentMonths(2);
    const name = 'Instructora de prueba';
    const value: PayoutLedger = {
      currentMonth: '2099-01-01',
      closedThrough: before,
      nextMonth: month,
      closes: [
        {
          month: before,
          closedAt: '2027-01-01T15:00:00Z',
          closedBy: null,
          owedMxn: 500,
          adjustmentsMxn: 0,
        },
      ],
      rows: [{ instructorId: 'i1', name, owedMxn: 500, paidMxn: 100, pendingMxn: 400 }],
      unassignedMxn: 0,
      payouts: [
        {
          id: 7,
          instructorId: 'i1',
          name,
          month: before,
          amountMxn: 100,
          paidOn: '2027-01-02',
          reference: 'SPEI 0001',
          receiptPath: null,
          note: null,
          correctsId: null,
          voided: false,
          createdAt: '2027-01-02T18:00:00Z',
          createdBy: null,
        },
      ],
    };
    const ledgerApi = {
      balance: vi.fn<PayoutLedgerApi['balance']>(() => Promise.resolve({ ok: true, value })),
      closeMonth: vi.fn<PayoutLedgerApi['closeMonth']>((closed) =>
        Promise.resolve({ ok: true, value: closed }),
      ),
      recordPayout: vi.fn<PayoutLedgerApi['recordPayout']>(() =>
        Promise.resolve({ ok: true, value: 8 }),
      ),
      voidPayout: vi.fn<PayoutLedgerApi['voidPayout']>(() =>
        Promise.resolve({ ok: true, value: 9 }),
      ),
    };
    const reads = (times: number) =>
      waitFor(() => {
        expect(ledgerApi.balance).toHaveBeenCalledTimes(times);
      });
    render(<RoyaltyReportCard api={fakeApi()} ledgerApi={ledgerApi} />);

    await user.click(await screen.findByRole('button', { name: ledger.close(monthLabel(month)) }));
    await user.click(screen.getByRole('button', { name: ledger.closeConfirm }));
    expect(ledgerApi.closeMonth).toHaveBeenCalledWith(month);
    expect(await screen.findByText(ledger.closed(monthLabel(month)))).toBeVisible();
    await reads(2);

    await user.click(screen.getByRole('button', { name: ledger.payFor(name) }));
    await user.type(screen.getByLabelText(ledger.reference), 'SPEI 0002');
    await user.click(screen.getByRole('button', { name: ledger.payConfirm }));
    expect(ledgerApi.recordPayout).toHaveBeenCalledWith(
      expect.objectContaining({
        instructorId: 'i1',
        month: before,
        amountMxn: 400,
        reference: 'SPEI 0002',
      }),
    );
    expect(await screen.findByText(ledger.paid)).toBeVisible();
    await reads(3);

    await user.click(screen.getByRole('button', { name: ledger.payoutsTitle }));
    await user.click(screen.getByRole('button', { name: ledger.voidFor(name, '$100.00') }));
    await user.type(screen.getByLabelText(ledger.reason), 'Monto equivocado');
    await user.click(screen.getByRole('button', { name: ledger.voidConfirm }));
    expect(ledgerApi.voidPayout).toHaveBeenCalledWith(7, 'Monto equivocado');
    expect(await screen.findByText(ledger.voidDone)).toBeVisible();
    await reads(4);
  });

  it('trae el saldo de los instructores, con el mes que se ve para cerrarlo', async () => {
    const ledgerApi = {
      balance: vi.fn<PayoutLedgerApi['balance']>(() =>
        Promise.resolve({
          ok: true,
          value: {
            currentMonth: '2099-01-01',
            closedThrough: null,
            nextMonth: null,
            closes: [],
            rows: [],
            unassignedMxn: 0,
            payouts: [],
          },
        }),
      ),
      closeMonth: vi.fn<PayoutLedgerApi['closeMonth']>(),
      recordPayout: vi.fn<PayoutLedgerApi['recordPayout']>(),
      voidPayout: vi.fn<PayoutLedgerApi['voidPayout']>(),
    };
    render(<RoyaltyReportCard api={fakeApi()} ledgerApi={ledgerApi} />);
    const [month = ''] = recentMonths(1);
    expect(await screen.findByRole('heading', { name: ledger.balanceTitle })).toBeVisible();
    expect(
      await screen.findByRole('button', { name: ledger.close(monthLabel(month)) }),
    ).toBeEnabled();
    expect(ledgerApi.balance).toHaveBeenCalledTimes(1);
  });

  it('un mes que no termina no se cierra, y la razón va junto a cómo está', async () => {
    const [month = ''] = recentMonths(1);
    const ledgerApi = {
      balance: vi.fn<PayoutLedgerApi['balance']>(() =>
        Promise.resolve({
          ok: true,
          value: {
            currentMonth: month,
            closedThrough: null,
            nextMonth: null,
            closes: [],
            rows: [],
            unassignedMxn: 0,
            payouts: [],
          },
        }),
      ),
      closeMonth: vi.fn<PayoutLedgerApi['closeMonth']>(),
      recordPayout: vi.fn<PayoutLedgerApi['recordPayout']>(),
      voidPayout: vi.fn<PayoutLedgerApi['voidPayout']>(),
    };
    render(<RoyaltyReportCard api={fakeApi()} ledgerApi={ledgerApi} />);
    expect(
      await screen.findByRole('button', { name: ledger.close(monthLabel(month)) }),
    ).toBeDisabled();
    const why = screen.getByText(ledger.notYet);
    expect(why).toBeVisible();
    expect(why.parentElement).toContainElement(screen.getByText(text.monthOpen));
  });

  it('con la confirmación de las tasas a la vista, Escape regresa a los campos y no cierra', async () => {
    const user = userEvent.setup();
    render(<RoyaltyReportCard api={fakeApi()} />);
    await cards();
    await openTaxes(user);
    await user.type(screen.getByLabelText(tax.isrWithholding), '.5');
    await user.click(screen.getByRole('button', { name: tax.save }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByLabelText(tax.isrWithholding)).toHaveValue('0.5');
  });

  it('mientras el servidor no tiene la función, lo dice sin un error', async () => {
    const api = fakeApi();
    api.report.mockResolvedValue({ ok: false, reason: 'unknown', message: SERVER_UPDATE_NEEDED });
    render(<RoyaltyReportCard api={api} />);
    expect(await screen.findByText(text.unavailable)).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).toBeNull();
    // Sin reporte no hay archivo, cierre ni tasas que ofrecer
    expect(screen.queryByRole('button', { name: text.csv })).toBeNull();
    expect(screen.queryByRole('button', { name: tax.title })).toBeNull();
  });
});
