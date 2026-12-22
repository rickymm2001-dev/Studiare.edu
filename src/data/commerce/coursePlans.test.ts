import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { startPlanCheckout } from './coursePlans';

const failing = (error: string, status: number) =>
  ({
    functions: {
      invoke: vi.fn(() =>
        Promise.resolve({
          data: null,
          error: { context: new Response(JSON.stringify({ error }), { status }) },
        }),
      ),
    },
  }) as unknown as SupabaseClient;

describe('startPlanCheckout', () => {
  it('distingue el tope de peticiones de una falla general', async () => {
    expect(await startPlanCheckout(failing('rate_limited', 429), 'P', 'month')).toEqual({
      ok: false,
      reason: 'rate_limited',
    });
    expect(await startPlanCheckout(failing('otro', 500), 'P', 'month')).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});
