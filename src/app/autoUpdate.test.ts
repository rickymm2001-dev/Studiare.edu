// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ABANDONED_AFTER_MS,
  AUTO_RELOADS_KEY,
  CHECK_EVERY_MS,
  CONTROL_WAIT_MS,
  createAutoUpdate,
  HIDDEN_RETRY_MS,
  HIDDEN_WAIT_MS,
  OTHER_TABS_WAIT_MS,
  REOPEN_AFTER_MS,
  type AutoUpdateEnvironment,
} from './autoUpdate';
import { resetPageUseForTests, watchPageUse } from './pageUse';
import { useUpdateNotice } from './updateNotice';

type Listener = (event: unknown) => void;

/** Las pestañas que se hablan en una prueba. Como el de verdad, nadie oye lo que él mismo dijo */
function createBus() {
  const ends = new Set<Set<Listener>>();
  return () => {
    const own = new Set<Listener>();
    ends.add(own);
    return {
      postMessage: (data: unknown) => {
        for (const end of ends) {
          if (end !== own) for (const listener of [...end]) listener({ data });
        }
      },
      addEventListener: (_type: string, listener: Listener) => own.add(listener),
      removeEventListener: (_type: string, listener: Listener) => own.delete(listener),
    } as unknown as NonNullable<AutoUpdateEnvironment['channel']>;
  };
}

interface Options {
  waiting?: boolean;
  controlled?: boolean;
  /** La versión nueva no contesta cuando se le pide el control */
  stuck?: boolean;
  buildId?: string;
  storage?: AutoUpdateEnvironment['storage'];
  channel?: AutoUpdateEnvironment['channel'];
}

function createTab(options: Options = {}) {
  const controllerListeners = new Set<Listener>();
  const reload = vi.fn();
  const update = vi.fn(() => Promise.resolve());
  const takeControl = () => {
    registration.waiting = null;
    for (const listener of [...controllerListeners]) listener({});
  };
  const postMessage = vi.fn(() => {
    if (!options.stuck) takeControl();
  });
  const registration: { active: object; waiting: object | null; update: typeof update } = {
    active: {},
    waiting: options.waiting ? { postMessage } : null,
    update,
  };
  const tab = createAutoUpdate({
    serviceWorker: {
      controller: options.controlled === false ? null : ({} as ServiceWorker),
      getRegistration: () => Promise.resolve(registration as unknown as ServiceWorkerRegistration),
      addEventListener: ((_type: string, listener: Listener) => {
        controllerListeners.add(listener);
      }) as ServiceWorkerContainer['addEventListener'],
    },
    reload,
    buildId: options.buildId ?? 'aaaaaaa',
    storage: options.storage === undefined ? sessionStorage : options.storage,
    channel: options.channel ?? null,
  });
  const publish = () => {
    registration.waiting = { postMessage };
  };
  return { tab, reload, update, postMessage, takeControl, publish };
}

let hidden = false;
function setHidden(next: boolean): void {
  hidden = next;
  document.dispatchEvent(new Event('visibilitychange'));
}
const touch = () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
const settle = () => vi.advanceTimersByTimeAsync(OTHER_TABS_WAIT_MS + CONTROL_WAIT_MS);
const openDialog = () => {
  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  document.body.append(dialog);
  return dialog;
};

// Lo que cada pestaña oye del documento. Se suelta al terminar, para que la de una prueba no actúe en la siguiente
const heard: [string, EventListenerOrEventListenerObject][] = [];

beforeEach(() => {
  const listen = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject) => {
      heard.push([type, listener]);
      listen(type, listener);
    },
  );
  vi.useFakeTimers();
  hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  sessionStorage.clear();
  watchPageUse('');
});
afterEach(() => {
  for (const [type, listener] of heard.splice(0)) document.removeEventListener(type, listener);
  vi.restoreAllMocks();
  vi.useRealTimers();
  resetPageUseForTests();
  useUpdateNotice.setState({ version: false, config: false, replaced: false });
  document.body.replaceChildren();
  window.history.replaceState(null, '', '/');
});

