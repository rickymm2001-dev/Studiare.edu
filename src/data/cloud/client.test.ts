import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetStoredCloudSession } from './client';

function fakeStorage(entries: Record<string, string>) {
  const data = new Map(Object.entries(entries));
  return {
    get length() {
      return data.size;
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => data.delete(key),
    keys: () => [...data.keys()],
  };
}

describe('forgetStoredCloudSession', () => {
  it('quita la sesión que guardó Supabase y deja las preferencias del dispositivo', () => {
    const storage = fakeStorage({
      'sb-abcd1234-auth-token': '{"access_token":"x"}',
      'sb-abcd1234-auth-token-code-verifier': 'y',
      'enarm.preferences.v1': '{"theme":"dark"}',
      otra: '1',
    });
    forgetStoredCloudSession(storage);
    expect(storage.keys()).toEqual(['enarm.preferences.v1', 'otra']);
  });

  it('no falla con un almacenamiento vacío', () => {
    const storage = fakeStorage({});
    forgetStoredCloudSession(storage);
    expect(storage.keys()).toEqual([]);
  });
});

describe('oyente del enlace de recuperación en el cliente', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock('@supabase/supabase-js');
    vi.resetModules();
  });

  /** Crea el cliente con un SDK de mentira que deja el oyente a la vista, sin que exista el puente de la nube */
  async function boot(href: string) {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://abcd.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'a'.repeat(40));
    let listener: ((event: string, session: { access_token: string } | null) => void) | null = null;
    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        auth: {
          onAuthStateChange: (callback: typeof listener) => {
            listener = callback;
            return { data: { subscription: { unsubscribe: () => undefined } } };
          },
        },
      }),
    }));
    const recovery = await import('./recovery');
    const { loadCloud } = await import('./client');
    // La dirección se anota al arrancar, antes de crear el cliente
    recovery.noteRecoveryLinkInUrl(href);
    await loadCloud();
    return {
      recovery,
      emit: (event: string, token: string | null) =>
        listener?.(event, token ? { access_token: token } : null),
    };
  }

  const href = 'https://studiare.com.mx/#access_token=tok-bueno&type=recovery';

  it('verifica el enlace aunque el evento llegue antes de que exista el puente de la nube', async () => {
    const { recovery, emit } = await boot(href);
    expect(recovery.hasRecoveryLink()).toBe(false);
    emit('PASSWORD_RECOVERY', 'tok-bueno');
    expect(recovery.hasRecoveryLink()).toBe(true);
    expect(recovery.getVerifiedRecoveryToken()).toBe('tok-bueno');
  });

  it('acepta INITIAL_SESSION con el mismo token como respaldo', async () => {
    const { recovery, emit } = await boot(href);
    emit('INITIAL_SESSION', 'tok-bueno');
    expect(recovery.hasRecoveryLink()).toBe(true);
  });

  it('un token distinto, o ninguno, no verifica nada', async () => {
    const { recovery, emit } = await boot(href);
    emit('PASSWORD_RECOVERY', 'otro');
    emit('INITIAL_SESSION', 'otro');
    emit('PASSWORD_RECOVERY', null);
    emit('SIGNED_IN', 'tok-bueno');
    expect(recovery.hasRecoveryLink()).toBe(false);
  });

  it('sin token pendiente (otra pestaña, migrado) tampoco verifica', async () => {
    const { recovery, emit } = await boot('https://studiare.com.mx/');
    emit('PASSWORD_RECOVERY', 'tok-bueno');
    expect(recovery.hasRecoveryLink()).toBe(false);
  });
});
