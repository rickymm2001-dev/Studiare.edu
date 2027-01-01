// La actividad por semana con la función en la base y sin ella. Todos los conteos son inventados
import { describe, expect, it, vi } from 'vitest';
import { loadWeeklyActivity, readWeeklyActivity } from './activityApi';
import { SERVER_UPDATE_NEEDED, type InstructorCloud } from './instructorApi';

function rpcCloud(reply: { data?: unknown; error?: { code?: string } }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as InstructorCloud, rpc };
}

const week = (week_start: string, active: number | null, orders: number) => ({
  week_start,
  active,
  orders,
});

describe('actividad por semana', () => {
  it('pide todos sus cursos con p_subject en null y convierte las semanas', async () => {
    const { cloud, rpc } = rpcCloud({
      data: {
        min_students: 5,
        calibrating: false,
        weeks: [week('2027-01-25', 7, 0), week('2027-02-01', 0, 2)],
      },
    });
    expect(await readWeeklyActivity(cloud)).toEqual({
      ok: true,
      value: {
        minStudents: 5,
        calibrating: false,
        weeks: [
          { weekStart: '2027-01-25', active: 7, orders: 0 },
          { weekStart: '2027-02-01', active: 0, orders: 2 },
        ],
      },
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith('instr_weekly_activity', {
      p_subject: null,
      p_weeks: 14,
    });
  });

  it('mientras calibra, los activos siguen en null y no en cero', async () => {
    const { cloud } = rpcCloud({
      data: { min_students: 5, calibrating: true, weeks: [week('2027-02-01', null, 3)] },
    });
    expect(await readWeeklyActivity(cloud)).toMatchObject({
      ok: true,
      value: { calibrating: true, weeks: [{ active: null, orders: 3 }] },
    });
  });

  it.each(['PGRST202', '42883'])(
    'sin la función en la base (%s) lo dice con su hint',
    async (code) => {
      expect(await readWeeklyActivity(rpcCloud({ error: { code } }).cloud)).toEqual({
        ok: false,
        reason: 'unknown',
        hint: SERVER_UPDATE_NEEDED,
      });
    },
  );

  it.each([
    ['42501', 'not_instructor'],
    ['28000', 'no_session'],
    ['XX000', 'unknown'],
    [undefined, 'network'],
  ])('traduce %s como %s, sin el hint', async (code, reason) => {
    const error = code === undefined ? {} : { code };
    expect(await readWeeklyActivity(rpcCloud({ error }).cloud)).toEqual({ ok: false, reason });
  });

  it('una respuesta con otra forma es unknown', async () => {
    const bad = [
      null,
      [],
      { min_students: 5, calibrating: false },
      { min_students: 5, calibrating: false, weeks: [week('ayer', 1, 0)] },
      { min_students: 5, calibrating: false, weeks: [week('2027-02-01', -1, 0)] },
    ];
    for (const data of bad) {
      expect(await readWeeklyActivity(rpcCloud({ data }).cloud)).toEqual({
        ok: false,
        reason: 'unknown',
      });
    }
  });

  it('nunca lanza, y sin la nube configurada da network', async () => {
    const down = { rpc: vi.fn().mockRejectedValue(new Error('sin red')) };
    const network = { ok: false, reason: 'network' };
    expect(await readWeeklyActivity(down as unknown as InstructorCloud)).toEqual(network);
    expect(await loadWeeklyActivity(() => Promise.resolve(null))).toEqual(network);
    expect(await loadWeeklyActivity(() => Promise.reject(new Error('sin red')))).toEqual(network);
  });
});
