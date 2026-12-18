import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  claimAttribution,
  fetchMyReferralLink,
  listAttribution,
  listPromoters,
  revokePromoter,
  setPromoter,
} from './attribution';

const TOKEN = '0123456789abcdef0123456789abcdef';
const USER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

function cloudAnswering(reply: { data?: unknown; error?: unknown } | Error) {
  const rpc = vi.fn((_name: string, _args?: unknown) =>
    reply instanceof Error
      ? Promise.reject(reply)
      : Promise.resolve({ data: reply.data ?? null, error: reply.error ?? null }),
  );
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
}

describe('mi enlace', () => {
  it('lee el token y el número de registrados, y nada más', async () => {
    const { cloud } = cloudAnswering({ data: { token: TOKEN, registered: 3 } });
    expect(await fetchMyReferralLink(cloud)).toEqual({ token: TOKEN, registered: 3 });
  });

  it('entiende claim_first', async () => {
    expect(await fetchMyReferralLink(cloudAnswering({ data: { claim_first: true } }).cloud)).toBe(
      'claim_first',
    );
  });

  it('rechaza un token con otra forma, un error o una red caída', async () => {
    expect(
      await fetchMyReferralLink(cloudAnswering({ data: { token: 'corto', registered: 0 } }).cloud),
    ).toBeNull();
    expect(
      await fetchMyReferralLink(cloudAnswering({ error: { code: '42501' } }).cloud),
    ).toBeNull();
    expect(
      await fetchMyReferralLink(cloudAnswering(new TypeError('Failed to fetch')).cloud),
    ).toBeNull();
  });
});

describe('claimAttribution', () => {
  it('manda solo el token y entiende cada respuesta', async () => {
    for (const result of ['linked', 'alone', 'invalid', 'own', 'late', 'already'] as const) {
      const { cloud, rpc } = cloudAnswering({ data: result });
      expect(await claimAttribution(cloud, TOKEN)).toBe(result);
      expect(rpc).toHaveBeenCalledWith('claim_attribution', { p_token: TOKEN });
    }
  });

  it('sin token manda null y una respuesta rara es failed', async () => {
    const { cloud, rpc } = cloudAnswering({ data: 'otra' });
    expect(await claimAttribution(cloud, null)).toBe('failed');
    expect(rpc).toHaveBeenCalledWith('claim_attribution', { p_token: null });
    expect(await claimAttribution(cloudAnswering({ error: { code: '42501' } }).cloud, null)).toBe(
      'failed',
    );
    expect(await claimAttribution(cloudAnswering(new Error('x')).cloud, null)).toBe('failed');
  });
});

describe('funciones del admin', () => {
  it('lista la atribución con su promotor raíz', async () => {
    const { cloud, rpc } = cloudAnswering({
      data: [
        {
          user_id: USER,
          alias: 'A',
          email: 'a@x.mx',
          source: 'link',
          reason: null,
          inviter_id: USER,
          inviter_alias: 'P',
          root_promoter_id: USER,
          root_alias: 'P',
          created_at: '2026-12-01T00:00:00Z',
        },
      ],
    });
    const result = await listAttribution(cloud, { offset: 50, rootPromoterId: USER });
    expect(result.ok && result.value.rows[0]?.rootAlias).toBe('P');
    // El servidor de hoy no dice cuántos hay en total
    expect(result.ok && result.value.total).toBeNull();
    expect(rpc).toHaveBeenCalledWith('admin_list_attribution', {
      p_limit: 50,
      p_offset: 50,
      p_root: USER,
    });
  });

  it('sin filtro pide la primera página de todos, y lee el total si el servidor lo manda', async () => {
    const row = {
      user_id: USER,
      alias: 'A',
      email: null,
      source: 'alone',
      reason: 'no_link',
      inviter_id: null,
      inviter_alias: null,
      root_promoter_id: null,
      root_alias: null,
      created_at: '2026-12-01T00:00:00Z',
    };
    const { cloud, rpc } = cloudAnswering({ data: [{ ...row, total: '132' }] });
    const result = await listAttribution(cloud);
    expect(result.ok && result.value.total).toBe(132);
    expect(rpc).toHaveBeenCalledWith('admin_list_attribution', {
      p_limit: 50,
      p_offset: 0,
      p_root: null,
    });
    const empty = await listAttribution(cloudAnswering({ data: [] }).cloud);
    expect(empty).toEqual({ ok: true, value: { rows: [], total: null } });
  });

  it('traduce los errores y no deja pasar filas con otra forma', async () => {
    expect(await listAttribution(cloudAnswering({ error: { code: '42501' } }).cloud)).toEqual({
      ok: false,
      reason: 'not_admin',
    });
    expect(await listAttribution(cloudAnswering({ error: { code: '28000' } }).cloud)).toEqual({
      ok: false,
      reason: 'no_session',
    });
    expect(await listAttribution(cloudAnswering({ error: {} }).cloud)).toEqual({
      ok: false,
      reason: 'network',
    });
    expect(await listAttribution(cloudAnswering(new Error('x')).cloud)).toEqual({
      ok: false,
      reason: 'network',
    });
    expect(await listAttribution(cloudAnswering({ data: [{ source: 'otra' }] }).cloud)).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });

  it('lista promotores con las tasas de la fila', async () => {
    const { cloud } = cloudAnswering({
      data: [
        {
          user_id: USER,
          alias: 'P',
          email: null,
          direct_pct: '20.00',
          second_pct: '10.00',
          since: '2026-12-01T00:00:00Z',
          revoked_at: null,
          students: 3,
        },
      ],
    });
    const result = await listPromoters(cloud);
    expect(result.ok && result.value[0]).toMatchObject({
      directPct: 20,
      secondPct: 10,
      students: 3,
      revokedAt: null,
    });
  });

  it('da de alta sin mandar tasas si el admin no las escribió, y da de baja', async () => {
    const set = cloudAnswering({ data: null });
    expect(await setPromoter(set.cloud, { userId: USER })).toEqual({ ok: true, value: true });
    expect(set.rpc).toHaveBeenCalledWith('admin_set_promoter', {
      p_user: USER,
      p_direct_pct: null,
      p_second_pct: null,
      p_note: null,
    });
    const revoke = cloudAnswering({ data: true });
    expect(await revokePromoter(revoke.cloud, USER, 'nota')).toEqual({ ok: true, value: true });
    expect(revoke.rpc).toHaveBeenCalledWith('admin_revoke_promoter', {
      p_user: USER,
      p_note: 'nota',
    });
  });
});
