import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { chosenDeckStates } from '@/engines/deckState';
import { makeUser, newId, testApi } from '../testing/fixtures';
import { changeDeckState } from './deckState';

const disposers: (() => Promise<void>)[] = [];
// Aquí no hay navegador, así que la copia de las banderas vive en un almacén de memoria
beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  writeStoredFlags({ reviewEventsV2: true });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(disposers.splice(0).map((dispose) => dispose()));
});

it('con reviewEventsV2 apagada no guarda nada y falla', async () => {
  writeStoredFlags({ reviewEventsV2: false });
  const api = testApi('real');
  disposers.push(api.dispose);
  const user = makeUser();
  await expect(changeDeckState(api, user, [newId()], 'paused')).rejects.toThrow('reviewEventsV2');
  expect(await api.repos.events.query({ userId: user.id })).toEqual([]);
});

describe.runIf(isPregradoBuild())('changeDeckState', () => {
  it('solo agrega eventos, y regresar a como estaba es otro más', async () => {
    const api = testApi('real');
    disposers.push(api.dispose);
    const user = makeUser();
    const [a, b] = [newId(), newId()];
    await changeDeckState(api, user, [a, b, a], 'paused');
    await changeDeckState(api, user, [a], 'active');
    const events = await api.repos.events.query({ userId: user.id });
    expect(events.map((event) => event.payload)).toEqual([
      { deckIds: [a, b], state: 'paused' },
      { deckIds: [a], state: 'active' },
    ]);
    expect([...chosenDeckStates(events)]).toEqual([
      [a, 'active'],
      [b, 'paused'],
    ]);
  });

  it('parte en lotes los cursos con muchísimos mazos', async () => {
    const api = testApi('real');
    disposers.push(api.dispose);
    const user = makeUser();
    await changeDeckState(
      api,
      user,
      Array.from({ length: 501 }, () => newId()),
      'low',
    );
    const sizes = (await api.repos.events.query({ userId: user.id })).map((event) =>
      event.type === 'deck_state_changed' ? event.payload.deckIds.length : 0,
    );
    expect(sizes).toEqual([500, 1]);
  });
});
