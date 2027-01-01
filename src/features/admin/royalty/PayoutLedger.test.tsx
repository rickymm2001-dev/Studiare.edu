// @vitest-environment jsdom
// Pagos a instructores, dentro de Pagos. Cerrar el mes que se ve en orden, anotar un pago que no pasa de lo
// pendiente, anularlo con su motivo y lo que dice mientras el servidor no tiene el libro. Montos y referencias de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PayoutLedger as Ledger, PayoutLedgerApi } from '@/data/admin/royalty/payoutLedger';
import { SERVER_UPDATE_NEEDED } from '@/data/admin/royalty/royaltyReport';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { monthLabel } from '../commissionMonths';
import { todayInMerida } from '../courseAdminDates';
import { fail, ok } from '../courseAdminFakeApi';
import { CloseMonth, LedgerBalances } from './PayoutLedger';
import { PayoutsDrawer } from './PayoutsDrawer';
import { useActionNote, useCourseAdminLoad } from '../courseAdminState';
import { ActionNote } from '../CourseAdminShared';
import { closeStateOf, readPayoutAmount, whyNot } from './payoutLedgerView';

vi.setConfig({ testTimeout: 30_000 });
const asked = vi.hoisted(() => ({ secondFactor: vi.fn() }));
vi.mock('@/features/physician/secondFactor', () => ({ askSecondFactor: asked.secondFactor }));

const text = royaltyTaxesText.ledger;
const IN1 = '00000000-0000-4000-8000-0000000000b1';
const IN2 = '00000000-0000-4000-8000-0000000000b2';

beforeEach(() => {
  stubViewport('wide');
  asked.secondFactor.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LEDGER: Ledger = {
  currentMonth: '2027-04-01',
  closedThrough: '2027-02-01',
  nextMonth: '2027-03-01',
  closes: [
    {
      month: '2027-02-01',
      closedAt: '2027-03-02T15:00:00Z',
      closedBy: 'Admin de prueba',
      owedMxn: 1163.79,
      adjustmentsMxn: 0,
    },
  ],
  rows: [
    {
      instructorId: IN1,
      name: 'Instructora de prueba',
      owedMxn: 775.86,
      paidMxn: 300,
      pendingMxn: 475.86,
    },
    { instructorId: IN2, name: null, owedMxn: 387.93, paidMxn: 387.93, pendingMxn: 0 },
  ],
  unassignedMxn: 862.07,
  payouts: [
    {
      id: 2,
      instructorId: IN1,
      name: 'Instructora de prueba',
      month: '2027-02-01',
      amountMxn: -100,
      paidOn: '2027-03-06',
      reference: 'SPEI 0001',
      receiptPath: null,
      note: 'Monto equivocado',
      correctsId: 1,
      voided: false,
      createdAt: '2027-03-06T18:00:00Z',
      createdBy: 'Admin de prueba',
    },
    {
      id: 1,
      instructorId: IN1,
      name: 'Instructora de prueba',
      month: '2027-02-01',
      amountMxn: 100,
      paidOn: '2027-03-05',
      reference: 'SPEI 0001',
      receiptPath: 'comprobantes/2027-02/spei.pdf',
      note: null,
      correctsId: null,
      voided: true,
      createdAt: '2027-03-05T18:00:00Z',
      createdBy: 'Admin de prueba',
    },
    {
      id: 3,
      instructorId: IN2,
      name: null,
      month: '2027-02-01',
      amountMxn: 387.93,
      paidOn: '2027-03-07',
      reference: 'SPEI 0002',
      receiptPath: null,
      note: null,
      correctsId: null,
      voided: false,
      createdAt: '2027-03-07T18:00:00Z',
      createdBy: null,
    },
  ],
};

function fakeLedgerApi(patch: Partial<PayoutLedgerApi> = {}, ledger: Ledger = LEDGER) {
  return {
    balance: vi.fn<PayoutLedgerApi['balance']>(() => Promise.resolve(ok(ledger))),
    closeMonth: vi.fn<PayoutLedgerApi['closeMonth']>((month) => Promise.resolve(ok(month))),
    recordPayout: vi.fn<PayoutLedgerApi['recordPayout']>(() => Promise.resolve(ok(9))),
    voidPayout: vi.fn<PayoutLedgerApi['voidPayout']>(() => Promise.resolve(ok(10))),
    ...patch,
  };
}

/** La razón va junto a cómo está el mes, que lo pinta RoyaltyReportCard */
function Why({ ledger, month }: { ledger: Ledger; month: string }) {
  const status = closeStateOf(ledger, month);
  return status.kind === 'open' ? null : <p>{whyNot(status)}</p>;
}

/** Las tres piezas del libro con una sola lectura, como las junta RoyaltyReportCard, y con el mes puesto a mano */
function LedgerAt({ month, api }: { month: string; api: PayoutLedgerApi }) {
  const { state, reload, refresh } = useCourseAdminLoad(() => api.balance(), 'ledger');
  const { note, setNote } = useActionNote();
  return (
    <>
      <LedgerBalances
        state={state}
        onRetry={reload}
        pay={(draft) => api.recordPayout(draft)}
        onPaid={refresh}
      />
      <ActionNote note={note} />
      {state.status === 'ready' ? (
        <>
          <Why ledger={state.value} month={month} />
          <CloseMonth
            ledger={state.value}
            month={month}
            close={(value) => api.closeMonth(value)}
            onDone={(message) => {
              setNote({ kind: 'ok', text: message });
              refresh();
            }}
          />
          <PayoutsDrawer
            payouts={state.value.payouts}
            voidPayout={(id, reason) => api.voidPayout(id, reason)}
            onVoided={refresh}
          />
        </>
      ) : null}
    </>
  );
}

const openPayouts = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: text.payoutsTitle }));
};

