// @vitest-environment jsdom
// Los import() sueltos que fallan (vite:preloadError o sin atender), con un service worker de mentira, el applyLatestVersion
// de verdad y la respuesta del servidor sobre su versión (serverVersion.ts) de mentira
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
// true si el servidor ya publica otra versión, false si es la misma y null si no se sabe
const server = vi.hoisted(() => ({
  newer: vi.fn((): Promise<boolean | null> => Promise.resolve(null)),
}));
vi.mock('./serverVersion', () => ({ serverHasNewerVersion: server.newer }));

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

/** Un import() que falla y nadie atiende, sin pasar por la precarga de Vite */
async function failUnhandled(reason: unknown) {
  const event = Object.assign(new Event('unhandledrejection'), { reason });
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
    server.newer.mockReset();
    server.newer.mockResolvedValue(null);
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
    for (const newer of [false, null]) {
      server.newer.mockResolvedValue(newer);
      await fail();
      expect(environment.reload).not.toHaveBeenCalled();
      expect(canRecoverFromStaleChunk()).toBe(true);
    }
  });

  it('con la versión nueva en el service worker no pregunta al servidor', async () => {
    server.newer.mockResolvedValue(true);
    await fail();
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(server.newer).not.toHaveBeenCalled();
    takeControl();
    expect(environment.reload).toHaveBeenCalledTimes(1);
  });

  it('sin service worker, si el servidor ya publica otra versión, recarga una sola vez', async () => {
    environment.serviceWorker = undefined;
    server.newer.mockResolvedValue(true);
    await fail();
    expect(environment.reload).toHaveBeenCalledTimes(1);
    // En la carga siguiente el candado de sessionStorage sigue puesto, así que no entra en un ciclo
    resetStaleChunkRecoveryForTests();
    expect(canRecoverFromStaleChunk()).toBe(false);
    await fail('OtraPantalla-2.js');
    expect(environment.reload).toHaveBeenCalledTimes(1);
  });

  it('si otra pestaña ya aceptó la versión nueva, el service worker no tiene nada esperando y el servidor decide', async () => {
    environment.serviceWorker = serviceWorker(false);
    server.newer.mockResolvedValue(true);
    await fail();
    expect(postMessage).not.toHaveBeenCalled();
    expect(environment.reload).toHaveBeenCalledTimes(1);
  });

  it('un import() que falla sin pasar por Vite también se atiende, y los dos avisos del mismo archivo recargan una vez', async () => {
    environment.serviceWorker = undefined;
    server.newer.mockResolvedValue(true);
    const error = new TypeError(
      'Failed to fetch dynamically imported module: /assets/Calendario-3.js',
    );
    window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: error }));
    await failUnhandled(error);
    expect(server.newer).toHaveBeenCalledTimes(1);
    expect(environment.reload).toHaveBeenCalledTimes(1);
  });

  it('un rechazo que no es de un archivo de la app no recarga', async () => {
    environment.serviceWorker = undefined;
    server.newer.mockResolvedValue(true);
    await failUnhandled(new TypeError('Failed to fetch'));
    await failUnhandled(new Error('otra cosa'));
    expect(server.newer).not.toHaveBeenCalled();
    expect(environment.reload).not.toHaveBeenCalled();
  });

  it('sin conexión no pregunta al servidor ni gasta el intento', async () => {
    environment.serviceWorker = undefined;
    server.newer.mockResolvedValue(true);
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      await fail();
    } finally {
      onLine.mockRestore();
    }
    expect(server.newer).not.toHaveBeenCalled();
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

  it('sin service worker tampoco recarga mientras el alumno escribe, ni por el archivo de Sentry', async () => {
    environment.serviceWorker = undefined;
    server.newer.mockResolvedValue(true);
    const field = document.createElement('input');
    field.type = 'text';
    document.body.append(field);
    field.focus();
    await fail();
    expect(environment.reload).not.toHaveBeenCalled();
    // No se gastó el intento, así que la siguiente falla, ya sin escribir, sí pasa a la versión nueva
    expect(canRecoverFromStaleChunk()).toBe(true);
    field.blur();
    await failUnhandled(
      new TypeError('Failed to fetch dynamically imported module: /assets/sentry-1.js'),
    );
    expect(environment.reload).not.toHaveBeenCalled();
    await fail();
    expect(environment.reload).toHaveBeenCalledTimes(1);
  });
});
