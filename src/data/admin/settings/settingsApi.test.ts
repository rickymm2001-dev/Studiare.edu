import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CourseAdminCloud } from '@/data/admin/courses/courseAdminApi';
import { createAdminSettingsApi } from './api';
import * as api from './settingsApi';

interface Reply {
  data?: unknown;
  error?: { code?: string; message?: string } | null;
}

function fakeCloud(options: { rpc?: Reply; rows?: Reply } = {}) {
  const rpc = vi
    .fn()
    .mockResolvedValue({ data: options.rpc?.data ?? null, error: options.rpc?.error ?? null });
  const within = vi
    .fn()
    .mockResolvedValue({ data: options.rows?.data ?? null, error: options.rows?.error ?? null });
  const select = vi.fn().mockReturnValue({ in: within });
  const from = vi.fn().mockReturnValue({ select });
  return { cloud: { rpc, from } as unknown as CourseAdminCloud, rpc, from, select, within };
}

describe('readSettings', () => {
  it('pide solo las claves que se le dan y regresa null en las que la base no tiene', async () => {
    const { cloud, from, select, within } = fakeCloud({
      rows: { data: [{ key: 'device_policy', value: { windowHours: 24 } }] },
    });
    const result = await api.readSettings(cloud, ['device_policy', 'waitlist_limits']);
    expect(from).toHaveBeenCalledWith('platform_settings');
    expect(select).toHaveBeenCalledWith('key, value');
    expect(within).toHaveBeenCalledWith('key', ['device_policy', 'waitlist_limits']);
    expect(result).toEqual({
      ok: true,
      value: { device_policy: { windowHours: 24 }, waitlist_limits: null },
    });
  });

  it('una respuesta con otra forma es una falla, no una lista vacía', async () => {
    const { cloud } = fakeCloud({ rows: { data: [{ nada: 1 }] } });
    expect(await api.readSettings(cloud, ['device_policy'])).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });

  it('sin red no lanza', async () => {
    const cloud = {
      from: () => {
        throw new Error('sin red');
      },
    } as unknown as CourseAdminCloud;
    expect(await api.readSettings(cloud, ['device_policy'])).toEqual({
      ok: false,
      reason: 'network',
    });
  });
});

