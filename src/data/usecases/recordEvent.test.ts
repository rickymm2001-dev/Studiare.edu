import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { createEvent } from '../events/createEvent';
import { createDexieRepositories } from '../repos/dexie/createRepositories';
import { AppEventSchema, type AppEvent } from '../schemas/events';
import { freshDb, makeUser, newId, testApi } from '../testing/fixtures';
import { recordEvent, recordEventOnce, recordV2Event } from './recordEvent';

const disposers: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(disposers.splice(0).map((dispose) => dispose()));
});

function setup() {
  const api = testApi('real');
  disposers.push(api.dispose);
  const user = makeUser();
  const ctx = {
    userId: user.id,
    tz: user.timeZone,
    clock: { now: () => new Date(1_700_000_000_000) },
  };
  return { api, user, ctx };
}

describe('registrar un evento una sola vez', () => {
  it('con un ID nuevo lo agrega', async () => {
    const { api, user, ctx } = setup();
    const event = createEvent('session_started', { kind: 'practice', config: {} }, ctx);
    expect(await recordEventOnce(api, event)).toEqual(event);
    expect(await api.repos.events.query({ userId: user.id })).toEqual([event]);
  });

  it('con un ID que ya estaba devuelve el guardado y no agrega otro', async () => {
    const { api, user, ctx } = setup();
    const first = createEvent('session_started', { kind: 'practice', config: {} }, ctx);
    await api.recordEvent(first);
    // Mismo ID, otro contenido, como un reintento que recalcula distinto
    const retry = { ...first, payload: { kind: 'exam' as const, config: { count: 3 } } };
    const stored = await recordEventOnce(api, retry);
    expect(stored).toEqual(first);
    expect(await api.repos.events.query({ userId: user.id })).toEqual([first]);
  });

  it('otros errores se propagan', async () => {
    const { api, ctx } = setup();
    const event = createEvent('session_started', { kind: 'practice', config: {} }, ctx);
    const broken = {
      repos: api.repos,
      recordEvent: () => Promise.reject(new Error('red')),
    };
    await expect(recordEventOnce(broken, event)).rejects.toThrow('red');
  });

  it('si la base dice que el ID existe y no se encuentra, propaga el error', async () => {
    const { api, ctx } = setup();
    const event = createEvent('session_started', { kind: 'practice', config: {} }, ctx);
    const conflict = Object.assign(new Error('ya existe'), { name: 'ConstraintError' });
    const broken = { repos: api.repos, recordEvent: () => Promise.reject(conflict) };
    await expect(recordEventOnce(broken, event)).rejects.toBe(conflict);
  });
});

describe('los eventos de la versión 2', () => {
  // Aquí no hay navegador, así que la copia de las banderas vive en un almacén de memoria
  const withFlag = () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
    writeStoredFlags({ reviewEventsV2: true });
  };
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** La función de verdad, la que usa la app. La de testApi solo agrega a la bitácora */
  function real() {
    const db = freshDb('real');
    disposers.push(() => db.delete());
    const repos = createDexieRepositories(db);
    const { user, ctx } = setup();
    const record = (event: AppEvent) => recordEvent(db, repos.events, event);
    return {
      user,
      record,
      /** Lo que escribe esta página */
      write: (event: Parameters<typeof recordV2Event>[1]) =>
        recordV2Event({ recordEvent: record }, event),
      stored: () => repos.events.query({ userId: user.id }),
      undone: createEvent('card_review_undone', { cardId: newId(), undoes: newId() }, ctx),
      paused: createEvent('deck_state_changed', { deckIds: [newId()], state: 'paused' }, ctx),
      usual: createEvent('session_started', { kind: 'review', config: {} }, ctx),
    };
  }

  it('con reviewEventsV2 apagada esta página no los escribe, y los de siempre sí', async () => {
    const { record, write, stored, undone, paused, usual } = real();
    await expect(write(undone)).rejects.toThrow('reviewEventsV2');
    await expect(write(paused)).rejects.toThrow('reviewEventsV2');
    expect(await stored()).toEqual([]);
    // Un evento de siempre sigue llevando la versión 1, así no pausa la bajada de quien no ha actualizado
    expect(usual.schemaVersion).toBe(1);
    await record(usual);
    expect(await stored()).toEqual([usual]);
  });

  it('los que ya están en la nube sí se guardan con la bandera apagada, o el dispositivo dejaría de sincronizar', async () => {
    const { record, stored, undone, paused } = real();
    await record(undone);
    await record(paused);
    expect(await stored()).toEqual(expect.arrayContaining([undone, paused]));
  });

  it.runIf(isPregradoBuild())('con la bandera prendida se guardan con la versión 2', async () => {
    withFlag();
    const { write, stored, undone, paused } = real();
    expect([undone.schemaVersion, paused.schemaVersion]).toEqual([2, 2]);
    await write(undone);
    await write(paused);
    expect(await stored()).toEqual(expect.arrayContaining([undone, paused]));
  });

  it('su sobre no acepta la versión 1, que los haría pasar por eventos viejos', () => {
    const { undone } = real();
    expect(AppEventSchema.safeParse(undone).success).toBe(true);
    expect(AppEventSchema.safeParse({ ...undone, schemaVersion: 1 }).success).toBe(false);
  });
});
