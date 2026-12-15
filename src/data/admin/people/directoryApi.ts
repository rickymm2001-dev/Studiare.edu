// La tabla de personas del admin (migración 20270110000002_people_directory.sql). Cada llamada es una función de la base
// que pide sesión, rol admin o dueño y dispositivo activo por dentro. El nombre completo, la universidad y el correo
// solo llegan al admin, no se guardan en el navegador ni se mandan a ninguna parte. Lo buscado viaja en el cuerpo de la
// petición, nunca en la dirección. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import type { DirectoryApi, DirectoryCounts, DirectoryPage, PersonDevice } from './directoryTypes';
import { callPeople, withPeopleCloud } from './peopleRpc';

/** El tope de la base */
export const DIRECTORY_PAGE_MAX = 100;

const RowSchema = z.object({
  user_id: z.uuid(),
  alias: z.string().nullable(),
  full_name: z.string().nullable(),
  email: z.string().nullable(),
  university: z.string().nullable(),
  role: z.string(),
  promoter: z.boolean(),
  courses: z.number().int().nonnegative(),
  created_at: DbTimestampSchema,
  total: z.number().int().nonnegative(),
});

const CountsSchema = z.object({
  active_students: z.number().int().nonnegative(),
  active_instructors: z.number().int().nonnegative(),
  profiles_to_review: z.number().int().nonnegative(),
});

const DeviceSchema = z.object({
  id: z.union([z.number().int(), z.string()]),
  label: z.string().nullable(),
  last_seen_at: DbTimestampSchema.nullable(),
  removed_at: DbTimestampSchema.nullable(),
});

/** Con una página más allá del final la base no da filas, así que el total sale en 0 */
function readPage(data: unknown): DirectoryPage | undefined {
  const parsed = z.array(RowSchema).safeParse(data ?? []);
  if (!parsed.success) return undefined;
  return {
    total: parsed.data[0]?.total ?? 0,
    rows: parsed.data.map((row) => ({
      userId: row.user_id,
      alias: row.alias,
      fullName: row.full_name,
      email: row.email,
      university: row.university,
      role: row.role,
      promoter: row.promoter,
      courses: row.courses,
      createdAt: row.created_at,
    })),
  };
}

function readCounts(data: unknown): DirectoryCounts | undefined {
  const parsed = CountsSchema.safeParse(data);
  if (!parsed.success) return undefined;
  return {
    activeStudents: parsed.data.active_students,
    activeInstructors: parsed.data.active_instructors,
    profilesToReview: parsed.data.profiles_to_review,
  };
}

const timeOf = (device: PersonDevice) =>
  device.lastSeenAt === null ? 0 : Date.parse(device.lastSeenAt);

function readDevices(data: unknown): PersonDevice[] | undefined {
  const parsed = z.array(DeviceSchema).safeParse(data ?? []);
  if (!parsed.success) return undefined;
  return parsed.data
    .filter((row) => row.removed_at === null)
    .map((row) => ({ id: String(row.id), label: row.label, lastSeenAt: row.last_seen_at }))
    .sort((a, b) => timeOf(b) - timeOf(a));
}

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createDirectoryApi(getCloud: () => Promise<SupabaseClient | null>): DirectoryApi {
  return {
    list: ({ query, filter, page, pageSize }) =>
      withPeopleCloud(getCloud, (cloud) => {
        const limit = Math.min(Math.max(Math.trunc(pageSize), 1), DIRECTORY_PAGE_MAX);
        const text = query.trim();
        return callPeople(
          cloud,
          'admin_list_people',
          {
            p_query: text === '' ? null : text,
            p_filter: filter,
            p_limit: limit,
            p_offset: Math.max(Math.trunc(page), 0) * limit,
          },
          readPage,
        );
      }),
    counts: () =>
      withPeopleCloud(getCloud, (cloud) =>
        callPeople(cloud, 'admin_people_counts', undefined, readCounts),
      ),
    devices: (userId) =>
      withPeopleCloud(getCloud, (cloud) =>
        callPeople(cloud, 'admin_user_devices', { target: userId }, readDevices),
      ),
    // La base contesta false si ese dispositivo ya estaba dado de baja, que para la pantalla es lo mismo
    releaseDevice: (userId, deviceId) =>
      withPeopleCloud(getCloud, async (cloud) =>
        /^[0-9]{1,15}$/.test(deviceId)
          ? callPeople(
              cloud,
              'admin_release_device',
              { p_user: userId, p_device: Number(deviceId) },
              () => true as const,
            )
          : { ok: false, reason: 'invalid' },
      ),
  };
}
