import { describe, expect, it, vi } from 'vitest';
import { parseSiteNotice, readSiteNotice } from './siteNotice';

const cloudWith = (reply: { data: unknown; error: unknown; status?: number } | Error) => {
  const rpc = vi.fn(() =>
    reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply),
  );
  return { get: () => Promise.resolve({ rpc } as never), rpc };
};

describe('parseSiteNotice', () => {
  it('acepta el aviso como lo manda la base', () => {
    expect(parseSiteNotice({ enabled: true, text: ' Mantenimiento hoy ', tone: 'urgent' })).toEqual(
      {
        enabled: true,
        text: 'Mantenimiento hoy',
        tone: 'urgent',
      },
    );
  });

  it('prendido y sin texto cuenta como apagado, y el texto no pasa de 280', () => {
    expect(parseSiteNotice({ enabled: true, text: '  ', tone: 'notice' })?.enabled).toBe(false);
    expect(
      parseSiteNotice({ enabled: true, text: 'a'.repeat(400), tone: 'notice' })?.text,
    ).toHaveLength(280);
  });

  it('otra forma es null', () => {
    expect(parseSiteNotice(null)).toBeNull();
    expect(parseSiteNotice({ enabled: 'sí', text: 'x', tone: 'notice' })).toBeNull();
    expect(parseSiteNotice({ enabled: true, text: 'x', tone: 'rojo' })).toBeNull();
  });
});

describe('readSiteNotice', () => {
  it('lee el aviso con la función pública', async () => {
    const { get, rpc } = cloudWith({
      data: { enabled: true, text: 'Volvemos a las 10', tone: 'notice' },
      error: null,
    });
    expect(await readSiteNotice(get)).toEqual({
      status: 'ok',
      notice: { enabled: true, text: 'Volvemos a las 10', tone: 'notice' },
    });
    expect(rpc).toHaveBeenCalledWith('site_notice');
  });

  it.each([
    [{ code: 'PGRST202' }, 400],
    [{ code: '42883' }, 400],
    [{ code: '' }, 404],
  ])('sin la función en el servidor es missing (%o, %i)', async (error, status) => {
    const { get } = cloudWith({ data: null, error, status });
    expect(await readSiteNotice(get)).toEqual({ status: 'missing' });
  });

  it('sin la nube configurada es missing', async () => {
    expect(await readSiteNotice(() => Promise.resolve(null))).toEqual({ status: 'missing' });
  });

  it('cualquier otra falla es failed, sin lanzar', async () => {
    expect(
      await readSiteNotice(cloudWith({ data: null, error: { code: '57014' }, status: 500 }).get),
    ).toEqual({ status: 'failed' });
    expect(await readSiteNotice(cloudWith(new Error('sin red')).get)).toEqual({ status: 'failed' });
    expect(await readSiteNotice(cloudWith({ data: 'otra cosa', error: null }).get)).toEqual({
      status: 'failed',
    });
    expect(await readSiteNotice(() => Promise.reject(new Error('sin nube')))).toEqual({
      status: 'failed',
    });
  });
});
