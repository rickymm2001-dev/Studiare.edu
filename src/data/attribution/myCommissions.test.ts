import { describe, expect, it, vi } from 'vitest';
import { fetchMyCommissions, MY_COMMISSIONS_PAGE } from './myCommissions';

const AT = '2027-03-02';
const reply = (data: unknown, error: unknown = null) => ({
  rpc: vi.fn().mockResolvedValue({ data, error }),
});

describe('fetchMyCommissions', () => {
  it('quien no es promotor recibe promoter en falso', async () => {
    const cloud = reply({ promoter: false });
    await expect(fetchMyCommissions(cloud as never, MY_COMMISSIONS_PAGE)).resolves.toEqual({
      promoter: false,
    });
    expect(cloud.rpc).toHaveBeenCalledWith('my_commissions', {
      p_limit: MY_COMMISSIONS_PAGE,
      p_offset: 0,
    });
  });

  it('lee el resumen y los renglones, con los montos como texto o como número', async () => {
    const cloud = reply({
      promoter: true,
      active: true,
      summary: { available_mxn: '40.00', pending_mxn: 20, paid_mxn: 10, balance_mxn: '30' },
      total: 30,
      rows: [
        {
          kind: 'accrual',
          amount_mxn: '40.00',
          level: 'direct',
          pct: '20.00',
          status: 'available',
          created_on: AT,
          available_on: AT,
        },
        {
          kind: 'payout',
          amount_mxn: -10,
          level: null,
          pct: null,
          status: 'paid',
          created_on: AT,
          available_on: null,
        },
      ],
    });
    const result = await fetchMyCommissions(cloud as never, 50);
    expect(cloud.rpc).toHaveBeenCalledWith('my_commissions', {
      p_limit: 50,
      p_offset: 0,
    });
    expect(result).toMatchObject({
      promoter: true,
      active: true,
      availableMxn: 40,
      pendingMxn: 20,
      paidMxn: 10,
      balanceMxn: 30,
      total: 30,
    });
    expect(result?.promoter ? result.rows.map((row) => row.amountMxn) : []).toEqual([40, -10]);
  });

  it('una hora o una razón de reversa en la respuesta no es la forma esperada', async () => {
    const row = { kind: 'reversal', amount_mxn: -4, level: null, pct: null, status: 'reversed' };
    const wrap = (r: unknown) =>
      reply({
        promoter: true,
        active: true,
        summary: { available_mxn: 0, pending_mxn: 0, paid_mxn: 0, balance_mxn: 0 },
        total: 1,
        rows: [r],
      });
    const withTime = { ...row, created_on: '2027-03-02T12:00:00Z', available_on: null };
    await expect(fetchMyCommissions(wrap(withTime) as never, 25)).resolves.toBeNull();
    const ok = await fetchMyCommissions(
      wrap({ ...row, created_on: AT, available_on: null }) as never,
      25,
    );
    expect(ok?.promoter ? ok.rows[0] : null).toEqual({
      kind: 'reversal',
      amountMxn: -4,
      level: null,
      pct: null,
      status: 'reversed',
      createdOn: AT,
      availableOn: null,
    });
  });

  it('una respuesta con otra forma, un error de la base o una falla de red dan null', async () => {
    await expect(fetchMyCommissions(reply({ promoter: true }) as never, 0)).resolves.toBeNull();
    await expect(
      fetchMyCommissions(reply(null, { code: '42501' }) as never, 0),
    ).resolves.toBeNull();
    const broken = { rpc: vi.fn().mockRejectedValue(new Error('red')) };
    await expect(fetchMyCommissions(broken as never, 0)).resolves.toBeNull();
  });
});
