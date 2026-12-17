import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { fetchOutlinesOpen } from './outlinesOpen';

interface Reply {
  data: unknown;
  error: { code: string; message: string } | null;
}

function cloudWith(reply: Reply | 'throw') {
  const calls: string[] = [];
  const cloud = {
    rpc: (name: string) => {
      calls.push(name);
      return reply === 'throw'
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve(reply);
    },
  } as unknown as SupabaseClient;
  return { cloud, calls };
}

describe('fetchOutlinesOpen', () => {
  it('pregunta con my_outlines_open y devuelve el sí o el no del servidor', async () => {
    const yes = cloudWith({ data: true, error: null });
    expect(await fetchOutlinesOpen(yes.cloud)).toBe(true);
    expect(yes.calls).toEqual(['my_outlines_open']);
    expect(await fetchOutlinesOpen(cloudWith({ data: false, error: null }).cloud)).toBe(false);
  });

  it('si la función todavía no existe en el servidor no se sabe', async () => {
    const missing = cloudWith({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.my_outlines_open' },
    });
    expect(await fetchOutlinesOpen(missing.cloud)).toBeUndefined();
  });

  it('sin red, con otro error o con una respuesta que no es sí o no tampoco se sabe, y no lanza', async () => {
    expect(await fetchOutlinesOpen(cloudWith('throw').cloud)).toBeUndefined();
    expect(
      await fetchOutlinesOpen(
        cloudWith({ data: null, error: { code: '42501', message: 'Sin permiso' } }).cloud,
      ),
    ).toBeUndefined();
    expect(await fetchOutlinesOpen(cloudWith({ data: null, error: null }).cloud)).toBeUndefined();
    expect(await fetchOutlinesOpen(cloudWith({ data: 'true', error: null }).cloud)).toBeUndefined();
  });
});
