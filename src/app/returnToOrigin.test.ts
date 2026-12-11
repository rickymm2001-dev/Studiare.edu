// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearReturnPath,
  forgetOriginPath,
  originPath,
  peekReturnPath,
  rememberReturnPath,
} from '@/data/cloud/returnPath';
import { NO_SIGNUP_PENDING, useAccess } from './accessState';
import { useCloud } from './cloudState';
import { startReturnToOrigin, type OriginRouter } from './returnToOrigin';

type Location = OriginRouter['state']['location'];
const at = (pathname: string, search = ''): Location => ({ pathname, search, hash: '' });

function fakeRouter(start: Location) {
  const listeners = new Set<(state: OriginRouter['state']) => void>();
  const router = {
    state: { location: start },
    subscribe: (listener: (state: OriginRouter['state']) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    navigate: vi.fn(),
    go(location: Location) {
      router.state = { location };
      listeners.forEach((listener) => {
        listener(router.state);
      });
    },
  };
  return router;
}

const LINKED = {
  status: 'linked',
  identity: { authId: 'u1' },
} as unknown as ReturnType<typeof useCloud.getState>['state'];

let stop: (() => void) | null = null;
beforeEach(() => {
  localStorage.clear();
  clearReturnPath();
  forgetOriginPath();
  useCloud.setState({ state: { status: 'signed-out' } });
  useAccess.setState({ signup: NO_SIGNUP_PENDING, mfa: { status: 'not-required' } });
});
afterEach(() => {
  stop?.();
  stop = null;
});

describe('startReturnToOrigin', () => {
  it('anota la última pantalla que no es de acceso', () => {
    const router = fakeRouter(at('/'));
    stop = startReturnToOrigin(router);
    router.go(at('/clases/x', '?a=1'));
    router.go(at('/acceso/registro'));
    expect(originPath()).toBe('/clases/x?a=1');
  });

  it('al terminar de entrar con el enlace lleva a la ruta guardada desde Inicio', () => {
    rememberReturnPath('/clases/x');
    const router = fakeRouter(at('/'));
    stop = startReturnToOrigin(router);
    useCloud.setState({ state: LINKED });
    expect(router.navigate).toHaveBeenCalledWith('/clases/x', { replace: true });
    expect(peekReturnPath()).toBeNull();
  });

  it('espera a que se complete el registro antes de llevarlo', () => {
    rememberReturnPath('/clases/x');
    const router = fakeRouter(at('/'));
    stop = startReturnToOrigin(router);
    useAccess.setState({ signup: { status: 'required', userId: 'p1' } });
    useCloud.setState({ state: LINKED });
    expect(router.navigate).not.toHaveBeenCalled();
    useAccess.setState({ signup: NO_SIGNUP_PENDING });
    expect(router.navigate).toHaveBeenCalledWith('/clases/x', { replace: true });
  });

  it('no mueve a quien ya está en otra pantalla, pero sí borra la ruta vieja', () => {
    rememberReturnPath('/clases/x');
    const router = fakeRouter(at('/progreso'));
    stop = startReturnToOrigin(router);
    useCloud.setState({ state: LINKED });
    expect(router.navigate).not.toHaveBeenCalled();
    expect(peekReturnPath()).toBeNull();
  });
});
