import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  PENDING_INVITE_KEY,
  claimPendingAttribution,
  clearPendingInvite,
  inviteLink,
  inviteTokenFromParam,
  isAttributionSettled,
  loadMyReferralLinkClaiming,
  PENDING_INVITE_DAYS,
  readPendingInvite,
  storePendingInvite,
} from './pendingInvite';

const TOKEN = '0123456789abcdef0123456789abcdef';
const AUTH = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}

function cloudAnswering(reply: { data?: unknown; error?: unknown } | Error) {
  const rpc = vi.fn((_name: string, _args?: unknown) =>
    reply instanceof Error
      ? Promise.reject(reply)
      : Promise.resolve({ data: reply.data ?? null, error: reply.error ?? null }),
  );
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
}

describe('token del enlace', () => {
  it('lee el token limpio y rechaza lo que no lo es', () => {
    expect(inviteTokenFromParam(` ${TOKEN.toUpperCase()} `)).toBe(TOKEN);
    expect(inviteTokenFromParam('corto')).toBeNull();
    expect(inviteTokenFromParam('<script>')).toBeNull();
    expect(inviteTokenFromParam(undefined)).toBeNull();
  });

  it('se guarda, se lee y se borra', () => {
    const storage = memoryStorage();
    storePendingInvite(TOKEN, storage, 1000);
    expect(JSON.parse(storage.values.get(PENDING_INVITE_KEY) ?? '')).toEqual({
      token: TOKEN,
      savedAt: 1000,
    });
    expect(readPendingInvite(storage, 2000)).toBe(TOKEN);
    clearPendingInvite(storage);
    expect(readPendingInvite(storage)).toBeNull();
  });

  it('no guarda lo que no es un token y ignora lo corrupto', () => {
    const storage = memoryStorage();
    storePendingInvite('x', storage);
    expect(storage.values.size).toBe(0);
    storage.values.set(PENDING_INVITE_KEY, 'basura');
    expect(readPendingInvite(storage)).toBeNull();
  });

  it('el primer enlace gana y uno posterior no lo sobrescribe', () => {
    const storage = memoryStorage();
    const other = 'fedcba9876543210fedcba9876543210';
    storePendingInvite(TOKEN, storage, 1000);
    storePendingInvite(other, storage, 2000);
    expect(readPendingInvite(storage, 3000)).toBe(TOKEN);
  });

  it('a los 30 días se descarta, y entonces un enlace nuevo sí se guarda', () => {
    const storage = memoryStorage();
    const day = 24 * 60 * 60 * 1000;
    const other = 'fedcba9876543210fedcba9876543210';
    storePendingInvite(TOKEN, storage, 0);
    expect(readPendingInvite(storage, PENDING_INVITE_DAYS * day)).toBe(TOKEN);
    expect(readPendingInvite(storage, PENDING_INVITE_DAYS * day + 1)).toBeNull();
    expect(storage.values.size).toBe(0);
    storePendingInvite(TOKEN, storage, 0);
    storePendingInvite(other, storage, (PENDING_INVITE_DAYS + 1) * day);
    expect(readPendingInvite(storage, (PENDING_INVITE_DAYS + 1) * day)).toBe(other);
  });

  it('un token viejo guardado como texto suelto se descarta', () => {
    const storage = memoryStorage();
    storage.values.set(PENDING_INVITE_KEY, TOKEN);
    expect(readPendingInvite(storage)).toBeNull();
    expect(storage.values.size).toBe(0);
  });

  it('arma el enlace con la ruta pública y solo el token', () => {
    expect(inviteLink(TOKEN, 'https://studiare.mx', '/')).toBe(`https://studiare.mx/i/${TOKEN}`);
    expect(inviteLink(TOKEN, 'https://x.github.io', '/Studiare/')).toBe(
      `https://x.github.io/Studiare/i/${TOKEN}`,
    );
  });
});

