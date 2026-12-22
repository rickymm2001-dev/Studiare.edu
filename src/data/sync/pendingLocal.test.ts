import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Deck } from '../schemas/decks';
import { emptySyncState } from '../schemas/sync';
import { fixedClock, makeEvent, makeUser, newId, testApi } from '../testing/fixtures';
import { hasPendingLocal } from './pendingLocal';

const EARLY = '2026-12-01T10:00:00.000Z';
const MARK = '2026-12-01T11:00:00.000Z';
const LATE = '2026-12-01T12:00:00.000Z';

let api: ReturnType<typeof testApi>;
beforeEach(() => {
  api = testApi('real');
});
afterEach(() => api.dispose());

async function person(marks: { records: string | null; events: string | null } | null) {
  const user = makeUser();
  await api.repos.users.put(user);
  if (marks) {
    await api.repos.syncState.put({
      ...emptySyncState(user.id, 'cuenta'),
      recordsWatermark: marks.records,
      eventsWatermark: marks.events,
    });
  }
  return user;
}

const eventAt = (userId: string, at: string) =>
  api.repos.events.append(
    makeEvent(
      'visibility_changed',
      { hidden: true, awayMs: null },
      { userId, clock: fixedClock(at) },
    ),
  );

const deckAt = (ownerId: string, stamp: string, overrides: Partial<Deck> = {}): Deck => ({
  id: newId(),
  name: 'Mi mazo',
  description: '',
  ownerId,
  origin: 'manual',
  visibility: 'private',
  isDemo: false,
  parentId: null,
  createdAt: stamp,
  updatedAt: stamp,
  ...overrides,
});

describe('lo que falta por subir antes de borrar el navegador (B3)', () => {
  it('una base vacía o un perfil sin nada propio no tiene pendientes', async () => {
    expect(await hasPendingLocal(api, null)).toBe(false);
    await person(null);
    expect(await hasPendingLocal(api, null)).toBe(false);
  });

  it('un mazo más nuevo que la marca de agua está pendiente, y uno anterior no', async () => {
    const user = await person({ records: MARK, events: MARK });
    await api.repos.decks.put(deckAt(user.id, EARLY));
    expect(await hasPendingLocal(api, null)).toBe(false);
    await api.repos.decks.put(deckAt(user.id, LATE));
    expect(await hasPendingLocal(api, null)).toBe(true);
  });

  it('recién sincronizado, lo anterior al inicio ya subió aunque la marca vaya atrás', async () => {
    const user = await person({ records: EARLY, events: EARLY });
    await api.repos.decks.put(deckAt(user.id, MARK));
    expect(await hasPendingLocal(api, { userId: user.id, since: LATE })).toBe(false);
    expect(await hasPendingLocal(api, { userId: user.id, since: MARK })).toBe(true);
  });

  it('un perfil que nunca se sincronizó tiene todo pendiente', async () => {
    const user = await person(null);
    await api.repos.decks.put(deckAt(user.id, EARLY));
    expect(await hasPendingLocal(api, null)).toBe(true);
  });

  it('cuenta a los otros perfiles del navegador, porque la base se borra completa', async () => {
    const mine = await person({ records: MARK, events: MARK });
    const other = await person({ records: MARK, events: MARK });
    await api.repos.decks.put(deckAt(other.id, LATE));
    expect(await hasPendingLocal(api, { userId: mine.id, since: LATE })).toBe(true);
  });

  it('lo precargado viene con la app y no cuenta', async () => {
    const user = await person(null);
    await api.repos.decks.put(deckAt(user.id, LATE, { origin: 'preloaded' }));
    expect(await hasPendingLocal(api, null)).toBe(false);
  });

  it('un evento sin subir está pendiente', async () => {
    const user = await person({ records: MARK, events: MARK });
    await eventAt(user.id, EARLY);
    expect(await hasPendingLocal(api, null)).toBe(false);
    await eventAt(user.id, LATE);
    expect(await hasPendingLocal(api, null)).toBe(true);
  });
});
