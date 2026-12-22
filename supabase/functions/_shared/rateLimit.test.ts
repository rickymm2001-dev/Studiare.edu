import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  RATE_LIMITS,
  rateLimitRpc,
  retryAfter,
  withinRateLimit,
  withRateLimit,
  type RateLimitAnswer,
  type RateLimitDeps,
  type RateLimitSource,
} from './rateLimit.ts';

const LIMIT = RATE_LIMITS['lesson-playback'];

function harness(answer: () => Promise<RateLimitAnswer>) {
  const rpc = vi.fn<RateLimitDeps['rpc']>(answer);
  const log = vi.fn<RateLimitDeps['log']>();
  return { deps: { rpc, log }, rpc, log };
}

describe('withinRateLimit', () => {
  it('pregunta a la base con el token de quien pide y con el tope de esa función', async () => {
    const h = harness(() => Promise.resolve({ ok: true, data: true }));
    expect(await withinRateLimit(h.deps, 'Bearer suya', LIMIT)).toBe(true);
    expect(h.rpc).toHaveBeenCalledWith('Bearer suya', 'take_rate_limit', {
      p_action: 'lesson_playback',
      p_max: 60,
      p_window: 60,
    });
  });

  it('frena cuando la base dice que ya se pasó', async () => {
    const h = harness(() => Promise.resolve({ ok: true, data: false }));
    expect(await withinRateLimit(h.deps, 'Bearer suya', LIMIT)).toBe(false);
  });

  it('si la base falla, deja pasar y lo anota sin el token', async () => {
    const answers: (() => Promise<RateLimitAnswer>)[] = [
      () => Promise.resolve({ ok: false, status: 404, code: 'PGRST202' }),
      () => Promise.reject(new Error('sin red')),
    ];
    for (const answer of answers) {
      const h = harness(answer);
      expect(await withinRateLimit(h.deps, 'Bearer suya', LIMIT)).toBe(true);
      expect(h.log).toHaveBeenCalledTimes(1);
      expect(String(h.log.mock.calls[0]?.[0])).not.toContain('Bearer');
    }
  });

  it('Retry-After es la ventana en segundos', () => {
    expect(retryAfter(RATE_LIMITS['lesson-video-upload'])).toEqual({ 'retry-after': '3600' });
  });
});

