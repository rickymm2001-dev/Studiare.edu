import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadMyLessonProgress,
  resetLessonProgressMemo,
  setLessonSeen,
  UNAVAILABLE_MEMO_MS,
} from './lessonProgress';

const LESSON = '33333333-3333-4333-8333-333333333331';
const OTHER = '33333333-3333-4333-8333-333333333332';

type Reply = { data?: unknown; error?: unknown; status?: number } | Error;

const cloudWith = (result: Reply) => {
  const rpc = vi.fn(() =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  );
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
};

const MISSING: Reply = {
  data: null,
  error: { code: 'PGRST202', message: 'Could not find the function public.my_lesson_progress' },
  status: 404,
};

beforeEach(() => {
  resetLessonProgressMemo();
});

describe('loadMyLessonProgress', () => {
  it('llama a my_lesson_progress y deja el avance por clase', async () => {
    const { cloud, rpc } = cloudWith({
      data: [
        {
          lesson_id: LESSON,
          watched_seconds: 540,
          watched_percent: '90.0',
          seen_marked: false,
          last_watched_at: '2027-01-20T18:30:00+00:00',
        },
        {
          lesson_id: OTHER,
          watched_seconds: 0,
          watched_percent: null,
          seen_marked: true,
          last_watched_at: null,
        },
      ],
      error: null,
    });
    const result = await loadMyLessonProgress(cloud);
    expect(rpc).toHaveBeenCalledWith('my_lesson_progress');
    if (!result.ok) throw new Error('debía salir bien');
    expect([...result.progress.keys()]).toEqual([LESSON, OTHER]);
    expect(result.progress.get(LESSON)).toEqual({
      lessonId: LESSON,
      watchedSeconds: 540,
      watchedPercent: 90,
      seenMarked: false,
      lastWatchedAt: '2027-01-20T18:30:00+00:00',
    });
    expect(result.progress.get(OTHER)).toEqual({
      lessonId: OTHER,
      watchedSeconds: 0,
      watchedPercent: null,
      seenMarked: true,
      lastWatchedAt: null,
    });
  });

  it('sin filas da un mapa vacío', async () => {
    const result = await loadMyLessonProgress(cloudWith({ data: null, error: null }).cloud);
    expect(result.ok && result.progress.size).toBe(0);
  });

  it('distingue sin sesión, otro dispositivo, una respuesta rara y un fallo de red', async () => {
    expect(await loadMyLessonProgress(cloudWith({ error: { code: '28000' } }).cloud)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await loadMyLessonProgress(cloudWith({ error: { code: '42501' } }).cloud)).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(
      await loadMyLessonProgress(
        cloudWith({ data: [{ lesson_id: LESSON, watched_seconds: -1 }], error: null }).cloud,
      ),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(await loadMyLessonProgress(cloudWith(new Error('red')).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('si el servidor todavía no tiene la función queda unavailable y no vuelve a preguntar por un rato', async () => {
    let clock = 1_000_000;
    const now = () => clock;
    const { cloud, rpc } = cloudWith(MISSING);
    expect(await loadMyLessonProgress(cloud, now)).toEqual({ ok: false, reason: 'unavailable' });
    expect(await loadMyLessonProgress(cloud, now)).toEqual({ ok: false, reason: 'unavailable' });
    // Marcar tampoco se intenta mientras tanto
    expect(await setLessonSeen(cloud, LESSON, true, now)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    // Pasado el rato vuelve a preguntar, por si ya se aplicó la migración
    clock += UNAVAILABLE_MEMO_MS + 1;
    await loadMyLessonProgress(cloud, now);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('con fresh pregunta aunque lo recuerde, como Descargar mis datos, y la respuesta se sigue recordando', async () => {
    let clock = 1_000_000;
    const now = () => clock;
    const missing = cloudWith(MISSING);
    await loadMyLessonProgress(missing.cloud, now);
    clock += 1000;
    const { cloud, rpc } = cloudWith({ data: [], error: null });
    expect(await loadMyLessonProgress(cloud, now)).toEqual({ ok: false, reason: 'unavailable' });
    expect(rpc).not.toHaveBeenCalled();
    const fresh = await loadMyLessonProgress(cloud, now, { fresh: true });
    expect(fresh.ok).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
    // Si con fresh tampoco la encuentra, lo recuerda igual que siempre
    expect(await loadMyLessonProgress(missing.cloud, now, { fresh: true })).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(missing.rpc).toHaveBeenCalledTimes(2);
    clock += UNAVAILABLE_MEMO_MS - 1;
    expect(await loadMyLessonProgress(cloud, now)).toEqual({ ok: false, reason: 'unavailable' });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('reconoce la función ausente por el código de PostgREST, el de Postgres o el 404', async () => {
    for (const reply of [
      { error: { code: 'PGRST202' } },
      { error: { code: '42883' } },
      { error: { message: 'Not Found' }, status: 404 },
    ]) {
      resetLessonProgressMemo();
      expect(await loadMyLessonProgress(cloudWith(reply).cloud)).toEqual({
        ok: false,
        reason: 'unavailable',
      });
    }
  });

  it('un fallo común no se recuerda', async () => {
    const { cloud, rpc } = cloudWith({ error: { code: '500' }, status: 500 });
    await loadMyLessonProgress(cloud);
    await loadMyLessonProgress(cloud);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});

describe('setLessonSeen', () => {
  it('manda la clase y la marca, y devuelve cómo quedó', async () => {
    const { cloud, rpc } = cloudWith({
      data: { ok: true, recorded: true, seen: true },
      error: null,
    });
    expect(await setLessonSeen(cloud, LESSON, true)).toEqual({ ok: true, seen: true });
    expect(rpc).toHaveBeenCalledWith('set_lesson_seen', { p_lesson: LESSON, p_seen: true });
    const off = cloudWith({ data: { ok: true, recorded: true, seen: false }, error: null });
    expect(await setLessonSeen(off.cloud, LESSON, false)).toEqual({ ok: true, seen: false });
    expect(off.rpc).toHaveBeenCalledWith('set_lesson_seen', { p_lesson: LESSON, p_seen: false });
  });

  it('sin acceso, desde otro dispositivo o como quien administra la clase no queda marca', async () => {
    expect(
      await setLessonSeen(
        cloudWith({ data: { ok: false, reason: 'no_access' }, error: null }).cloud,
        LESSON,
        true,
      ),
    ).toEqual({ ok: false, reason: 'no_access' });
    expect(
      await setLessonSeen(
        cloudWith({ data: { ok: false, reason: 'device' }, error: null }).cloud,
        LESSON,
        true,
      ),
    ).toEqual({ ok: false, reason: 'device' });
    expect(
      await setLessonSeen(
        cloudWith({ data: { ok: true, recorded: false, reason: 'staff' }, error: null }).cloud,
        LESSON,
        true,
      ),
    ).toEqual({ ok: false, reason: 'staff' });
    expect(
      await setLessonSeen(
        cloudWith({ data: { ok: false, reason: 'otra' }, error: null }).cloud,
        LESSON,
        true,
      ),
    ).toEqual({ ok: false, reason: 'failed' });
  });

  it('nunca lanza. Sin sesión, sin la función en el servidor, con una respuesta rara o sin red', async () => {
    expect(
      await setLessonSeen(cloudWith({ error: { code: '42501' } }).cloud, LESSON, true),
    ).toEqual({ ok: false, reason: 'device' });
    expect(
      await setLessonSeen(
        cloudWith({ error: { code: '42501', message: 'permission denied for function x' } }).cloud,
        LESSON,
        true,
      ),
    ).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await setLessonSeen(cloudWith({ data: 'ok', error: null }).cloud, LESSON, true)).toEqual(
      {
        ok: false,
        reason: 'failed',
      },
    );
    expect(await setLessonSeen(cloudWith(new Error('red')).cloud, LESSON, true)).toEqual({
      ok: false,
      reason: 'failed',
    });
    const missing = cloudWith(MISSING);
    expect(await setLessonSeen(missing.cloud, LESSON, true)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    // Y a partir de ahí tampoco se pide el avance
    expect(await loadMyLessonProgress(missing.cloud)).toEqual({ ok: false, reason: 'unavailable' });
    expect(missing.rpc).toHaveBeenCalledTimes(1);
  });
});
