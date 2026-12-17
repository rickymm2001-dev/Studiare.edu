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

  // No me deja dar permiso de instructor (17 de diciembre de 2026). Los tres casos que pidió revisar Ricardo
  describe('dar el permiso de instructor', () => {
    const tryIt = (error: { code: string; message: string } | null) => {
      const rpc = vi.fn(() => ({ data: null, error }));
      const api = createPeopleApi(() => Promise.resolve(cloudWith(rpc)));
      return { rpc, result: api.setInstructor(USER, true) };
    };

    it('a un alumno se le da con admin_set_instructor_role y sale bien', async () => {
      const { rpc, result } = tryIt(null);
      expect(await result).toEqual({ ok: true, value: true });
      expect(rpc).toHaveBeenCalledWith('admin_set_instructor_role', {
        p_user: USER,
        p_enabled: true,
      });
    });

    it('a un administrador el servidor dice que ya tiene otro rol, y eso se dice', async () => {
      const { result } = tryIt({ code: '22023', message: 'Esa cuenta ya tiene otro rol' });
      expect(await result).toEqual({ ok: false, reason: 'instructor_other_role' });
    });

    it('a la propia cuenta dice que nadie cambia su propio rol, no que falta el permiso de admin', async () => {
      const { result } = tryIt({ code: '42501', message: 'Nadie cambia su propio rol' });
      expect(await result).toEqual({ ok: false, reason: 'self' });
    });

    it('lo que solo hace el dueño lo dice así, y sin motivo conocido es falta de permiso', async () => {
      expect(
        await tryIt({ code: '42501', message: 'Solo el dueño nombra o quita administradores' })
          .result,
      ).toEqual({ ok: false, reason: 'only_owner_manages_admins' });
      expect(await tryIt({ code: '42501', message: 'permission denied' }).result).toEqual({
        ok: false,
        reason: 'not_admin',
      });
    });
  });

  describe('eliminar una cuenta', () => {
    const apiWith = (rpc: (name: string, args?: unknown) => unknown) =>
      createPeopleApi(() => Promise.resolve(cloudWith(rpc)));

    it('pregunta antes con el id de la cuenta y lee el motivo y las compras pagadas', async () => {
      const rpc = vi.fn(() => ({ data: { blocker: null, paid_orders: 3 }, error: null }));
      expect(await apiWith(rpc).deleteCheck(USER)).toEqual({
        ok: true,
        value: { blocker: null, paidOrders: 3 },
      });
      expect(rpc).toHaveBeenCalledWith('admin_user_delete_check', { p_user: USER });
    });

    it.each([
      ['self', 'delete_self'],
      ['owner', 'delete_owner'],
      ['admin_needs_owner', 'delete_admin_needs_owner'],
      ['has_subjects', 'instructor_has_subjects'],
      ['active_subscription', 'delete_active_subscription'],
      ['account_missing', 'account_missing'],
      ['algo_nuevo', 'invalid'],
    ])('el motivo %s del servidor sale como %s', async (hint, reason) => {
      const check = await apiWith(() => ({
        data: { blocker: hint, paid_orders: 0 },
        error: null,
      })).deleteCheck(USER);
      expect(check).toEqual({ ok: true, value: { blocker: reason, paidOrders: 0 } });
      const refused = await apiWith(() => ({
        data: null,
        error: { code: '22023', message: 'No', hint },
      })).deleteUser(USER);
      expect(refused).toEqual({ ok: false, reason });
    });

    it('elimina con admin_delete_user y solo manda el id', async () => {
      const rpc = vi.fn(() => ({ data: null, error: null }));
      expect(await apiWith(rpc).deleteUser(USER)).toEqual({ ok: true, value: true });
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith('admin_delete_user', { p_user: USER });
    });

    it.each([
      ['42501', 'not_admin'],
      ['28000', 'no_session'],
      ['23503', 'delete_has_records'],
      ['PGRST202', 'delete_unavailable'],
      ['42883', 'delete_unavailable'],
      ['XX000', 'unknown'],
      [undefined, 'network'],
    ])('traduce el código %s como %s', async (code, reason) => {
      const api = apiWith(() => ({ data: null, error: { code } }));
      expect(await api.deleteUser(USER)).toEqual({ ok: false, reason });
      expect(await api.deleteCheck(USER)).toEqual({ ok: false, reason });
    });

    it('una respuesta que no se entiende no deja eliminar', async () => {
      const api = apiWith(() => ({ data: { blocker: 7 }, error: null }));
      expect(await api.deleteCheck(USER)).toEqual({ ok: false, reason: 'unknown' });
    });
  });
});