describe('loadMyReferralLinkClaiming', () => {
  it('si el servidor dice claim_first, reclama con el token guardado, lo borra y vuelve a pedir', async () => {
    const storage = memoryStorage();
    storePendingInvite(TOKEN, storage);
    const replies = [{ claim_first: true }, 'linked', { token: TOKEN, registered: 0 }];
    const rpc = vi.fn((_name: string, _args?: unknown) =>
      Promise.resolve({ data: replies.shift() ?? null, error: null }),
    );
    const cloud = { rpc } as unknown as SupabaseClient;
    expect(await loadMyReferralLinkClaiming(cloud, storage)).toEqual({
      token: TOKEN,
      registered: 0,
    });
    expect(rpc.mock.calls.map((call) => call[0])).toEqual([
      'my_referral_link',
      'claim_attribution',
      'my_referral_link',
    ]);
    expect(rpc.mock.calls[1]?.[1]).toEqual({ p_token: TOKEN });
    expect(readPendingInvite(storage)).toBeNull();
  });

  it('sin token guardado reclama sin token', async () => {
    const storage = memoryStorage();
    const replies = [{ claim_first: true }, 'alone', { token: TOKEN, registered: 0 }];
    const rpc = vi.fn((_name: string, _args?: unknown) =>
      Promise.resolve({ data: replies.shift() ?? null, error: null }),
    );
    await loadMyReferralLinkClaiming({ rpc } as unknown as SupabaseClient, storage);
    expect(rpc.mock.calls[1]?.[1]).toEqual({ p_token: null });
  });

  it('si el reclamo falla o sigue pidiendo claim_first, devuelve null sin buclear', async () => {
    const storage = memoryStorage();
    const failing = vi.fn((name: string) =>
      Promise.resolve(
        name === 'claim_attribution'
          ? { data: null, error: { code: 'x' } }
          : { data: { claim_first: true }, error: null },
      ),
    );
    expect(
      await loadMyReferralLinkClaiming({ rpc: failing } as unknown as SupabaseClient, storage),
    ).toBeNull();
    const looping = vi.fn((name: string) =>
      Promise.resolve({
        data: name === 'claim_attribution' ? 'alone' : { claim_first: true },
        error: null,
      }),
    );
    expect(
      await loadMyReferralLinkClaiming({ rpc: looping } as unknown as SupabaseClient, storage),
    ).toBeNull();
    expect(looping).toHaveBeenCalledTimes(3);
  });

  it('con enlace ya listo no reclama', async () => {
    const { cloud, rpc } = cloudAnswering({ data: { token: TOKEN, registered: 2 } });
    expect(await loadMyReferralLinkClaiming(cloud, memoryStorage())).toEqual({
      token: TOKEN,
      registered: 2,
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe('claimPendingAttribution', () => {
  it('manda el token guardado una sola vez, lo borra y marca la cuenta como resuelta', async () => {
    const storage = memoryStorage();
    storePendingInvite(TOKEN, storage);
    const { cloud, rpc } = cloudAnswering({ data: 'linked' });
    expect(await claimPendingAttribution(cloud, AUTH, storage)).toBe('linked');
    expect(rpc).toHaveBeenCalledWith('claim_attribution', { p_token: TOKEN });
    expect(readPendingInvite(storage)).toBeNull();
    expect(isAttributionSettled(AUTH, storage)).toBe(true);
    expect(await claimPendingAttribution(cloud, AUTH, storage)).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('sin token también llama una vez, para que la alta sin enlace deje su fila', async () => {
    const storage = memoryStorage();
    const { cloud, rpc } = cloudAnswering({ data: 'alone' });
    expect(await claimPendingAttribution(cloud, AUTH, storage)).toBe('alone');
    expect(rpc).toHaveBeenCalledWith('claim_attribution', { p_token: null });
  });

  it('si no hubo respuesta deja el token y no marca nada, para el siguiente intento', async () => {
    const storage = memoryStorage();
    storePendingInvite(TOKEN, storage);
    expect(
      await claimPendingAttribution(cloudAnswering(new Error('red')).cloud, AUTH, storage),
    ).toBe('failed');
    expect(readPendingInvite(storage)).toBe(TOKEN);
    expect(isAttributionSettled(AUTH, storage)).toBe(false);
  });

  it('con cualquier respuesta del servidor, también rechazada, deja de intentar', async () => {
    const storage = memoryStorage();
    storePendingInvite(TOKEN, storage);
    const { cloud } = cloudAnswering({ data: 'late' });
    expect(await claimPendingAttribution(cloud, AUTH, storage)).toBe('late');
    expect(isAttributionSettled(AUTH, storage)).toBe(true);
  });

  it('dos llamadas a la vez comparten una sola', async () => {
    const storage = memoryStorage();
    const { cloud, rpc } = cloudAnswering({ data: 'alone' });
    const [a, b] = await Promise.all([
      claimPendingAttribution(cloud, AUTH, storage),
      claimPendingAttribution(cloud, AUTH, storage),
    ]);
    expect(a).toBe('alone');
    expect(b).toBe('alone');
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
