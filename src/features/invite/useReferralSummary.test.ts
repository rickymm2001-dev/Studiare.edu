// @vitest-environment jsdom
// El resumen para invitar. De dónde salen las cifras y cuándo no se muestra nada
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { resetReferralSummary, useReferralSummary } from './useReferralSummary';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/data/cloud/client', () => ({
  cloudConfigured: () => true,
  getCloud: () => ({ rpc }),
  loadCloud: () => Promise.resolve({ rpc }),
}));

const CREDITS = {
  enabled: true,
  rules: { percent: 13, available_after_days: 9, expires_months: 5, max_share_percent: 40 },
  summary: { available_mxn: 80, pending_mxn: 0, next_expiry_on: null, next_expiry_mxn: null },
  total: 0,
  rows: [],
};
const PROMOTER = {
  promoter: true,
  active: true,
  summary: { available_mxn: 0, pending_mxn: 0, paid_mxn: 0, balance_mxn: 0 },
  total: 0,
  rows: [],
};
const answer = (credits: unknown, commissions: unknown = { promoter: false }) => {
  rpc.mockImplementation((name: string) =>
    Promise.resolve({ data: name === 'my_credits' ? credits : commissions, error: null }),
  );
};
const link = (authId: string) => {
  useCloud.setState({
    state: {
      status: 'linked',
      identity: { authId, email: 'a@b.test', role: 'student', alias: null },
    },
  });
};
const settled = async (calls: number) => {
  await waitFor(() => {
    expect(rpc).toHaveBeenCalledTimes(calls);
  });
  await Promise.resolve();
};

beforeEach(() => {
  link('cuenta-1');
});
afterEach(() => {
  cleanup();
  resetReferralSummary();
  rpc.mockReset();
  useCloud.setState({ state: { status: 'off' } });
});

describe('useReferralSummary', () => {
  it('trae las reglas y el saldo que manda la base, y los pide una vez por cuenta', async () => {
    answer(CREDITS);
    const first = renderHook(() => useReferralSummary());
    expect(first.result.current).toBeNull();
    await waitFor(() => {
      expect(first.result.current).toEqual({
        percent: 13,
        availableAfterDays: 9,
        expiresMonths: 5,
        maxSharePercent: 40,
        availableMxn: 80,
      });
    });
    const second = renderHook(() => useReferralSummary());
    await waitFor(() => {
      expect(second.result.current?.percent).toBe(13);
    });
    expect(rpc).toHaveBeenCalledTimes(2);
    link('cuenta-2');
    await settled(4);
  });

  it.each([
    ['los créditos apagados', { enabled: false }, { promoter: false }],
    ['un promotor vigente', CREDITS, PROMOTER],
    ['una respuesta sin forma', { enabled: true }, { promoter: false }],
    ['un porcentaje en cero', { ...CREDITS, rules: { ...CREDITS.rules, percent: 0 } }, undefined],
  ])('con %s no hay resumen', async (_, credits, commissions) => {
    answer(credits, commissions);
    const { result } = renderHook(() => useReferralSummary());
    await settled(2);
    expect(result.current).toBeNull();
  });

  it('sin cuenta en la nube no pide nada', () => {
    useCloud.setState({ state: { status: 'signed-out' } });
    const { result } = renderHook(() => useReferralSummary());
    expect(result.current).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('lo que falló se vuelve a pedir la siguiente vez', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '500' } });
    renderHook(() => useReferralSummary());
    await settled(2);
    cleanup();
    await waitFor(async () => {
      answer(CREDITS);
      const { result } = renderHook(() => useReferralSummary());
      await waitFor(() => {
        expect(result.current?.percent).toBe(13);
      });
    });
  });
});
