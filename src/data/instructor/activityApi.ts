// La actividad por semana de los cursos del instructor, para la gráfica de su Resumen. Sale de instr_weekly_activity
// (migración 20270215000002_instructor_activity.sql), que pide sesión, rol instructor o admin y dispositivo activo por
// dentro y solo entrega conteos, sin el nombre ni el alias de nadie. Si el servidor todavía no tiene la función, la falla
// lleva el hint server_update_needed y la tarjeta no sale. Nada lanza
import { z } from 'zod';
import { isMissingFunction } from '@/data/catalog/rpcError';
import { loadCloud } from '@/data/cloud/client';
import {
  SERVER_UPDATE_NEEDED,
  type InstructorCloud,
  type InstructorFailure,
  type InstructorResult,
} from './instructorApi';

/** Las semanas que pide la gráfica, contando la que corre */
export const ACTIVITY_WEEKS = 14;

/** Las semanas van de lunes a domingo, de la más vieja a la que corre, y no falta ninguna */
export interface WeeklyActivity {
  /** Los alumnos distintos que pide la base en todo el periodo para decir cuántos estudiaron */
  minStudents: number;
  /** Con menos alumnos que minStudents en todo el periodo, active llega en null */
  calibrating: boolean;
  weeks: readonly {
    /** El lunes, AAAA-MM-DD */
    weekStart: string;
    /** Alumnos distintos. null no es un cero, es que todavía no se dice */
    active: number | null;
    /** Órdenes pagadas, una por producto. Una devuelta se resta de la semana en que se pagó */
    orders: number;
  }[];
}

const Count = z.number().int().nonnegative();

const ActivitySchema = z.object({
  min_students: Count,
  calibrating: z.boolean(),
  weeks: z.array(z.object({ week_start: z.iso.date(), active: Count.nullable(), orders: Count })),
});

const REASONS: Readonly<Record<string, InstructorFailure>> = {
  '42501': 'not_instructor',
  '28000': 'no_session',
};

/** La actividad de todos los cursos de quien llama */
export async function readWeeklyActivity(
  cloud: Pick<InstructorCloud, 'rpc'>,
): Promise<InstructorResult<WeeklyActivity>> {
  try {
    // p_subject va en null a propósito. Sin mandarlo sería undefined y PostgREST buscaría otra función
    const reply = await cloud.rpc('instr_weekly_activity', {
      p_subject: null,
      p_weeks: ACTIVITY_WEEKS,
    });
    if (reply.error) {
      if (isMissingFunction(reply.error))
        return { ok: false, reason: 'unknown', hint: SERVER_UPDATE_NEEDED };
      const { code } = reply.error;
      // Sin código es que la petición ni llegó al servidor
      return { ok: false, reason: code ? (REASONS[code] ?? 'unknown') : 'network' };
    }
    const parsed = ActivitySchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'unknown' };
    const { min_students: minStudents, calibrating, weeks } = parsed.data;
    return {
      ok: true,
      value: {
        minStudents,
        calibrating,
        weeks: weeks.map(({ week_start: weekStart, active, orders }) => ({
          weekStart,
          active,
          orders,
        })),
      },
    };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Con el cliente de la nube. Sin la nube configurada da network, como el resto del panel */
export async function loadWeeklyActivity(
  getCloud: () => Promise<Pick<InstructorCloud, 'rpc'> | null> = loadCloud,
): Promise<InstructorResult<WeeklyActivity>> {
  const cloud = await getCloud().catch(() => null);
  return cloud ? readWeeklyActivity(cloud) : { ok: false, reason: 'network' };
}
