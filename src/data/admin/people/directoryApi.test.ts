import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createDirectoryApi } from './directoryApi';

const USER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

function apiWith(reply: { data?: unknown; error?: unknown }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return {
    rpc,
    api: createDirectoryApi(() => Promise.resolve({ rpc } as unknown as SupabaseClient)),
  };
}

const row = {
  user_id: USER,
  alias: 'Alumna de prueba',
  full_name: 'Persona de Prueba',
  email: 'prueba@studiare.test',
  university: 'Universidad de Prueba',
  role: 'student',
  promoter: false,
  courses: 2,
  created_at: '2026-12-01T10:00:00+00:00',
  total: 31,
};

describe('tabla de personas', () => {
  it('pide la página con su filtro y arma los renglones con el total', async () => {
    const { api, rpc } = apiWith({ data: [row] });
    const result = await api.list({
      query: '  prueba ',
      filter: 'student',
      page: 2,
      pageSize: 25,
    });
    expect(rpc).toHaveBeenCalledWith('admin_list_people', {
      p_query: 'prueba',
      p_filter: 'student',
      p_limit: 25,
      p_offset: 50,
    });
    expect(result).toEqual({
      ok: true,
      value: {
        total: 31,
        rows: [
          {
            userId: USER,
            alias: 'Alumna de prueba',
            fullName: 'Persona de Prueba',
            email: 'prueba@studiare.test',
            university: 'Universidad de Prueba',
            role: 'student',
            promoter: false,
            courses: 2,
            createdAt: '2026-12-01T10:00:00+00:00',
          },
        ],
      },
    });
  });

  it('sin texto manda null, acota la página y sin filas el total es 0', async () => {
    const { api, rpc } = apiWith({ data: [] });
    expect(await api.list({ query: ' ', filter: 'all', page: -1, pageSize: 900 })).toEqual({
      ok: true,
      value: { rows: [], total: 0 },
    });
    expect(rpc).toHaveBeenCalledWith('admin_list_people', {
      p_query: null,
      p_filter: 'all',
      p_limit: 100,
      p_offset: 0,
    });
  });

  it('da los conteos', async () => {
    const { api } = apiWith({
      data: { active_students: 12, active_instructors: 3, profiles_to_review: 1 },
    });
    expect(await api.counts()).toEqual({
      ok: true,
      value: { activeStudents: 12, activeInstructors: 3, profilesToReview: 1 },
    });
  });

  it('da solo los dispositivos activos, el más reciente primero', async () => {
    const device = (id: number, seen: string | null, removed: string | null = null) => ({
      id,
      label: `Equipo ${id}`,
      created_at: '2026-12-01T10:00:00Z',
      last_seen_at: seen,
      removed_at: removed,
      removed_by: null,
    });
    const { api, rpc } = apiWith({
      data: [
        device(1, '2026-12-10T10:00:00Z'),
        device(2, null),
        device(3, '2026-12-14T10:00:00Z', '2026-12-14T11:00:00Z'),
        device(4, '2026-12-12T10:00:00Z'),
      ],
    });
    const result = await api.devices(USER);
    expect(rpc).toHaveBeenCalledWith('admin_user_devices', { target: USER });
    expect(result.ok && result.value.map((item) => item.id)).toEqual(['4', '1', '2']);
  });

  it('da de baja uno solo, aunque ya lo estuviera, y rechaza un id que no es número', async () => {
    const { api, rpc } = apiWith({ data: false });
    expect(await api.releaseDevice(USER, '41')).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenCalledWith('admin_release_device', { p_user: USER, p_device: 41 });
    rpc.mockClear();
    expect(await api.releaseDevice(USER, 'x')).toEqual({ ok: false, reason: 'invalid' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('traduce las fallas y nunca lanza', async () => {
    const reason = async (error: object) => {
      const result = await apiWith({ error }).api.counts();
      return result.ok ? null : result.reason;
    };
    expect(await reason({ code: '42501' })).toBe('not_admin');
    expect(await reason({ code: '28000' })).toBe('no_session');
    expect(await reason({ code: 'PGRST202' })).toBe('unknown');
    expect(await reason({})).toBe('network');
    expect(await apiWith({ data: { active_students: 'x' } }).api.counts()).toEqual({
      ok: false,
      reason: 'unknown',
    });
    const down = createDirectoryApi(() => Promise.reject(new Error('sin red')));
    expect(await down.counts()).toEqual({ ok: false, reason: 'network' });
    const off = createDirectoryApi(() => Promise.resolve(null));
    expect(await off.devices(USER)).toEqual({ ok: false, reason: 'network' });
  });
});