describe('al abrir o recargar con una versión nueva esperando', () => {
  it('la activa, recarga una sola vez y no saca el aviso', async () => {
    const { tab, reload, postMessage } = createTab({ waiting: true });
    const opening = tab.applyOnOpen();
    // El registro del service worker avisa lo mismo mientras tanto
    const notice = tab.request('version');
    await settle();
    expect(await opening).toBe(true);
    expect(await notice).toBe(true);
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(useUpdateNotice.getState().version).toBe(false);
  });

  it('también al recargar una clase o con un diálogo que salió solo, porque todavía no hay nada empezado', async () => {
    window.history.replaceState(null, '', '/clase/clase-1');
    openDialog();
    const { tab, reload } = createTab({ waiting: true });
    void tab.applyOnOpen();
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('no al volver del pago', async () => {
    window.history.replaceState(null, '', '/compra/resultado');
    const { tab, reload, postMessage } = createTab({ waiting: true });
    void tab.applyOnOpen();
    await settle();
    expect(postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('no si la persona llega con el código de su correo', async () => {
    watchPageUse('#access_token=abc&type=recovery');
    const { tab, reload, postMessage } = createTab({ waiting: true });
    void tab.applyOnOpen();
    await settle();
    expect(postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('si la persona empieza a escribir mientras la nueva toma el control, ya no recarga y sale el aviso', async () => {
    const { tab, reload, takeControl } = createTab({ waiting: true, stuck: true });
    void tab.applyOnOpen();
    await vi.advanceTimersByTimeAsync(OTHER_TABS_WAIT_MS);
    touch();
    takeControl();
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expect(useUpdateNotice.getState()).toMatchObject({ version: true, replaced: true });
  });

  it('sin red no cambia nada', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { tab, reload, postMessage } = createTab({ waiting: true });
    void tab.applyOnOpen();
    await settle();
    expect(postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('cuando la versión nueva llega con la página abierta', () => {
  it('entra sola si la persona todavía no ha tocado nada', async () => {
    const { tab, reload } = createTab({ waiting: true });
    void tab.request('version');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('con la página ya en uso sale el aviso, y entra sola cuando la pestaña queda oculta', async () => {
    touch();
    const { tab, reload, postMessage } = createTab({ waiting: true });
    void tab.request('version');
    await settle();
    expect(useUpdateNotice.getState().version).toBe(true);
    expect(postMessage).not.toHaveBeenCalled();

    setHidden(true);
    await vi.advanceTimersByTimeAsync(HIDDEN_WAIT_MS - 1);
    expect(postMessage).not.toHaveBeenCalled();
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ir y regresar rápido de otra ventana no recarga', async () => {
    touch();
    const { tab, reload } = createTab({ waiting: true });
    void tab.request('version');
    setHidden(true);
    await vi.advanceTimersByTimeAsync(HIDDEN_WAIT_MS / 2);
    setHidden(false);
    await vi.advanceTimersByTimeAsync(HIDDEN_WAIT_MS * 3);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ['una clase', '/clase/clase-1'],
    ['una sesión de repaso', '/repasar/sesion'],
    ['un cuestionario', '/cuestionario/quiz-1'],
    ['un examen', '/simulador/bloque-1'],
    ['un pago', '/carrito'],
    ['un diálogo abierto', null],
  ])('con %s no entra, ni sin tocar nada ni con la pestaña oculta', async (_what, path) => {
    if (path) window.history.replaceState(null, '', path);
    else openDialog();
    const { tab, reload, postMessage } = createTab({ waiting: true });
    void tab.request('version');
    await settle();
    setHidden(true);
    await vi.advanceTimersByTimeAsync(HIDDEN_WAIT_MS + HIDDEN_RETRY_MS * 5);
    expect(postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(useUpdateNotice.getState().version).toBe(true);
  });

  it('oculta y con algo a medias lo sigue intentando, y entra cuando termina', async () => {
    const dialog = openDialog();
    const { tab, reload } = createTab({ waiting: true });
    void tab.request('version');
    setHidden(true);
    await vi.advanceTimersByTimeAsync(HIDDEN_WAIT_MS + HIDDEN_RETRY_MS);
    expect(reload).not.toHaveBeenCalled();
    dialog.remove();
    await vi.advanceTimersByTimeAsync(HIDDEN_RETRY_MS);
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('volver después de un buen rato cuenta como abrir', async () => {
    touch();
    const dialog = openDialog();
    const { tab, reload } = createTab({ waiting: true });
    void tab.request('version');
    setHidden(true);
    await vi.advanceTimersByTimeAsync(REOPEN_AFTER_MS);
    dialog.remove();
    setHidden(false);
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('si la nueva no toma el control sale el aviso y no se recarga', async () => {
    const { tab, reload } = createTab({ waiting: true, stuck: true });
    void tab.request('version');
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expect(useUpdateNotice.getState().version).toBe(true);
  });
});

describe('con otras pestañas abiertas', () => {
  it('no activa la versión nueva mientras otra tenga algo a medias', async () => {
    const connect = createBus();
    createTab({ channel: connect() });
    const fresh = createTab({ waiting: true, channel: connect() });
    void fresh.tab.applyOnOpen();
    // Las dos comparten el documento de la prueba. Al abrir, la que llega no mira su pantalla y la otra sí
    openDialog();
    await settle();
    expect(fresh.postMessage).not.toHaveBeenCalled();
    expect(fresh.reload).not.toHaveBeenCalled();
  });

  it('la activa si las demás no tienen nada a medias', async () => {
    const connect = createBus();
    createTab({ channel: connect() });
    const fresh = createTab({ waiting: true, channel: connect() });
    void fresh.tab.applyOnOpen();
    await settle();
    expect(fresh.reload).toHaveBeenCalledTimes(1);
  });

  it('una clase olvidada en una pestaña oculta desde hace horas no detiene a las demás', async () => {
    const connect = createBus();
    setHidden(true);
    createTab({ channel: connect() });
    setHidden(true);
    await vi.advanceTimersByTimeAsync(ABANDONED_AFTER_MS);
    hidden = false;
    const fresh = createTab({ waiting: true, channel: connect() });
    void fresh.tab.applyOnOpen();
    openDialog();
    await settle();
    expect(fresh.reload).toHaveBeenCalledTimes(1);
  });

  it('cuando otra la activa, la que tiene algo a medias no se recarga y ofrece recargar', async () => {
    touch();
    openDialog();
    const { reload, takeControl } = createTab();
    takeControl();
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expect(useUpdateNotice.getState()).toMatchObject({ version: true, replaced: true });
  });

  it('cuando otra la activa, la que está libre y oculta se recarga sola', async () => {
    touch();
    const { reload, takeControl } = createTab();
    setHidden(true);
    takeControl();
    await vi.advanceTimersByTimeAsync(HIDDEN_WAIT_MS);
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('en la primera visita, que el service worker tome la página no es una versión nueva', async () => {
    const { reload, takeControl } = createTab({ controlled: false });
    takeControl();
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expect(useUpdateNotice.getState().version).toBe(false);
    // La segunda vez sí lo es
    takeControl();
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('configuración nueva del servidor', () => {
  it('se aplica sola si la persona no ha tocado nada', async () => {
    const { tab, reload } = createTab();
    void tab.request('config');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(useUpdateNotice.getState().config).toBe(false);
  });

  it('con algo a medias sale su aviso, y se aplica al quedar oculta y libre', async () => {
    touch();
    const dialog = openDialog();
    const { tab, reload } = createTab();
    void tab.request('config');
    await settle();
    expect(useUpdateNotice.getState()).toMatchObject({ config: true, version: false });
    dialog.remove();
    setHidden(true);
    await vi.advanceTimersByTimeAsync(HIDDEN_WAIT_MS);
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('sin service worker también se aplica', async () => {
    const reload = vi.fn();
    const tab = createAutoUpdate({
      serviceWorker: undefined,
      reload,
      buildId: 'aaaaaaa',
      storage: sessionStorage,
      channel: null,
    });
    void tab.request('config');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('nunca hay un ciclo de recargas', () => {
  it('si tras recargar sigue la misma versión con otra esperando, ya no recarga sola', async () => {
    const reloads: number[] = [];
    // Cada vuelta es la página que se vuelve a abrir en la misma pestaña
    for (let load = 0; load < 5; load += 1) {
      const { tab, reload } = createTab({ waiting: true });
      void tab.applyOnOpen();
      await settle();
      void tab.request('version');
      await settle();
      reloads.push(reload.mock.calls.length);
    }
    expect(reloads).toEqual([1, 0, 0, 0, 0]);
    expect(useUpdateNotice.getState().version).toBe(true);
  });

  it('si la configuración sale como nueva en cada carga, recarga una sola vez', async () => {
    const reloads: number[] = [];
    for (let load = 0; load < 4; load += 1) {
      const { tab, reload } = createTab();
      void tab.request('config');
      await settle();
      reloads.push(reload.mock.calls.length);
    }
    expect(reloads).toEqual([1, 0, 0, 0]);
  });

  it('cada publicación nueva sí entra sola, y volver a una versión de la que ya salió no', async () => {
    const reloads: number[] = [];
    for (const buildId of ['aaaaaaa', 'bbbbbbb', 'ccccccc', 'aaaaaaa']) {
      const { tab, reload } = createTab({ waiting: true, buildId });
      void tab.applyOnOpen();
      await settle();
      reloads.push(reload.mock.calls.length);
    }
    expect(reloads).toEqual([1, 1, 1, 0]);
    expect(sessionStorage.getItem(AUTO_RELOADS_KEY)).toBe(
      'version:aaaaaaa version:bbbbbbb version:ccccccc',
    );
  });

  it('sin dónde anotarlo no recarga sola', async () => {
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error('Sin espacio');
      },
    };
    const forgetful = { getItem: () => null, setItem: () => undefined };
    for (const storage of [null, full, forgetful]) {
      const { tab, reload } = createTab({ storage });
      void tab.request('config');
      await settle();
      expect(reload).not.toHaveBeenCalled();
      expect(useUpdateNotice.getState().config).toBe(true);
    }
  });
});

describe('búsqueda de versiones nuevas', () => {
  it('busca cada cierto tiempo con la página a la vista, y no si está oculta o sin red', async () => {
    const { tab, update } = createTab();
    tab.watch();
    tab.watch();
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS);
    expect(update).toHaveBeenCalledTimes(1);

    setHidden(true);
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS * 3);
    expect(update).toHaveBeenCalledTimes(1);

    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(update).toHaveBeenCalledTimes(1);
    online.mockReturnValue(true);
  });

  it('busca al volver a primer plano, pero no cada vez que se cambia de ventana', async () => {
    const { tab, update } = createTab();
    tab.watch();
    for (let turn = 0; turn < 4; turn += 1) {
      setHidden(true);
      await vi.advanceTimersByTimeAsync(1000);
      setHidden(false);
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(update).not.toHaveBeenCalled();
    setHidden(true);
    await vi.advanceTimersByTimeAsync(REOPEN_AFTER_MS);
    setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('la que encuentra al volver entra sola si la persona no ha tocado nada desde que volvió', async () => {
    touch();
    const { tab, reload, publish } = createTab();
    tab.watch();
    setHidden(true);
    await vi.advanceTimersByTimeAsync(REOPEN_AFTER_MS);
    setHidden(false);
    publish();
    void tab.request('version');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
