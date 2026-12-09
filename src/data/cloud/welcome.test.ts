import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { verifyWelcomeLink } from './welcome';

function cloudWith(reply: unknown) {
  const verifyOtp = vi.fn().mockResolvedValue(reply);
  return { cloud: { auth: { verifyOtp } } as unknown as SupabaseClient, verifyOtp };
}

describe('verifyWelcomeLink', () => {
  it('canjea el token_hash como recuperación y abre la sesión', async () => {
    const { cloud, verifyOtp } = cloudWith({ data: { session: {} }, error: null });
    expect(await verifyWelcomeLink(cloud, 'abcdef0123456789')).toEqual({ ok: true });
    expect(verifyOtp).toHaveBeenCalledWith({
      token_hash: 'abcdef0123456789',
      type: 'recovery',
    });
  });

  it('un token con otra forma ni se manda', async () => {
    const { cloud, verifyOtp } = cloudWith({ data: { session: {} }, error: null });
    expect(await verifyWelcomeLink(cloud, 'x')).toEqual({ ok: false, reason: 'invalid' });
    expect(await verifyWelcomeLink(cloud, 'a b c d e f g h')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it('vencido o usado es invalid, el límite es rate_limited y lo demás failed', async () => {
    expect(
      await verifyWelcomeLink(
        cloudWith({ data: {}, error: { status: 403 } }).cloud,
        'abcdef0123456789',
      ),
    ).toEqual({ ok: false, reason: 'invalid' });
    expect(
      await verifyWelcomeLink(
        cloudWith({ data: {}, error: { status: 429 } }).cloud,
        'abcdef0123456789',
      ),
    ).toEqual({ ok: false, reason: 'rate_limited' });
    expect(
      await verifyWelcomeLink(
        cloudWith({ data: {}, error: { status: 500 } }).cloud,
        'abcdef0123456789',
      ),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(
      await verifyWelcomeLink(
        cloudWith({ data: { session: null }, error: null }).cloud,
        'abcdef0123456789',
      ),
    ).toEqual({ ok: false, reason: 'invalid' });
    const broken = {
      auth: { verifyOtp: vi.fn().mockRejectedValue(new Error('x')) },
    } as unknown as SupabaseClient;
    expect(await verifyWelcomeLink(broken, 'abcdef0123456789')).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});
