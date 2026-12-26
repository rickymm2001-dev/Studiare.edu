import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signOutCloud } from './account';

/** Un localStorage mínimo, con la sesión que guarda Supabase y algo más que no es suyo */
function memoryStorage(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    keys: () => [...map.keys()],
  };
}

function cloudWith(reply: { error: unknown }) {
  const signOut = vi.fn().mockResolvedValue(reply);
  return { cloud: { auth: { signOut } } as unknown as SupabaseClient, signOut };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('signOutCloud', () => {
  it('cierra solo este navegador y deja la sesión guardada en manos del SDK', async () => {
    const storage = memoryStorage({ 'sb-abc-auth-token': '{}', 'studiare:prefs': '{}' });
    vi.stubGlobal('localStorage', storage);
    const { cloud, signOut } = cloudWith({ error: null });
    expect(await signOutCloud(cloud)).toBe(true);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(storage.keys()).toEqual(['sb-abc-auth-token', 'studiare:prefs']);
  });

  it('si el SDK no pudo cerrarla (token vencido sin red), la quita a mano y avisa con false', async () => {
    const storage = memoryStorage({
      'sb-abc-auth-token': '{}',
      'sb-abc-auth-token-code-verifier': 'x',
      'studiare:prefs': '{}',
    });
    vi.stubGlobal('localStorage', storage);
    const { cloud } = cloudWith({
      error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch' },
    });
    expect(await signOutCloud(cloud)).toBe(false);
    expect(storage.keys()).toEqual(['studiare:prefs']);
  });

  it('sin cliente no hay nada que cerrar', async () => {
    expect(await signOutCloud(null)).toBe(true);
  });
});
