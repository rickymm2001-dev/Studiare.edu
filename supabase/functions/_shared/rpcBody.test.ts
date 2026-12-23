import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rpcBody } from './rpcBody.ts';

describe('rpcBody', () => {
  it('un 204 sin cuerpo es null, y no una falla', async () => {
    expect(await rpcBody(new Response(null, { status: 204 }))).toBeNull();
    expect(await rpcBody(new Response('', { status: 200 }))).toBeNull();
  });

  it('con cuerpo da lo que mandó la base, y uno cortado lanza', async () => {
    expect(await rpcBody(new Response('[{"job":"a"}]'))).toEqual([{ job: 'a' }]);
    expect(await rpcBody(new Response('false'))).toBe(false);
    await expect(rpcBody(new Response('{"job":'))).rejects.toThrow();
  });

  it('runtime.ts lo usa al llamar a la base con la llave de servicio, que es como se anota una limpieza', () => {
    const source = readFileSync('supabase/functions/_shared/runtime.ts', 'utf8');
    const start = source.indexOf('async function rpcAsService(');
    expect(start).toBeGreaterThan(0);
    expect(source.slice(start, start + 700)).toContain('data: await rpcBody(reply)');
  });
});
