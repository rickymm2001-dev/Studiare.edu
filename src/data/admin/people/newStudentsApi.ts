// Los alumnos nuevos de Inicio de Administración (migración 20270209000003_admin_closing.sql). La base cuenta las cuentas
// de alumno creadas en 7 y en 30 días sin las que se cargaron del sitio anterior, y dice aparte cuántas de esas hay. Pide
// sesión, rol admin y dispositivo activo por dentro. Mientras el servidor no tenga la función la respuesta es unavailable
// y Inicio cuenta como antes, con la página de Personas. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { isMissingFunction } from '@/data/catalog/rpcError';
import { DbTimestampSchema } from '@/data/schemas/catalog';

export const NEW_STUDENTS_RPC = 'admin_new_students';

export interface NewStudentsCount {
  /** Cuentas de alumno creadas en los últimos 7 días, sin las migradas */
  week: number;
  /** Lo mismo en 30 días */
  month: number;
  /** Las cuentas cargadas del sitio anterior que se crearon en esas ventanas. No son alumnos nuevos */
  weekMigrated: number;
  monthMigrated: number;
  /** Las tres más recientes de 30 días, sin las migradas */
  latest: { id: string; name: string | null; createdAt: string }[];
}

export type NewStudentsRead =
  { ok: true; value: NewStudentsCount } | { ok: false; reason: 'unavailable' | 'failed' };

const count = z.number().int().nonnegative();

const ReplySchema = z.object({
  week: count,
  month: count,
  week_migrated: count,
  month_migrated: count,
  latest: z.array(
    z.object({ user_id: z.uuid(), name: z.string().nullable(), created_at: DbTimestampSchema }),
  ),
});

export async function readNewStudents(
  cloud: Pick<SupabaseClient, 'rpc'>,
): Promise<NewStudentsRead> {
  try {
    const reply = await cloud.rpc(NEW_STUDENTS_RPC);
    if (reply.error) {
      return { ok: false, reason: isMissingFunction(reply.error) ? 'unavailable' : 'failed' };
    }
    const parsed = ReplySchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const value = parsed.data;
    return {
      ok: true,
      value: {
        week: value.week,
        month: value.month,
        weekMigrated: value.week_migrated,
        monthMigrated: value.month_migrated,
        latest: value.latest.map((row) => ({
          id: row.user_id,
          name: row.name,
          createdAt: row.created_at,
        })),
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
