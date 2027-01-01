// La tabla de personas del admin (migraciones 20270110000002_people_directory.sql y
// 20270215000005_people_directory_state.sql, que le suma el estado y el nombre de los cursos). Cada llamada es una función
// de la base que pide sesión, rol admin o dueño y dispositivo activo por dentro. El nombre completo, la universidad y el
// correo solo llegan al admin, no se guardan en el navegador ni se mandan a ninguna parte. Lo buscado viaja en el cuerpo de
// la petición, nunca en la dirección. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { isMissingFunction } from '@/data/catalog/rpcError';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import type { PeopleResult } from './peopleApi';
import type {
  DirectoryApi,
  DirectoryCounts,
  DirectoryPage,
  DirectoryRow,
  PersonDevice,
} from './directoryTypes';
import { callPeople, peopleFailureOf, withPeopleCloud } from './peopleRpc';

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

const CourseSchema = z.object({ id: z.uuid(), slug: z.string(), title: z.string() });

const StateRowSchema = RowSchema.extend({
  state: z.enum(['active', 'no_password', 'suspended']),
  all_courses: z.boolean(),
  course_list: z.array(CourseSchema),
  teaches: z.array(CourseSchema),
  teaches_total: z.number().int().nonnegative(),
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

const personOf = (row: z.infer<typeof RowSchema>): DirectoryRow => ({
  userId: row.user_id,
  alias: row.alias,
  fullName: row.full_name,
  email: row.email,
  university: row.university,
  role: row.role,
  promoter: row.promoter,
  courses: row.courses,
  createdAt: row.created_at,
});

/** Con una página más allá del final la base no da filas, así que el total sale en 0 */
function readPage(data: unknown): DirectoryPage | undefined {
  const parsed = z.array(RowSchema).safeParse(data ?? []);
  if (!parsed.success) return undefined;
  return { total: parsed.data[0]?.total ?? 0, rows: parsed.data.map(personOf) };
}

function readStatePage(data: unknown): DirectoryPage | undefined {
  const parsed = z.array(StateRowSchema).safeParse(data ?? []);
  if (!parsed.success) return undefined;
  return {
    detailed: true,
    total: parsed.data[0]?.total ?? 0,
    rows: parsed.data.map((row) => ({
      ...personOf(row),
      detail: {
        state: row.state,
        allCourses: row.all_courses,
        sees: row.course_list,
        teaches: row.teaches,
        teachesTotal: row.teaches_total,
      },
    })),
  };
}

type DirectoryQuery = Parameters<DirectoryApi['list']>[0];

interface PageArgs {
  p_query: string | null;
  p_limit: number;
  p_offset: number;
}

/**
 * La página con el estado de cada quien. Si la base todavía no tiene esa función, la misma página sin él. Otra falla no se
 * intenta dos veces. Aquí el rol y el estado son dos filtros, y antes las suspendidas eran uno más de la lista de roles
 */
async function listPeople(
  cloud: SupabaseClient,
  { filter, state, subjectId }: Pick<DirectoryQuery, 'filter' | 'state' | 'subjectId'>,
  args: PageArgs,
): Promise<PeopleResult<DirectoryPage>> {
  const reply = await cloud.rpc('admin_list_people_state', {
    ...args,
    p_role: filter === 'suspended' ? 'all' : filter,
    p_state: filter === 'suspended' ? 'suspended' : (state ?? 'all'),
    p_subject: subjectId ?? null,
  });
  if (isMissingFunction(reply.error)) {
    // La de siempre no filtra por estado ni por curso. Mejor decirlo que dar una lista que no es la que se pidió
    if (state !== undefined || subjectId !== undefined) return { ok: false, reason: 'invalid' };
    return callPeople(cloud, 'admin_list_people', { ...args, p_filter: filter }, readPage);
  }
  if (reply.error) return peopleFailureOf(reply.error);
  const page = readStatePage(reply.data);
  return page ? { ok: true, value: page } : { ok: false, reason: 'unknown' };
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
    list: ({ query, page, pageSize, ...filters }) =>
      withPeopleCloud(getCloud, (cloud) => {
        const limit = Math.min(Math.max(Math.trunc(pageSize), 1), DIRECTORY_PAGE_MAX);
        const text = query.trim();
        return listPeople(cloud, filters, {
          p_query: text === '' ? null : text,
          p_limit: limit,
          p_offset: Math.max(Math.trunc(page), 0) * limit,
        });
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
