import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createPeopleApi, readPersonLog } from './peopleApi';

const USER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

const cloudWith = (rpc: (name: string, args?: unknown) => unknown) =>
  ({
    rpc: vi.fn((name: string, args?: unknown) => Promise.resolve(rpc(name, args))),
  }) as unknown as SupabaseClient;

describe('readPersonLog', () => {
  it('lee los renglones y acota el límite', async () => {
    const rpc = vi.fn(() => ({
      data: [
        {
          at: '2026-12-10T10:00:00Z',
          source: 'role',
          action: 'role_changed',
          actor_alias: 'Ricardo',
          detail: { old_role: 'student', new_role: 'admin' },
          note: null,
        },
      ],
      error: null,
    }));
    const result = await readPersonLog({ rpc } as never, USER, 9999);
    expect(rpc).toHaveBeenCalledWith('admin_person_log', { p_user: USER, p_limit: 200 });
    expect(result).toEqual({
      ok: true,
      value: [
        {
          at: '2026-12-10T10:00:00Z',
          source: 'role',
          action: 'role_changed',
          actorAlias: 'Ricardo',
          detail: { old_role: 'student', new_role: 'admin' },
          note: null,
        },
      ],
    });
  });

  it.each([['PGRST202'], ['42883']])(
    'si la función no existe (%s) lo dice como log_missing',
    async (code) => {
      const result = await readPersonLog(
        { rpc: () => Promise.resolve({ data: null, error: { code } }) } as never,
        USER,
        50,
      );
      expect(result).toEqual({ ok: false, reason: 'log_missing' });
    },
  );

  it('traduce permisos, sesión y red, y rechaza datos mal formados', async () => {
    const as = (error: object | null, data: unknown = null) =>
      readPersonLog({ rpc: () => Promise.resolve({ data, error }) } as never, USER, 50);
    expect(await as({ code: '42501' })).toEqual({ ok: false, reason: 'not_admin' });
    expect(await as({ code: '28000' })).toEqual({ ok: false, reason: 'no_session' });
    expect(await as({})).toEqual({ ok: false, reason: 'network' });
    expect(await as(null, [{ at: 1 }])).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('createPeopleApi', () => {
  it('sin la nube todo es network', async () => {
    const api = createPeopleApi(() => Promise.resolve(null));
    expect(await api.search('lucia')).toEqual({ ok: false, reason: 'network' });
    expect(await api.log(USER, 50)).toEqual({ ok: false, reason: 'network' });
  });

  it('standing junta las materias del instructor y la fila del promotor', async () => {
    const api = createPeopleApi(() =>
      Promise.resolve(
        cloudWith((name) => {
          if (name === 'admin_list_instructors') {
            return {
              data: [{ user_id: USER, alias: 'Lucía', email: 'l@x.mx', subject_count: 2 }],
              error: null,
            };
          }
          return {
            data: [
              {
                user_id: USER,
                alias: 'Lucía',
                email: 'l@x.mx',
                direct_pct: '20.00',
                second_pct: '10.00',
                since: '2026-12-01T00:00:00Z',
                revoked_at: null,
                students: 4,
              },
            ],
            error: null,
          };
        }),
      ),
    );
    const result = await api.standing(USER);
    expect(result.ok && result.value.subjectCount).toBe(2);
    expect(result.ok && result.value.promoter?.directPct).toBe(20);
  });

  it('el rechazo del instructor se traduce a una razón conocida', async () => {
    const refuse = (message: string) =>
      createPeopleApi(() =>
        Promise.resolve(cloudWith(() => ({ data: null, error: { code: '22023', message } }))),
      ).setInstructor(USER, false);
    expect(await refuse('Primero reasigna sus materias')).toEqual({
      ok: false,
      reason: 'instructor_has_subjects',
    });
    expect(await refuse('Esa cuenta ya tiene otro rol')).toEqual({
      ok: false,
      reason: 'instructor_other_role',
    });
    expect(await refuse('otra cosa')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('manda el rol, el alta y la baja a las funciones de siempre', async () => {
    const rpc = vi.fn((name: string) => ({
      data: name === 'admin_revoke_promoter' ? true : null,
      error: null,
    }));
    const api = createPeopleApi(() => Promise.resolve(cloudWith(rpc)));
    await api.setRole(USER, 'admin');
    await api.savePromoter(USER, { directPct: 20, secondPct: null, note: 'hola' });
    const revoked = await api.revokePromoter(USER, 'adiós');
    expect(rpc).toHaveBeenCalledWith('set_user_role', { target: USER, new_role: 'admin' });
    expect(rpc).toHaveBeenCalledWith('admin_set_promoter', {
      p_user: USER,
      p_direct_pct: 20,
      p_second_pct: null,
      p_note: 'hola',
    });
    expect(rpc).toHaveBeenCalledWith('admin_revoke_promoter', { p_user: USER, p_note: 'adiós' });
    expect(revoked).toEqual({ ok: true, value: true });
  });
});
