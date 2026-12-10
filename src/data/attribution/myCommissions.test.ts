import { describe, expect, it, vi } from 'vitest';
import { fetchMyCommissions, MY_COMMISSIONS_PAGE } from './myCommissions';

const AT = '2027-03-02T12:00:00.000Z';
const reply = (data: unknown, error: unknown = null) => ({
  rpc: vi.fn().mockResolvedValue({ data, error }),
});

describe('fetchMyCommissions', () => {
  it('quien no es promotor recibe promoter en falso', async () => {
    const cloud = reply({ promoter: false });
    await expect(fetchMyCommissions(cloud as never, 0)).resolves.toEqual({ promoter: false });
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
          reason: null,
          status: 'available',
          created_at: AT,
          available_at: AT,
        },
        {
          kind: 'payout',
          amount_mxn: -10,
          level: null,
          pct: null,
          reason: null,
          status: 'paid',
          created_at: AT,
          available_at: null,
        },
      ],
    });
    const result = await fetchMyCommissions(cloud as never, 2);
    expect(cloud.rpc).toHaveBeenCalledWith('my_commissions', {
      p_limit: MY_COMMISSIONS_PAGE,
      p_offset: 2 * MY_COMMISSIONS_PAGE,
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

  it('una respuesta con otra forma, un error de la base o una falla de red dan null', async () => {
    await expect(fetchMyCommissions(reply({ promoter: true }) as never, 0)).resolves.toBeNull();
    await expect(
      fetchMyCommissions(reply(null, { code: '42501' }) as never, 0),
    ).resolves.toBeNull();
    const broken = { rpc: vi.fn().mockRejectedValue(new Error('red')) };
    await expect(fetchMyCommissions(broken as never, 0)).resolves.toBeNull();
  });
});