describe('withRateLimit', () => {
  const ORIGIN = 'https://studiare.example.mx';
  const post = (headers: Record<string, string> = { authorization: 'Bearer suya' }) =>
    new Request('https://abc.supabase.co/functions/v1/create-cart-checkout', {
      method: 'POST',
      headers: { origin: ORIGIN, ...headers },
      body: '{"a":1}',
    });

  function wrapped(answer: () => Promise<RateLimitAnswer>) {
    const h = harness(answer);
    const source = vi.fn((): RateLimitSource => ({
      ...h.deps,
      cors: (origin) => ({ 'access-control-allow-origin': origin ?? '' }),
    }));
    // Contesta con el cuerpo que leyó, para ver que llega entero
    const handler = vi.fn(async (request: Request) => new Response(await request.text()));
    return { ...h, source, handler, serve: withRateLimit('create-cart-checkout', handler, source) };
  }

  it('dentro del tope la función contesta igual que antes, con su cuerpo entero', async () => {
    const w = wrapped(() => Promise.resolve({ ok: true, data: true }));
    const reply = await w.serve(post());
    expect(reply.status).toBe(200);
    expect(await reply.text()).toBe('{"a":1}');
    expect(w.rpc).toHaveBeenCalledWith('Bearer suya', 'take_rate_limit', {
      p_action: 'cart_checkout',
      p_max: 30,
      p_window: 600,
    });
  });

  it('pasado el tope contesta 429 en español, legible desde la página, sin llamar a la función', async () => {
    const w = wrapped(() => Promise.resolve({ ok: true, data: false }));
    const reply = await w.serve(post());
    expect(reply.status).toBe(429);
    expect(reply.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(reply.headers.get('retry-after')).toBe('600');
    expect(reply.headers.get('cache-control')).toBe('no-store');
    expect(await reply.json()).toEqual({
      error: 'rate_limited',
      message: 'Hiciste muchos intentos seguidos. Espera 10 minutos y vuelve a intentarlo.',
    });
    expect(w.handler).not.toHaveBeenCalled();
  });

  it('sin la migración, con una acción que la base no conoce o sin red, la función contesta y queda anotado', async () => {
    const answers: (() => Promise<RateLimitAnswer>)[] = [
      () => Promise.resolve({ ok: false, status: 404, code: 'PGRST202' }),
      () => Promise.resolve({ ok: false, status: 400, code: '22023' }),
      () => Promise.reject(new Error('sin red')),
    ];
    for (const answer of answers) {
      const w = wrapped(answer);
      expect((await w.serve(post())).status).toBe(200);
      expect(w.handler).toHaveBeenCalledTimes(1);
      expect(w.log).toHaveBeenCalledTimes(1);
    }
  });

  it('un token vencido llega a la función, que lo rechaza, y no ensucia el registro', async () => {
    const w = wrapped(() => Promise.resolve({ ok: false, status: 401, code: 'PGRST301' }));
    await w.serve(post());
    expect(w.handler).toHaveBeenCalledTimes(1);
    expect(w.log).not.toHaveBeenCalled();
  });

  it('el preflight, las lecturas y lo que llega sin token no cuentan', async () => {
    const w = wrapped(() => Promise.resolve({ ok: true, data: false }));
    const url = 'https://abc.supabase.co/functions/v1/ai-proxy';
    await w.serve(new Request(url, { method: 'OPTIONS' }));
    await w.serve(new Request(url, { headers: { authorization: 'Bearer suya' } }));
    await w.serve(post({}));
    expect(w.rpc).not.toHaveBeenCalled();
    expect(w.handler).toHaveBeenCalledTimes(3);
  });

  it('si no se pueden armar las dependencias, la función contesta igual', async () => {
    const handler = vi.fn(() => new Response('ok'));
    const serve = withRateLimit('lesson-playback', handler, () => {
      throw new Error('entorno');
    });
    expect((await serve(post())).status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('un error de la función sale tal cual y no se vuelve a llamar', async () => {
    const handler = vi.fn(() => Promise.reject(new Error('de la función')));
    const serve = withRateLimit('lesson-playback', handler, () => ({
      rpc: () => Promise.resolve({ ok: true, data: true }),
      log: () => undefined,
      cors: () => ({}),
    }));
    await expect(serve(post())).rejects.toThrow('de la función');
    expect(handler).toHaveBeenCalledTimes(1);
  });
});

describe('rateLimitRpc', () => {
  const supabase = { url: 'https://abc.supabase.co', anonKey: 'publica' };

  it('llama a la base con el token de la persona, la llave pública y un límite de espera', async () => {
    const request = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(false)));
    expect(
      await rateLimitRpc(supabase, request)('Bearer suya', 'take_rate_limit', { a: 1 }),
    ).toEqual({ ok: true, data: false });
    const [url, init] = request.mock.calls[0] ?? [];
    expect(url).toBe('https://abc.supabase.co/rest/v1/rpc/take_rate_limit');
    expect(init?.headers).toMatchObject({ apikey: 'publica', authorization: 'Bearer suya' });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('un error trae su estado y su código, aunque el cuerpo no sea JSON', async () => {
    const replies = [
      { reply: Response.json({ code: 'PGRST202' }, { status: 404 }), code: 'PGRST202' },
      { reply: new Response('no', { status: 404 }), code: '' },
    ];
    for (const { reply, code } of replies) {
      const rpc = rateLimitRpc(supabase, () => Promise.resolve(reply));
      expect(await rpc('Bearer suya', 'take_rate_limit', {})).toEqual({
        ok: false,
        status: 404,
        code,
      });
    }
  });
});

describe('RATE_LIMITS', () => {
  it('usa solo acciones y ventanas que acepta la migración, y ninguna comparte cupo', () => {
    const sql = readFileSync('supabase/migrations/20270203000007_rate_limit_actions.sql', 'utf8');
    const body = sql.slice(sql.indexOf('create or replace function public.take_rate_limit'));
    const limits = Object.values(RATE_LIMITS);
    for (const limit of limits) {
      expect(body).toContain(`'${limit.action}'`);
      expect([60, 600, 3600]).toContain(limit.windowSeconds);
    }
    expect(new Set(limits.map((limit) => limit.action)).size).toBe(limits.length);
    expect(body).toContain('p_window not in (60, 600, 3600)');
  });

  it('la migración de acciones solo cambia la lista de la función', () => {
    const bodyOf = (file: string) => {
      const sql = readFileSync(`supabase/migrations/${file}`, 'utf8');
      return sql
        .slice(sql.indexOf('create or replace function public.take_rate_limit'))
        .replace(/p_action not in \([^)]*\)/, 'p_action not in (LISTA)');
    };
    expect(bodyOf('20270203000007_rate_limit_actions.sql')).toBe(
      bodyOf('20270203000001_rate_limits.sql'),
    );
  });

  it('cada función con tope lo usa en su index.ts con su propio nombre', () => {
    for (const name of Object.keys(RATE_LIMITS)) {
      const source = readFileSync(`supabase/functions/${name}/index.ts`, 'utf8');
      expect(/withRateLimit\(\s*'([^']+)'/.exec(source)?.[1], name).toBe(name);
    }
  });
});
