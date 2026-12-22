// @vitest-environment jsdom
// Los import() sueltos que fallan (vite:preloadError), con un service worker de mentira y el applyLatestVersion de verdad
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type * as ApplyLatestVersion from './applyLatestVersion';

const environment = vi.hoisted((): { serviceWorker: unknown; reload: Mock<() => void> } => ({
  serviceWorker: undefined,
  reload: vi.fn(),
}));
vi.mock('./applyLatestVersion', async (original) => {
  const actual = await original<typeof ApplyLatestVersion>();
  return { ...actual, browserEnvironment: () => environment };
});

import { installModuleRecovery } from './moduleRecovery';
import {
  beginStaleChunkRecovery,
  canRecoverFromStaleChunk,
  resetStaleChunkRecoveryForTests,
} from './staleChunk';

const postMessage = vi.fn();
let takeControl: () => void = () => undefined;

/** Un service worker activo con, o sin, una versión nueva ya instalada y esperando */
function serviceWorker(withNewVersion: boolean) {
  return {
    getRegistration: () =>
      Promise.resolve({
        active: {},
        installing: null,
        waiting: withNewVersion ? { postMessage } : null,
        update: () => Promise.resolve(),
      }),
    addEventListener: (_type: string, listener: () => void) => {
      takeControl = listener;
    },
  };
}

async function fail(file = 'TourHost-1.js') {
  const event = Object.assign(new Event('vite:preloadError'), {
    payload: new TypeError(`Failed to fetch dynamically imported module: /assets/${file}`),
  });
  window.dispatchEvent(event);
  await vi.advanceTimersByTimeAsync(2000);
}

describe('installModuleRecovery', () => {
  beforeAll(() => {
    installModuleRecovery();
  });
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    resetStaleChunkRecoveryForTests();
    postMessage.mockClear();
    environment.reload.mockClear();
    environment.serviceWorker = serviceWorker(true);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('con una versión nueva esperando la activa y recarga una sola vez', async () => {
    await fail();
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(environment.reload).not.toHaveBeenCalled();
    takeControl();
    expect(environment.reload).toHaveBeenCalledTimes(1);
    // En la carga siguiente el candado sigue puesto
    resetStaleChunkRecoveryForTests();
    postMessage.mockClear();
    await fail();
    expect(postMessage).not.toHaveBeenCalled();
    expect(environment.reload).toHaveBeenCalledTimes(1);
  });

  it('sin versión nueva no recarga ni gasta el intento de la pantalla de error', async () => {
    environment.serviceWorker = serviceWorker(false);
    await fail();
    expect(environment.reload).not.toHaveBeenCalled();
    expect(canRecoverFromStaleChunk()).toBe(true);
  });

  it('si la pantalla de error ya tomó el caso, no hace nada', async () => {
    beginStaleChunkRecovery();
    await fail();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('no recarga mientras el alumno escribe, ni por el archivo de Sentry que cortan los bloqueadores', async () => {
    const field = document.createElement('textarea');
    document.body.append(field);
    field.focus();
    await fail();
    expect(postMessage).not.toHaveBeenCalled();
    field.blur();
    await fail('sentry-1.js');
    expect(postMessage).not.toHaveBeenCalled();
  });
});
