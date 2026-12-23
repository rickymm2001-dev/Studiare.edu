import { describe, expect, it } from 'vitest';
import type { Json } from './http.ts';
import { BUNNY_API_HOST, type RpcResult } from './video.ts';
import { VIDEO_TICK_HEADER, handleLessonVideoSweep, type VideoSweepDeps } from './videoSweep.ts';

// Valores de prueba. No son llaves de ninguna cuenta
const TICK = 'ficha-de-prueba';
const LIBRARY = '123456';
const VIDEO = '9a8b7c6d-1111-4222-8333-444455556666';
const OTHER = '9a8b7c6d-1111-4222-8333-444455556667';

const row = (extra: Json = {}): Json => ({
  job: 'job-1',
  kind: 'pending',
  video_id: VIDEO,
  status: 'processing',
  abandoned: false,
  ...extra,
});

function world(options: {
  rows?: Json[];
  /** Lo que contesta Bunny al preguntar por un video. Un número es su estado */
  bunny?: (videoId: string) => Response;
  settle?: RpcResult;
  env?: VideoSweepDeps['env'];
  deleted?: number;
}) {
  const calls: { name: string; args: Json }[] = [];
  const deletes: string[] = [];
  let asked = 0;
  const deps: VideoSweepDeps = {
    env: options.env ?? {
      STUDIARE_BUNNY_LIBRARY_ID: LIBRARY,
      STUDIARE_BUNNY_API_KEY: 'llave-de-api-de-prueba',
    },
    log: () => undefined,
    fetch: ((url: string, init?: RequestInit) => {
      const id = url.split('/').pop() ?? '';
      expect(url).toBe(`${BUNNY_API_HOST}/library/${LIBRARY}/videos/${id}`);
      if (init?.method === 'DELETE') {
        deletes.push(id);
        return Promise.resolve(new Response('{}', { status: options.deleted ?? 200 }));
      }
      asked += 1;
      return Promise.resolve(options.bunny?.(id) ?? video(4, 600));
    }) as typeof fetch,
    serviceRpc: (name, args) => {
      calls.push({ name, args });
      if (name === 'video_tick_ok') {
        return Promise.resolve({ ok: true, data: args.p_token === TICK });
      }
      if (name === 'video_sweep_claim') {
        return Promise.resolve({ ok: true, data: options.rows ?? [row()] });
      }
      if (name === 'video_sweep_settle') {
        return Promise.resolve(
          options.settle ?? { ok: true, data: args.p_outcome === 'ready' ? 'live' : 'failed' },
        );
      }
      return Promise.resolve({ ok: true, data: null });
    },
  };
  return {
    deps,
    deletes,
    asked: () => asked,
    named: (name: string) => calls.filter((call) => call.name === name).map((call) => call.args),
    calls,
  };
}

const video = (status: number, length = 0) =>
  new Response(JSON.stringify({ status, length }), { status: 200 });
const tick = (token: string | null = TICK, method = 'POST') =>
  new Request('https://proyecto.supabase.co/functions/v1/lesson-video-sweep', {
    method,
    headers: token === null ? {} : { [VIDEO_TICK_HEADER]: token },
    ...(method === 'POST' ? { body: '{}' } : {}),
  });
const sweep = async (w: ReturnType<typeof world>) => {
  const response = await handleLessonVideoSweep(tick(), w.deps);
  expect(response.status).toBe(200);
  return (await response.json()) as Record<string, number>;
};

