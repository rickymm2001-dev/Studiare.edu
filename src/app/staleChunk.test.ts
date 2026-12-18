import { beforeEach, describe, expect, it } from 'vitest';
import {
  beginStaleChunkRecovery,
  canRecoverFromStaleChunk,
  isOffline,
  isStaleChunkError,
  resetStaleChunkRecoveryForTests,
  STALE_CHUNK_RETRY_MS,
} from './staleChunk';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe('isOffline', () => {
  it('solo es true cuando el navegador afirma que no hay conexión', () => {
    expect(isOffline({ onLine: false })).toBe(true);
    expect(isOffline({ onLine: true })).toBe(false);
    // Sin navegador no se sabe, y entonces se sigue como siempre
    expect(isOffline(null)).toBe(false);
  });
});

describe('isStaleChunkError', () => {
  it('reconoce el error de cada navegador al no poder bajar una pantalla', () => {
    expect(
      isStaleChunkError(
        new TypeError(
          'Failed to fetch dynamically imported module: https://studiare.com.mx/assets/InviteScreen-abc.js',
        ),
      ),
    ).toBe(true);
    expect(isStaleChunkError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isStaleChunkError(new TypeError('error loading dynamically imported module'))).toBe(
      true,
    );
    expect(isStaleChunkError(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true);
    expect(isStaleChunkError({ message: 'Failed to fetch dynamically imported module' })).toBe(
      true,
    );
  });

  it('no confunde otros errores', () => {
    expect(isStaleChunkError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isStaleChunkError(new TypeError('Failed to fetch'))).toBe(false);
    expect(isStaleChunkError(null)).toBe(false);
    expect(isStaleChunkError(undefined)).toBe(false);
  });
});

describe('pasar sola a la versión nueva', () => {
  beforeEach(() => {
    resetStaleChunkRecoveryForTests();
  });

  it('se puede una vez y no otra vez dentro de la ventana, ya en otra carga de la página', () => {
    const storage = memoryStorage();
    expect(canRecoverFromStaleChunk(1_000_000, storage)).toBe(true);
    expect(beginStaleChunkRecovery(1_000_000, storage)).toBe(true);
    resetStaleChunkRecoveryForTests();
    expect(canRecoverFromStaleChunk(1_000_000 + STALE_CHUNK_RETRY_MS - 1, storage)).toBe(false);
    expect(canRecoverFromStaleChunk(1_000_000 + STALE_CHUNK_RETRY_MS, storage)).toBe(true);
  });

  it('en la misma carga sigue diciendo que sí, pero no la empieza dos veces', () => {
    const storage = memoryStorage();
    expect(beginStaleChunkRecovery(1_000_000, storage)).toBe(true);
    expect(canRecoverFromStaleChunk(1_000_001, storage)).toBe(true);
    expect(beginStaleChunkRecovery(1_000_001, storage)).toBe(false);
  });

  it('sin almacenamiento, o si falla al leer, no lo intenta', () => {
    expect(canRecoverFromStaleChunk(1, null)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => undefined,
    };
    expect(canRecoverFromStaleChunk(1, broken)).toBe(false);
  });
});
