// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyWaitingVersionOnOpen,
  requestUpdate,
  useUpdateNotice,
  watchForUpdates,
} from './updateNotice';

const updates = vi.hoisted(() => ({
  applyOnOpen: vi.fn(() => Promise.resolve(true)),
  requestUpdate: vi.fn(() => Promise.resolve(false)),
  watchForUpdates: vi.fn(),
}));
vi.mock('./autoUpdate', () => updates);

beforeEach(() => {
  vi.clearAllMocks();
});

const withRegistration = (registration: object | undefined) => ({
  getRegistration: () => Promise.resolve(registration as ServiceWorkerRegistration | undefined),
});
const wait = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('al abrir la página', () => {
  it('con una versión nueva esperando la aplica', async () => {
    applyWaitingVersionOnOpen(withRegistration({ active: {}, waiting: {} }));
    await vi.waitFor(() => {
      expect(updates.applyOnOpen).toHaveBeenCalledTimes(1);
    });
  });

  it.each([
    ['sin registro', undefined],
    ['sin nada esperando', { active: {}, waiting: null }],
    ['en la primera visita, mientras se instala', { active: null, waiting: {} }],
  ])('%s no hace nada', async (_when, registration) => {
    applyWaitingVersionOnOpen(withRegistration(registration));
    await wait();
    expect(updates.applyOnOpen).not.toHaveBeenCalled();
  });

  it('sin service worker, o si el navegador lo niega, no falla', async () => {
    applyWaitingVersionOnOpen(null);
    applyWaitingVersionOnOpen({ getRegistration: () => Promise.reject(new Error('negado')) });
    await wait();
    expect(updates.applyOnOpen).not.toHaveBeenCalled();
  });
});

describe('por medio del módulo que se baja aparte', () => {
  it('pide aplicar lo nuevo', async () => {
    requestUpdate('config');
    await vi.waitFor(() => {
      expect(updates.requestUpdate).toHaveBeenCalledWith('config');
    });
  });

  it('vigila las versiones', async () => {
    watchForUpdates();
    await vi.waitFor(() => {
      expect(updates.watchForUpdates).toHaveBeenCalledTimes(1);
    });
  });

  it('si no se puede intentar, sale el aviso con su botón', async () => {
    updates.requestUpdate.mockRejectedValueOnce(new Error('no bajó'));
    requestUpdate('version');
    await vi.waitFor(() => {
      expect(useUpdateNotice.getState()).toMatchObject({ version: true, config: false });
    });
  });
});
