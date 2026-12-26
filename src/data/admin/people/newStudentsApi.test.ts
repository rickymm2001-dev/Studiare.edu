// Los alumnos nuevos de Inicio con admin_new_students. Lo que contesta la base, la base de antes sin la función y una
// respuesta que no cuadra. Todos los datos son inventados
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { NEW_STUDENTS_RPC, readNewStudents } from './newStudentsApi';

const USER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

const cloudWith = (rpc: ReturnType<typeof vi.fn>) => ({ rpc }) as unknown as SupabaseClient;
const replying = (reply: { data?: unknown; error?: unknown }) =>
  vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });

const reply = {
  week: 2,
  month: 5,
  week_migrated: 40,
  month_migrated: 120,
  latest: [{ user_id: USER, name: null, created_at: '2027-02-09T10:00:00.123456+00:00' }],
};

describe('alumnos nuevos de Inicio', () => {
  it('lee los conteos sin las migradas y las dice aparte', async () => {
    const rpc = replying({ data: reply });
    expect(await readNewStudents(cloudWith(rpc))).toEqual({
      ok: true,
      value: {
        week: 2,
        month: 5,
        weekMigrated: 40,
        monthMigrated: 120,
        latest: [{ id: USER, name: null, createdAt: '2027-02-09T10:00:00.123456+00:00' }],
      },
    });
    expect(rpc).toHaveBeenCalledWith(NEW_STUDENTS_RPC);
  });

  it('con la base de antes, sin la función, dice que no está para que Inicio cuente como antes', async () => {
    for (const error of [{ code: 'PGRST202' }, { code: '42883' }, { status: 404 }]) {
      expect(await readNewStudents(cloudWith(replying({ error })))).toEqual({
        ok: false,
        reason: 'unavailable',
      });
    }
  });

  it('un permiso negado, una respuesta que no cuadra o la red caída son una falla, sin lanzar', async () => {
    expect(await readNewStudents(cloudWith(replying({ error: { code: '42501' } })))).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await readNewStudents(cloudWith(replying({ data: { ...reply, month: -1 } })))).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(
      await readNewStudents(
        cloudWith(replying({ data: { ...reply, latest: [{ user_id: 'x' }] } })),
      ),
    ).toEqual({ ok: false, reason: 'failed' });
    const thrown = vi.fn().mockRejectedValue(new Error('sin red'));
    expect(await readNewStudents(cloudWith(thrown))).toEqual({ ok: false, reason: 'failed' });
  });
});