describe('readFlags', () => {
  it('sin la clave en la base no hay banderas guardadas', async () => {
    const { cloud } = fakeCloud({ rows: { data: [] } });
    expect(await api.readFlags(cloud)).toEqual({ ok: true, value: null });
  });

  it('regresa las banderas guardadas e ignora las que esta versión no conoce', async () => {
    const { cloud } = fakeCloud({
      rows: { data: [{ key: 'feature_flags', value: { blog: true, deOtraVersion: true } }] },
    });
    const result = await api.readFlags(cloud);
    expect(result).toEqual({ ok: true, value: { blog: true } });
  });

  it('un valor que no se entiende cuenta como no leído', async () => {
    const { cloud } = fakeCloud({
      rows: { data: [{ key: 'feature_flags', value: { blog: 'sí' } }] },
    });
    expect(await api.readFlags(cloud)).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('setFlag', () => {
  it('llama a la función acotada con la bandera y su valor, y regresa las banderas como quedaron', async () => {
    const { cloud, rpc, from } = fakeCloud({ rpc: { data: { blog: true, courseCart: false } } });
    const result = await api.setFlag(cloud, 'blog', true);
    expect(rpc).toHaveBeenCalledWith('admin_set_feature_flag', { p_flag: 'blog', p_enabled: true });
    // Nunca escribe la tabla directo
    expect(from).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, value: { blog: true, courseCart: false } });
  });

  it.each(['PGRST202', '42883'])('con %s el servidor todavía no tiene la función', async (code) => {
    const { cloud } = fakeCloud({ rpc: { error: { code } } });
    expect(await api.setFlag(cloud, 'blog', true)).toEqual({ ok: false, reason: 'unavailable' });
  });

  it.each([
    ['42501', 'not_admin'],
    ['28000', 'no_session'],
    ['XX000', 'unknown'],
  ])('traduce el error %s', async (code, reason) => {
    const { cloud } = fakeCloud({ rpc: { error: { code } } });
    expect(await api.setFlag(cloud, 'blog', true)).toEqual({ ok: false, reason });
  });

  it('una bandera que el panel no cambia regresa el texto de la base', async () => {
    const { cloud } = fakeCloud({
      rpc: { error: { code: '22023', message: 'Esa función no se cambia desde el panel' } },
    });
    expect(await api.setFlag(cloud, 'requireMfa', false)).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'Esa función no se cambia desde el panel',
    });
  });

  it('una respuesta que no es un objeto de banderas es una falla', async () => {
    const { cloud } = fakeCloud({ rpc: { data: 'ok' } });
    expect(await api.setFlag(cloud, 'blog', true)).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('updateSetting', () => {
  it('manda solo los campos que cambian y regresa la regla como quedó', async () => {
    const saved = { requireCode: true, windowHours: 48 };
    const { cloud, rpc, from } = fakeCloud({ rpc: { data: saved } });
    const result = await api.updateSetting(cloud, 'device_policy', { windowHours: 48 });
    expect(rpc).toHaveBeenCalledWith('admin_update_setting', {
      p_key: 'device_policy',
      p_patch: { windowHours: 48 },
    });
    expect(from).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, value: saved });
  });

  it.each([
    ['un campo que no es de la regla', { maxDevices: 3 }],
    ['un número fuera de su rango', { windowHours: 500 }],
    ['un decimal', { windowHours: 24.5 }],
    ['un sí o no donde va un número', { windowHours: true }],
    ['ningún cambio', {}],
  ])('no llama a la base con %s', async (_name, patch) => {
    const { cloud, rpc } = fakeCloud({ rpc: { data: {} } });
    expect(await api.updateSetting(cloud, 'device_policy', patch)).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('con la migración sin aplicar regresa unavailable', async () => {
    const { cloud } = fakeCloud({ rpc: { error: { code: 'PGRST202' } } });
    expect(await api.updateSetting(cloud, 'waitlist_limits', { perIpPerHour: 6 })).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('un rechazo de la base regresa su texto', async () => {
    const message = 'El tope total por hora no puede ser menor que el tope por persona';
    const { cloud } = fakeCloud({ rpc: { error: { code: '22023', message } } });
    expect(await api.updateSetting(cloud, 'waitlist_limits', { perIpPerHour: 900 })).toEqual({
      ok: false,
      reason: 'invalid',
      message,
    });
  });

  it('sin red no lanza', async () => {
    const cloud = {
      rpc: vi.fn().mockRejectedValue(new Error('sin red')),
    } as unknown as CourseAdminCloud;
    expect(await api.updateSetting(cloud, 'waitlist_limits', { perIpPerHour: 6 })).toEqual({
      ok: false,
      reason: 'network',
    });
  });
});

describe('createAdminSettingsApi', () => {
  it('sin la nube configurada cada llamada regresa network', async () => {
    const offline = createAdminSettingsApi(() => Promise.resolve(null));
    const expected = { ok: false, reason: 'network' };
    expect(await offline.readFlags()).toEqual(expected);
    expect(await offline.setFlag('blog', true)).toEqual(expected);
    expect(await offline.readSettings(['device_policy'])).toEqual(expected);
    expect(await offline.updateSetting('device_policy', { windowHours: 48 })).toEqual(expected);
  });

  it('con la nube pasa cada llamada a su función', async () => {
    const { cloud, rpc } = fakeCloud({ rpc: { data: { blog: true } } });
    const online = createAdminSettingsApi(() =>
      Promise.resolve(cloud as unknown as SupabaseClient),
    );
    expect(await online.setFlag('blog', true)).toEqual({ ok: true, value: { blog: true } });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
