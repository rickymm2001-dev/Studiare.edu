// @vitest-environment jsdom
// Cerrar sesión sin dejar datos en un navegador compartido y sin perder lo que no subió (SEGURIDAD.md, B3)
import 'fake-indexeddb/auto';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDataApi, type DataApi } from '@/data/context';
import { DataProvider } from '@/data/DataProvider';
import { emptySyncState } from '@/data/schemas/sync';
import { makeFakeCloud } from '@/data/testing/fakeCloud';
import { makeUser, newId } from '@/data/testing/fixtures';
import { addDoubt, readDoubts } from '@/features/lesson/doubts';
import { signOutText } from '@/i18n/lanes/signOut';
import { SignOutLauncher } from './layout/SignOutLauncher';
import { DEFAULT_PREFERENCES, usePreferences } from './preferences';
import { useSignOut, useSignOutPhase } from './signOut';
import { useSyncStatus } from './syncState';

vi.setConfig({ testTimeout: 30_000 });

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

const captured: { api?: DataApi } = {};
const WAIT = { timeout: 10_000 };

function Page() {
  const value = useDataApi();
  const signOut = useSignOut();
  useEffect(() => {
    captured.api = value;
  });
  return (
    <button type="button" onClick={signOut}>
      Salir
    </button>
  );
}

function api(): DataApi {
  if (!captured.api) throw new Error('Falta montar la página');
  return captured.api;
}

/** Un alumno con la sesión abierta y un mazo propio */
async function start(options: { cloud: boolean; sync?: 'ok' | 'offline' }) {
  render(
    <MemoryRouter>
      <DataProvider kind="real">
        <Page />
        <SignOutLauncher signedOut={false} />
      </DataProvider>
    </MemoryRouter>,
  );
  await waitFor(() => {
    expect(captured.api).toBeDefined();
  });
  const user = makeUser();
  await api().repos.users.put(user);
  await api().repos.syncState.put(emptySyncState(user.id, 'cuenta'));
  const stamp = new Date(Date.now() - 1000).toISOString();
  await api().repos.decks.put({
    id: newId(),
    name: 'Mi mazo',
    description: '',
    ownerId: user.id,
    origin: 'manual',
    visibility: 'private',
    isDemo: false,
    parentId: null,
    createdAt: stamp,
    updatedAt: stamp,
  });
  holder.cloud = options.cloud ? makeFakeCloud().cloud : null;
  usePreferences.setState({ ...DEFAULT_PREFERENCES, sessionUserId: user.id });
  const syncNow = vi.fn(() => {
    useSyncStatus.setState({
      state: {
        running: false,
        lastSyncAt: null,
        outcome:
          options.sync === 'ok'
            ? { status: 'ok', at: new Date().toISOString(), pulled: 0, pushed: 1, rejected: 0 }
            : { status: 'failed', failure: 'network' },
      },
    });
    return Promise.resolve();
  });
  useSyncStatus.setState({ syncNow });
  return { user, syncNow };
}

const session = () => usePreferences.getState().sessionUserId;
const decks = async () => (await api().repos.decks.listAll()).length;
const press = (name: string) => userEvent.setup().click(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.clear();
  useSignOutPhase.setState({ phase: 'idle', left: false });
});

afterEach(async () => {
  await captured.api?.deleteAllData?.();
  cleanup();
  captured.api = undefined;
  holder.cloud = null;
  useSyncStatus.getState().reset();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

describe('Cerrar sesión', () => {
  it('sin nube cierra enseguida y no borra nada, porque el perfil solo vive aquí', async () => {
    await start({ cloud: false });
    await press('Salir');
    expect(session()).toBeNull();
    expect(await decks()).toBe(1);
  });

  it('con todo sincronizado borra los datos de estudio y cierra sin preguntar', async () => {
    const { syncNow } = await start({ cloud: true, sync: 'ok' });
    await press('Salir');
    await waitFor(() => {
      expect(session()).toBeNull();
    }, WAIT);
    expect(syncNow).toHaveBeenCalled();
    expect(await decks()).toBe(0);
    expect(await api().repos.users.list()).toEqual([]);
  });

  it('lo que se guarda mientras se pausa la sincronización no se borra, se avisa', async () => {
    const { user, syncNow } = await start({ cloud: true, sync: 'ok' });
    const [deck] = await api().repos.decks.listAll();
    if (!deck) throw new Error('Falta el mazo');
    // Una sincronización sigue corriendo al pausar, y en ese hueco otra pestaña guarda un mazo
    const stop = useSyncStatus.subscribe(({ paused, state }, before) => {
      if (!paused || before.paused) return;
      useSyncStatus.setState({ state: { ...state, running: true } });
      const now = new Date().toISOString();
      void api()
        .repos.decks.put({ ...deck, id: newId(), createdAt: now, updatedAt: now })
        .then(() => {
          useSyncStatus.setState({ state });
        });
    });
    await press('Salir');
    expect(await screen.findByText(signOutText.pending.title, {}, WAIT)).toBeVisible();
    stop();
    expect(session()).toBe(user.id);
    expect(await decks()).toBe(2);
    // La sincronización vuelve a correr
    expect(useSyncStatus.getState().paused).toBe(false);
    expect(syncNow).toHaveBeenCalledTimes(2);
  });

  it('sin red avisa, no borra y sigue con la sesión abierta hasta que el alumno elige', async () => {
    const { user } = await start({ cloud: true, sync: 'offline' });
    await press('Salir');
    expect(await screen.findByText(signOutText.pending.title, {}, WAIT)).toBeVisible();
    expect(session()).toBe(user.id);
    expect(await decks()).toBe(1);

    await press(signOutText.pending.cancel);
    await waitFor(() => {
      expect(screen.queryByText(signOutText.pending.title)).toBeNull();
    });
    expect(session()).toBe(user.id);
  });

  it('Salir y dejarlo aquí cierra la sesión y conserva los datos', async () => {
    await start({ cloud: true, sync: 'offline' });
    await press('Salir');
    await screen.findByText(signOutText.pending.title, {}, WAIT);
    await press(signOutText.pending.keep);
    expect(session()).toBeNull();
    expect(await decks()).toBe(1);
  });

  it('Salir y borrarlo quita los datos aunque no se hayan subido', async () => {
    await start({ cloud: true, sync: 'offline' });
    await press('Salir');
    await screen.findByText(signOutText.pending.title, {}, WAIT);
    await press(signOutText.pending.erase);
    await waitFor(() => {
      expect(session()).toBeNull();
    }, WAIT);
    expect(await decks()).toBe(0);
  });

  it('una duda sin mandar también avisa, y se va al borrar', async () => {
    const { user } = await start({ cloud: true, sync: 'ok' });
    addDoubt(user.id, { subjectSlug: 'x', lessonId: 'l', lessonTitle: 'Clase' }, 'Por qué', null);
    await press('Salir');
    await screen.findByText(signOutText.pending.title, {}, WAIT);
    await press(signOutText.pending.erase);
    await waitFor(() => {
      expect(session()).toBeNull();
    }, WAIT);
    expect(readDoubts(user.id)).toEqual([]);
  });
});
