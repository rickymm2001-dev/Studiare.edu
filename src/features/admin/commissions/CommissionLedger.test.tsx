// @vitest-environment jsdom
// El libro de comisiones. Con una API falsa, sin tocar la nube. Solo lectura, por páginas. Los montos son datos de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMMISSIONS_PAGE_SIZE, type LedgerEntry } from '@/data/admin/commissions/commissionsApi';
import { formatMxn } from '@/data/admin/courses/money';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { showDate } from '../courseAdminDates';
import { fail, ok } from '../courseAdminFakeApi';
import { CommissionLedger } from './CommissionLedger';
import { ledgerDetail } from './ledgerDetail';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const copy = adminSettingsText.ledger;
const P1 = '11111111-1111-4111-8111-111111111111';
const ORDER = '22222222-2222-4222-8222-222222222222';
const CUT = '33333333-3333-4333-8333-333333333333';
const AT = '2027-03-02T12:00:00.000Z';

const accrual: LedgerEntry = {
  id: 1,
  kind: 'accrual',
  promoterId: P1,
  alias: 'Promotora de prueba',
  orderId: ORDER,
  level: 'direct',
  pct: 10,
  baseMxn: 100,
  amountMxn: 10,
  availableAt: AT,
  reason: null,
  cutId: null,
  reference: null,
  createdAt: AT,
};
const reversal: LedgerEntry = {
  ...accrual,
  id: 2,
  kind: 'reversal',
  level: null,
  pct: null,
  baseMxn: null,
  amountMxn: -10,
  availableAt: null,
  reason: 'refund',
};
const payout: LedgerEntry = {
  ...reversal,
  id: 3,
  kind: 'payout',
  orderId: null,
  amountMxn: -25,
  reason: null,
  cutId: CUT,
  reference: 'SPEI-PRUEBA',
};

describe('ledgerDetail', () => {
  it('de una ganancia dice el nivel, el porcentaje, la base y desde cuándo está disponible', () => {
    expect(ledgerDetail(accrual)).toEqual([
      copy.accrual(copy.levels.direct, '10', formatMxn(100)),
      copy.availableOn(showDate(AT)),
    ]);
  });

  it('de una reversa dice por qué y de un pago su referencia', () => {
    expect(ledgerDetail(reversal)).toEqual([copy.reasons.refund]);
    expect(ledgerDetail(payout)).toEqual([copy.reference('SPEI-PRUEBA')]);
  });
});

describe('CommissionLedger', () => {
  it('lista cada renglón con su movimiento y su monto con signo, y nada que editar', async () => {
    const listLedger = vi.fn(() =>
      Promise.resolve(ok({ rows: [payout, reversal, accrual], total: 3 })),
    );
    render(<CommissionLedger api={{ listLedger }} />);
    const table = within(await screen.findByRole('table', { name: copy.title }));
    expect(listLedger).toHaveBeenCalledWith(0);
    expect(table.getByText(copy.kinds.accrual)).toBeVisible();
    expect(table.getByText(copy.kinds.reversal)).toBeVisible();
    expect(table.getByText(copy.kinds.payout)).toBeVisible();
    expect(table.getByText(formatMxn(-25))).toBeVisible();
    expect(table.getByText(formatMxn(10))).toBeVisible();
    expect(table.getByText(copy.reference('SPEI-PRUEBA'))).toBeVisible();
    expect(table.getAllByText('Promotora de prueba')).toHaveLength(3);
    // El libro solo se agrega. No hay botones ni campos
    expect(table.queryByRole('button')).toBeNull();
    expect(table.queryByRole('textbox')).toBeNull();
    expect(screen.getByText(copy.intro)).toBeVisible();
  });

  it('va por páginas', async () => {
    const user = userEvent.setup();
    const listLedger = vi.fn(() =>
      Promise.resolve(ok({ rows: [accrual], total: COMMISSIONS_PAGE_SIZE + 1 })),
    );
    render(<CommissionLedger api={{ listLedger }} />);
    await screen.findByRole('table', { name: copy.title });
    await user.click(screen.getByRole('button', { name: panelsLaneText.courseAdmin.next }));
    await waitFor(() => {
      expect(listLedger).toHaveBeenLastCalledWith(1);
    });
  });

  it('sin renglones lo dice', async () => {
    const listLedger = vi.fn(() => Promise.resolve(ok({ rows: [], total: 0 })));
    render(<CommissionLedger api={{ listLedger }} />);
    expect(await screen.findByText(copy.empty)).toBeVisible();
  });

  it('una falla sale con su reintento', async () => {
    const listLedger = vi.fn(() => Promise.resolve(fail('network')));
    render(<CommissionLedger api={{ listLedger }} />);
    expect(await screen.findByText(panelsLaneText.courseAdmin.failed.network)).toBeVisible();
    expect(screen.getByRole('button', { name: panelsLaneText.courseAdmin.retry })).toBeVisible();
  });
});