describe('lesson-video-sweep', () => {
  it('sin la ficha de Cron contesta 401 y no toca nada', async () => {
    for (const token of [null, 'otra']) {
      const w = world({});
      expect((await handleLessonVideoSweep(tick(token), w.deps)).status).toBe(401);
      expect(w.named('video_sweep_claim')).toEqual([]);
      expect(w.asked()).toBe(0);
    }
    expect((await handleLessonVideoSweep(tick(TICK, 'GET'), world({}).deps)).status).toBe(405);
  });

  it('sin los secretos de Bunny no reclama nada', async () => {
    const w = world({ env: {} });
    expect((await handleLessonVideoSweep(tick(), w.deps)).status).toBe(503);
    expect(w.named('video_sweep_claim')).toEqual([]);
  });

  it('lo que Bunny terminó se resuelve con la duración que midió', async () => {
    const w = world({ bunny: () => video(4, 601.4) });
    expect(await sweep(w)).toMatchObject({ claimed: 1, live: 1, errors: 0 });
    expect(w.named('video_sweep_settle')).toEqual([
      { p_job: 'job-1', p_outcome: 'ready', p_seconds: 601 },
    ]);
  });

  it('una duración que no cuadra queda en revisión, y lo que Bunny no pudo queda fallido', async () => {
    const review = world({ settle: { ok: true, data: 'review' } });
    expect(await sweep(review)).toMatchObject({ review: 1, live: 0 });
    const failed = world({ bunny: () => video(5) });
    expect(await sweep(failed)).toMatchObject({ failed: 1 });
    expect(failed.named('video_sweep_settle')[0]).toMatchObject({ p_outcome: 'failed' });
  });

  it('lo que sigue subiendo o procesándose se deja, y lo abandonado queda fallido', async () => {
    for (const status of [0, 1, 2, 3]) {
      const w = world({ bunny: () => video(status) });
      await sweep(w);
      expect(w.named('video_sweep_settle')).toEqual([]);
    }
    const gone = world({ rows: [row({ abandoned: true })], bunny: () => video(0) });
    expect(await sweep(gone)).toMatchObject({ failed: 1 });
    // Con el archivo completo, que haya pasado el plazo de la firma no importa
    const slow = world({ rows: [row({ abandoned: true })], bunny: () => video(3) });
    await sweep(slow);
    expect(slow.named('video_sweep_settle')).toEqual([]);
  });

  it('lo que ya estaba listo sin duración solo se resuelve cuando Bunny la dice', async () => {
    const rows = [row({ status: 'review' })];
    const still = world({ rows, bunny: () => video(4, 0) });
    await sweep(still);
    expect(still.named('video_sweep_settle')).toEqual([]);
    const known = world({ rows, bunny: () => video(4, 90) });
    expect(await sweep(known)).toMatchObject({ live: 1 });
  });

  it('un video que falla no detiene a los demás, y sin respuesta de Bunny no se toca', async () => {
    const w = world({
      rows: [row(), row({ job: 'job-2', video_id: OTHER })],
      bunny: (id) => (id === VIDEO ? new Response('', { status: 500 }) : video(4, 60)),
    });
    expect(await sweep(w)).toMatchObject({ claimed: 2, live: 1, errors: 1 });
    expect(w.named('video_sweep_settle')).toMatchObject([{ p_job: 'job-2' }]);
  });

  it('de una subida cancelada borra lo que nunca llegó y conserva un video completo', async () => {
    const rows = [row({ kind: 'orphan', status: 'canceled' })];
    for (const status of [0, 5, 6]) {
      const w = world({ rows, bunny: () => video(status) });
      expect(await sweep(w)).toMatchObject({ cleaned: 1 });
      expect(w.deletes).toEqual([VIDEO]);
      expect(w.named('video_sweep_cleaned')).toEqual([{ p_job: 'job-1' }]);
      expect(w.named('video_sweep_settle')).toEqual([]);
    }
    const whole = world({ rows, bunny: () => video(4, 600) });
    await sweep(whole);
    expect(whole.deletes).toEqual([]);
    expect(whole.named('video_sweep_cleaned')).toHaveLength(1);
    const moving = world({ rows, bunny: () => video(2) });
    await sweep(moving);
    expect(moving.deletes).toEqual([]);
    expect(moving.named('video_sweep_cleaned')).toEqual([]);
    // Si Bunny no lo borró se intenta en otra vuelta
    const stuck = world({ rows, bunny: () => video(0), deleted: 500 });
    expect(await sweep(stuck)).toMatchObject({ cleaned: 0, errors: 1 });
    expect(stuck.named('video_sweep_cleaned')).toEqual([]);
  });

  it('con waitUntil contesta enseguida y sigue en segundo plano', async () => {
    const w = world({});
    const works: Promise<unknown>[] = [];
    const response = await handleLessonVideoSweep(tick(), {
      ...w.deps,
      waitUntil: (work) => works.push(work),
    });
    expect(response.status).toBe(202);
    await Promise.all(works);
    expect(w.named('video_sweep_settle')).toHaveLength(1);
  });
});
