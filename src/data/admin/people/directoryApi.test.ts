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

/** Una base que contesta distinto a cada función. La que no está en la lista no existe, con el código que se pida */
function baseWith(replies: Record<string, unknown>, missing = 'PGRST202') {
  const rpc = vi.fn((name: string) =>
    Promise.resolve(
      name in replies
        ? { data: replies[name], error: null }
        : { data: null, error: { code: missing, message: 'no existe' } },
    ),
  );
  return {
    rpc,
    api: createDirectoryApi(() => Promise.resolve({ rpc } as unknown as SupabaseClient)),
  };
}

const course = (n: number, title: string) => ({
  id: `3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e${String(10 + n)}`,
  slug: `curso-${String(n)}`,
  title,
});
const stateRow = {
  ...row,
  state: 'no_password',
  all_courses: false,
  course_list: [course(1, 'Curso Uno'), course(2, 'Curso Dos')],
  teaches: [{ ...course(3, 'Curso Tres'), status: 'draft' }],
  teaches_total: 1,
};
const PERSON = {
  userId: USER,
  alias: 'Alumna de prueba',
  fullName: 'Persona de Prueba',
  email: 'prueba@studiare.test',
  university: 'Universidad de Prueba',
  role: 'student',
  promoter: false,
  courses: 2,
  createdAt: '2026-12-01T10:00:00+00:00',
};

describe('tabla de personas', () => {
  it('pide la página con su rol y arma los renglones con el estado, los cursos y el total', async () => {
    const { api, rpc } = baseWith({ admin_list_people_state: [stateRow] });
    const result = await api.list({
      query: '  prueba ',
      filter: 'student',
      page: 2,
      pageSize: 25,
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith('admin_list_people_state', {
      p_query: 'prueba',
      p_role: 'student',
      p_state: 'all',
      p_subject: null,
      p_limit: 25,
      p_offset: 50,
    });
    expect(result).toEqual({
      ok: true,
      value: {
        detailed: true,
        total: 31,
        rows: [
          {
            ...PERSON,
            detail: {
              state: 'no_password',
              allCourses: false,
              sees: [course(1, 'Curso Uno'), course(2, 'Curso Dos')],
              teaches: [course(3, 'Curso Tres')],
              teachesTotal: 1,
            },
          },
        ],
      },
    });
  });

  it('las suspendidas son un estado y no un rol', async () => {
    const { api, rpc } = baseWith({ admin_list_people_state: [] });
    await api.list({ query: '', filter: 'suspended', page: 0, pageSize: 1 });
    expect(rpc).toHaveBeenCalledExactlyOnceWith(
      'admin_list_people_state',
      expect.objectContaining({ p_role: 'all', p_state: 'suspended' }),
    );
  });

  it('el estado y el curso son dos filtros más, y se juntan con el rol', async () => {
    const { api, rpc } = baseWith({ admin_list_people_state: [] });
    const input = { query: '', page: 0, pageSize: 10 };
    await api.list({ ...input, filter: 'student', state: 'no_password', subjectId: USER });
    expect(rpc).toHaveBeenCalledExactlyOnceWith(
      'admin_list_people_state',
      expect.objectContaining({ p_role: 'student', p_state: 'no_password', p_subject: USER }),
    );
  });

  it('sin esa función no da una lista sin filtrar como si fuera la que se pidió', async () => {
    const { api, rpc } = baseWith({ admin_list_people: [row] });
    const input = { query: '', filter: 'all', page: 0, pageSize: 10 } as const;
    const refused = { ok: false, reason: 'invalid' };
    expect(await api.list({ ...input, state: 'no_password' })).toEqual(refused);
    expect(await api.list({ ...input, subjectId: USER })).toEqual(refused);
    expect(rpc).not.toHaveBeenCalledWith('admin_list_people', expect.anything());
  });

  it.each(['PGRST202', '42883'])(
    'sin esa función en la base (%s) usa la de siempre, y el renglón no trae estado',
    async (code) => {
      const { api, rpc } = baseWith({ admin_list_people: [row] }, code);
      const input = { query: 'prueba', filter: 'suspended', page: 1, pageSize: 10 } as const;
      expect(await api.list(input)).toEqual({ ok: true, value: { total: 31, rows: [PERSON] } });
      expect(rpc.mock.calls.map(([name]) => name)).toEqual([
        'admin_list_people_state',
        'admin_list_people',
      ]);
      expect(rpc).toHaveBeenLastCalledWith('admin_list_people', {
        p_query: 'prueba',
        p_filter: 'suspended',
        p_limit: 10,
        p_offset: 10,
      });
    },
  );

  it('una falla que no es que falte la función se dice, sin pedir la otra', async () => {
    const input = { query: '', filter: 'all', page: 0, pageSize: 10 } as const;
    const refused = baseWith({ admin_list_people: [row] }, '42501');
    expect(await refused.api.list(input)).toEqual({ ok: false, reason: 'not_admin' });
    expect(refused.rpc).toHaveBeenCalledTimes(1);
    // Un renglón sin su estado no es la respuesta de esa función
    const odd = baseWith({ admin_list_people_state: [row] });
    expect(await odd.api.list(input)).toEqual({ ok: false, reason: 'unknown' });
  });

  it('sin texto manda null, acota la página y sin filas el total es 0', async () => {
    const { api, rpc } = apiWith({ data: [] });
    expect(await api.list({ query: ' ', filter: 'all', page: -1, pageSize: 900 })).toEqual({
      ok: true,
      value: { rows: [], total: 0, detailed: true },
    });
    expect(rpc).toHaveBeenCalledWith(
      'admin_list_people_state',
      expect.objectContaining({ p_query: null, p_limit: 100, p_offset: 0 }),
    );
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
