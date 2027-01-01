import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { chosenDeckStates } from '@/engines/deckState';
import { makeUser, newId, testApi } from '../testing/fixtures';
import { changeDeckState } from './deckState';

const disposers: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(disposers.splice(0).map((dispose) => dispose()));
});

describe('changeDeckState', () => {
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