describe('Pagos a instructores', () => {
  it('muestra el último cierre, el saldo de cada instructor, lo sin instructor y los pagos anotados', async () => {
    const user = userEvent.setup();
    render(<LedgerAt month="2027-03-01" api={fakeLedgerApi()} />);
    expect(
      await screen.findByText(text.closedThrough(monthLabel('2027-02-01')), { exact: false }),
    ).toBeVisible();
    const balance = screen.getByRole('table', { name: text.balanceTitle });
    const rows = within(balance).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('Instructora de prueba');
    expect(rows[1]).toHaveTextContent(text.noName);
    expect(
      within(rows[0] as HTMLElement).getByRole('progressbar', {
        name: text.paidShare('Instructora de prueba', '$300.00', '$775.86'),
      }),
    ).toBeVisible();
    expect(within(rows[0] as HTMLElement).getByText('$475.86')).toBeVisible();
    expect(screen.getByText(text.unassigned('$862.07'))).toBeVisible();
    await openPayouts(user);
    const payouts = screen.getByRole('list', { name: text.payoutsTitle });
    expect(within(payouts).getByText(text.voided)).toBeVisible();
    expect(within(payouts).getByText(text.voids('Monto equivocado'))).toBeVisible();
    expect(
      within(payouts).getByText(text.receiptAt('comprobantes/2027-02/spei.pdf')),
    ).toBeVisible();
    // Solo el pago que sigue en pie se puede anular. Ni la anulación ni el ya anulado
    expect(within(payouts).getAllByRole('button', { name: /Anular/ })).toHaveLength(1);
  });

  it('cierra el mes que sigue con confirmación y vuelve a leer el saldo', async () => {
    const api = fakeLedgerApi();
    const user = userEvent.setup();
    render(<LedgerAt month="2027-03-01" api={api} />);
    await user.click(await screen.findByRole('button', { name: text.close('marzo de 2027') }));
    const dialog = screen.getByRole('alertdialog', { name: text.closeTitle('marzo de 2027') });
    await user.click(within(dialog).getByRole('button', { name: text.closeConfirm }));
    expect(api.closeMonth).toHaveBeenCalledWith('2027-03-01');
    expect(await screen.findByText(text.closed('marzo de 2027'))).toBeVisible();
    await waitFor(() => {
      expect(api.balance).toHaveBeenCalledTimes(2);
    });
  });

  it('no deja cerrar un mes que no termina, uno cerrado ni uno fuera de orden, y dice por qué', async () => {
    const cases = [
      ['2027-04-01', text.notYet],
      ['2027-01-01', text.alreadyClosed],
      ['2027-02-01', text.alreadyClosed],
    ] as const;
    for (const [month, why] of cases) {
      render(<LedgerAt month={month} api={fakeLedgerApi()} />);
      expect(
        await screen.findByRole('button', { name: text.close(monthLabel(month)) }),
      ).toBeDisabled();
      expect(screen.getByText(why)).toBeVisible();
      cleanup();
    }
    const fresh = { ...LEDGER, closedThrough: '2027-01-01', nextMonth: '2027-02-01' };
    render(<LedgerAt month="2027-03-01" api={fakeLedgerApi({}, fresh)} />);
    expect(await screen.findByRole('button', { name: text.close('marzo de 2027') })).toBeDisabled();
    expect(screen.getByText(text.inOrder('febrero de 2027'))).toBeVisible();
  });

  it('el primer cierre puede ser cualquier mes que ya terminó', () => {
    const none = { currentMonth: '2027-04-01', closedThrough: null, nextMonth: null };
    expect(closeStateOf(none, '2027-01-01')).toEqual({ kind: 'open' });
    expect(closeStateOf(none, '2027-04-01')).toEqual({ kind: 'not_yet' });
  });

  it('anota un pago con lo pendiente ya puesto, la fecha de hoy y la referencia', async () => {
    const api = fakeLedgerApi();
    const user = userEvent.setup();
    render(<LedgerAt month="2027-03-01" api={api} />);
    await user.click(
      await screen.findByRole('button', { name: text.payFor('Instructora de prueba') }),
    );
    const dialog = screen.getByRole('dialog', {
      name: text.payTitle('Instructora de prueba'),
    });
    const amount = within(dialog).getByLabelText(text.amount);
    expect(amount).toHaveValue('475.86');
    expect(within(dialog).getByLabelText(text.paidOn)).toHaveValue(todayInMerida());
    const confirm = within(dialog).getByRole('button', { name: text.payConfirm });
    // Más de lo pendiente no se manda
    await user.clear(amount);
    await user.type(amount, '475.87');
    expect(confirm).toBeDisabled();
    expect(within(dialog).getByText(text.amountInvalid)).toBeVisible();
    await user.clear(amount);
    await user.type(amount, '200');
    // Sin referencia lo dice y no manda nada
    await user.click(confirm);
    expect(within(dialog).getByText(text.referenceRequired)).toBeVisible();
    expect(api.recordPayout).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(text.reference), '  SPEI 0003 ');
    await user.click(confirm);
    expect(api.recordPayout).toHaveBeenCalledWith({
      instructorId: IN1,
      month: '2027-02-01',
      amountMxn: 200,
      paidOn: todayInMerida(),
      reference: 'SPEI 0003',
      receiptPath: null,
    });
    expect(await screen.findByText(text.paid)).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a quien ya no tiene saldo no le ofrece el pago, y con saldo en contra dice qué pasa', async () => {
    const [first, second] = LEDGER.rows;
    if (!first || !second) throw new Error('faltan renglones de prueba');
    const ledger = { ...LEDGER, rows: [{ ...first, pendingMxn: -20 }, second] };
    render(<LedgerAt month="2027-03-01" api={fakeLedgerApi({}, ledger)} />);
    expect(await screen.findByText(text.upToDate)).toBeVisible();
    expect(screen.getByText(text.carried)).toBeVisible();
    expect(screen.queryByText(text.payButton)).toBeNull();
  });

  it('anula un pago solo con motivo', async () => {
    const api = fakeLedgerApi();
    const user = userEvent.setup();
    render(<LedgerAt month="2027-03-01" api={api} />);
    await openPayouts(user);
    await user.click(
      await screen.findByRole('button', { name: text.voidFor(text.noName, '$387.93') }),
    );
    const dialog = screen.getByRole('alertdialog', { name: text.voidTitle });
    const confirm = within(dialog).getByRole('button', { name: text.voidConfirm });
    await user.type(within(dialog).getByLabelText(text.reason), 'no');
    await user.click(confirm);
    expect(within(dialog).getByText(text.reasonRequired)).toBeVisible();
    expect(api.voidPayout).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(text.reason), ' era otro instructor');
    await user.click(confirm);
    expect(api.voidPayout).toHaveBeenCalledWith(3, 'no era otro instructor');
    expect(await screen.findByText(text.voidDone)).toBeVisible();
  });

  it('sin segundo factor lo pide y deja el texto de la falla; el rechazo de la base se lee tal cual', async () => {
    const message = 'Ese mes ya está cerrado';
    const api = fakeLedgerApi({
      closeMonth: vi
        .fn<PayoutLedgerApi['closeMonth']>()
        .mockResolvedValueOnce(fail('not_admin'))
        .mockResolvedValueOnce(fail('invalid', message)),
    });
    const user = userEvent.setup();
    render(<LedgerAt month="2027-03-01" api={api} />);
    await user.click(await screen.findByRole('button', { name: text.close('marzo de 2027') }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: text.closeConfirm }));
    expect(asked.secondFactor).toHaveBeenCalledTimes(1);
    await user.click(within(dialog).getByRole('button', { name: text.closeConfirm }));
    expect(await within(dialog).findByText(message)).toBeVisible();
    expect(screen.getByRole('alertdialog')).toBeVisible();
  });

  it('mientras el servidor no tiene el libro lo dice sin alarma', async () => {
    const api = fakeLedgerApi({
      balance: () => Promise.resolve(fail('unknown', SERVER_UPDATE_NEEDED)),
    });
    render(<LedgerAt month="2027-03-01" api={api} />);
    expect(await screen.findByText(text.unavailable)).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sin instructores en el libro todavía lo dice', async () => {
    const empty = {
      ...LEDGER,
      closedThrough: null,
      nextMonth: null,
      closes: [],
      rows: [],
      payouts: [],
      unassignedMxn: 0,
    };
    const user = userEvent.setup();
    render(<LedgerAt month="2027-03-01" api={fakeLedgerApi({}, empty)} />);
    expect(await screen.findByText(text.empty)).toBeVisible();
    expect(screen.getByText(text.closedThrough(null), { exact: false })).toBeVisible();
    await openPayouts(user);
    expect(screen.getByText(text.payoutsEmpty)).toBeVisible();
  });
});

describe('el monto de un pago', () => {
  it('acepta hasta lo pendiente con dos decimales y nada más', () => {
    expect(readPayoutAmount('475.86', 475.86)).toBe(475.86);
    expect(readPayoutAmount('100', 475.86)).toBe(100);
    expect(readPayoutAmount('475.87', 475.86)).toBeNull();
    expect(readPayoutAmount('0', 475.86)).toBeNull();
    expect(readPayoutAmount('abc', 475.86)).toBeNull();
  });
});
