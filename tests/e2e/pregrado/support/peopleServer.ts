// Servidor simulado de la tabla de personas, sus dispositivos y la ficha del instructor, para las pruebas de punta a
// punta. Contesta las funciones de 20270110000002, 20270110000003 y 20270215000005, las del administrador y las del propio instructor, y
// guarda las fotos en memoria. Todo lo demás sigue al servidor de cursos o al de nube (route.fallback). Los nombres, las
// cédulas y las fechas son inventados y llevan etiqueta de prueba
import type { BrowserContext, Request } from '@playwright/test';
import type { FakeSupabaseServer } from '../../support/fakeSupabase';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';
import { GROUP, uuid } from './courseWorld';

export type FakeReviewState = 'review' | 'approved' | 'hidden';

export interface FakePerson {
  user_id: string;
  alias: string | null;
  full_name: string | null;
  email: string | null;
  university: string | null;
  role: 'student' | 'instructor' | 'physician' | 'admin' | 'owner';
  promoter: boolean;
  courses: number;
  created_at: string;
  /** Falta en las cuentas activas */
  state?: 'active' | 'no_password' | 'suspended';
}

export interface FakePersonDevice {
  id: number;
  label: string | null;
  last_seen_at: string | null;
  removed_at: string | null;
}

export interface FakeInstructorFile {
  /** null si todavía no tiene perfil y solo se le pidió una parte */
  slug: string | null;
  display_name: string;
  tagline: string;
  bio: string;
  photo_path: string | null;
  discipline: string | null;
  license: string | null;
  university: string | null;
  /** Los seis datos opcionales del perfil. Falta en lo sembrado antes de la lámina 7 */
  extras?: Record<string, string>;
  birth_date: string | null;
  courses: string[];
  bio_state: FakeReviewState;
  photo_state: FakeReviewState;
  bio_requested_at: string | null;
  photo_requested_at: string | null;
  published: boolean;
}

export interface PeopleCall {
  name: string;
  args: Record<string, unknown>;
}

export interface PeopleServer {
  calls: PeopleCall[];
  callsTo: (name: string) => PeopleCall[];
  people: FakePerson[];
  /** Suma a la tabla una cuenta creada en el servidor de nube, con lo que la prueba quiera decir de ella */
  know: (email: string, extra?: Partial<Omit<FakePerson, 'user_id' | 'email'>>) => FakePerson;
  /** Los dispositivos por cuenta, también los dados de baja */
  devices: Map<string, FakePersonDevice[]>;
  /** Las fichas de instructor por cuenta */
  files: Map<string, FakeInstructorFile>;
  /** Las fotos que se subieron, por ruta */
  photos: Map<string, Buffer>;
  /** Lo que se le pidió a cada instructor, en orden */
  requests: { userId: string; part: 'bio' | 'photo' }[];
  /** Contesta que esa función no existe, como una base a la que le falta su migración */
  forget: (name: string) => void;
}

const id = (n: number) => `70000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Cuentas de relleno. Los correos son de un dominio que no existe */
export const TEST_PEOPLE: readonly FakePerson[] = [
  {
    user_id: id(1),
    alias: 'Profesora Prueba',
    full_name: 'Profesora de Prueba Uno',
    email: 'profesora@prueba.invalid',
    university: 'Universidad de Prueba',
    role: 'instructor',
    promoter: false,
    courses: 1,
    created_at: '2026-11-02T10:00:00+00:00',
  },
  {
    user_id: id(2),
    alias: 'Alumno Prueba',
    full_name: 'Alumno de Prueba Dos',
    email: 'alumno.dos@prueba.invalid',
    university: 'Universidad de Prueba',
    role: 'student',
    promoter: false,
    courses: 2,
    created_at: '2026-11-20T10:00:00+00:00',
  },
  {
    user_id: id(3),
    alias: 'Promotora Prueba',
    full_name: null,
    email: 'promotora@prueba.invalid',
    university: null,
    role: 'student',
    promoter: true,
    courses: 0,
    created_at: '2026-11-10T10:00:00+00:00',
  },
];

/** La ficha con que empieza TEST_PEOPLE[0]. Publicada, con la semblanza en revisión y sin foto */
export const TEST_INSTRUCTOR_FILE: FakeInstructorFile = {
  slug: 'profesora-de-prueba',
  display_name: 'Profesora de prueba',
  tagline: 'Da una materia de prueba',
  bio: 'Semblanza de relleno, solo de prueba.',
  photo_path: null,
  discipline: 'Fisiología de prueba',
  license: '00000001',
  university: 'Universidad de Prueba',
  birth_date: '1980-01-01',
  courses: ['Materia de prueba Uno'],
  bio_state: 'review',
  photo_state: 'review',
  bio_requested_at: null,
  photo_requested_at: null,
  published: true,
};

const ADMIN_NAMES = new Set([
  'admin_list_people',
  'admin_list_people_state',
  'admin_people_counts',
  'admin_user_devices',
  'admin_release_device',
  'admin_instructor_file',
  'admin_save_instructor_file',
  'admin_save_instructor_extras',
  'admin_begin_instructor_photo',
  'admin_set_instructor_photo',
  'admin_review_instructor_part',
  'admin_request_instructor_part',
  'admin_publish_instructor_profile',
]);
const OWN_NAMES = new Set([
  'my_instructor_file',
  'save_my_instructor_file',
  'save_my_instructor_extras',
  'begin_my_instructor_photo',
  'set_my_instructor_photo',
]);

const PHOTO_OBJECT =
  /^\/storage\/v1\/object\/(public\/)?instructor-photos\/([0-9a-f-]{36}\/photo\.jpg)$/;
/** Los dos del mundo de prueba (courseWorld.ts), en su orden */
const COURSE_TITLES = ['Materia de prueba Uno', 'Materia de prueba Dos'];
const ROLE_ORDER = ['owner', 'admin', 'physician', 'instructor', 'student'];
/** Quienes administran también pueden dar cursos, sin cambiar de rol */
const TEACHES: ReadonlySet<string> = new Set(['instructor', 'admin', 'owner']);
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const cors = (request: Request): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  vary: 'origin',
});

/** Un rechazo de la base, con su pista */
class Refusal extends Error {
  readonly hint: string | null;
  constructor(message: string, hint: string | null = null) {
    super(message);
    this.hint = hint;
  }
}

/** El correo del token. El servidor de nube ya revisó que la sesión exista */
function emailOf(request: Request): string {
  const part = (request.headers().authorization ?? '').replace(/^Bearer\s+/i, '').split('.')[1];
  if (!part) return '';
  try {
    const payload = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as {
      email?: string;
    };
    return payload.email ?? '';
  } catch {
    return '';
  }
}

/** Como people_fold, sin acentos ni mayúsculas */
const fold = (value: string | null) =>
  (value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const orNull = (value: unknown) => (text(value) === '' ? null : text(value));

/** El JPEG de una subida. El cliente lo manda en un formulario, así que se corta en la firma del archivo */
function jpegOf(request: Request): Buffer | null {
  const body = request.postDataBuffer();
  if (!body) return null;
  const start = body.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  const end = body.lastIndexOf(Buffer.from([0xff, 0xd9]));
  return start >= 0 && end > start ? body.subarray(start, end + 2) : null;
}

/** Se instala después del servidor de cursos. Playwright atiende primero la última ruta registrada */
export async function installPeopleServer(
  context: BrowserContext,
  cloud: FakeSupabaseServer,
): Promise<PeopleServer> {
  const calls: PeopleCall[] = [];
  const people: FakePerson[] = TEST_PEOPLE.map((row) => ({ ...row }));
  const devices: PeopleServer['devices'] = new Map([
    [
      id(2),
      [
        {
          id: 71,
          label: 'Chrome en Windows (prueba)',
          last_seen_at: '2026-12-10T12:00:00+00:00',
          removed_at: null,
        },
        {
          id: 72,
          label: 'Safari en iOS (prueba)',
          last_seen_at: '2026-12-12T12:00:00+00:00',
          removed_at: null,
        },
      ],
    ],
  ]);
  const files: PeopleServer['files'] = new Map([
    [id(1), { ...TEST_INSTRUCTOR_FILE, courses: [...TEST_INSTRUCTOR_FILE.courses] }],
  ]);
  const photos: PeopleServer['photos'] = new Map();
  const requests: PeopleServer['requests'] = [];
  const forgotten = new Set<string>();
  /** La ruta que la base dio al empezar una foto, por cuenta */
  const started = new Map<string, string>();

  const personOf = (userId: unknown) => people.find((row) => row.user_id === userId);

  const know: PeopleServer['know'] = (email, extra = {}) => {
    const user = cloud.userByEmail(email);
    if (!user) throw new Error(`No hay una cuenta con el correo ${email}`);
    const row: FakePerson = {
      user_id: user.id,
      alias: user.alias,
      full_name: null,
      email: user.email,
      university: null,
      role: user.role,
      promoter: false,
      courses: 0,
      created_at: user.createdAt,
      ...extra,
    };
    const at = people.findIndex((one) => one.user_id === user.id);
    if (at >= 0) people[at] = row;
    else people.push(row);
    return row;
  };

  const fileJson = (userId: string, alias: string | null, since: string) => {
    const file = files.get(userId);
    return file
      ? {
          user_id: userId,
          ...file,
          display_name: file.display_name || (alias ?? ''),
          member_since: since,
        }
      : null;
  };
  const blank = (): FakeInstructorFile => ({
    slug: null,
    display_name: '',
    tagline: '',
    bio: '',
    photo_path: null,
    discipline: null,
    license: null,
    university: null,
    birth_date: null,
    courses: [],
    bio_state: 'review',
    photo_state: 'review',
    bio_requested_at: null,
    photo_requested_at: null,
    published: false,
  });

  /** Lo que escribe un administrador queda autorizado y lo del instructor espera revisión */
  const write = (userId: string, args: Record<string, unknown>, approve: boolean) => {
    const before = files.get(userId) ?? blank();
    const name = text(args.p_display_name);
    if (name.length < 2) throw new Refusal('El nombre lleva de 2 a 80 letras', 'invalid_name');
    const license = text(args.p_license).replace(/[\s.-]/g, '');
    if (license !== '' && !/^[0-9]{5,10}$/.test(license)) {
      throw new Refusal('La cédula lleva solo números, de 5 a 10', 'invalid_license');
    }
    const slug = orNull(args.p_slug) ?? before.slug ?? fold(name).replace(/[^a-z0-9]+/g, '-');
    if (!SLUG.test(slug)) throw new Refusal('Esa dirección no vale', 'invalid_slug');
    const taken = [...files].some(([other, file]) => other !== userId && file.slug === slug);
    if (taken) throw new Refusal('Esa dirección ya la usa otro perfil', 'slug_taken');
    const next = {
      slug,
      display_name: name,
      tagline: text(args.p_tagline),
      bio: text(args.p_bio),
      discipline: orNull(args.p_discipline),
      license: license === '' ? null : license,
      university: orNull(args.p_university),
    };
    // La fecha de nacimiento no es pública, así que cambiarla sola no manda a revisión
    const changed =
      before.slug === null ||
      Object.entries(next).some(([key, value]) => before[key as keyof typeof next] !== value);
    const bioState = approve ? 'approved' : changed ? 'review' : before.bio_state;
    files.set(userId, {
      ...before,
      ...next,
      birth_date: orNull(args.p_birth_date),
      bio_state: bioState,
      bio_requested_at: null,
    });
    return bioState;
  };

  // Los seis datos del perfil. Como en la base, cambiarlos manda la semblanza a revisión y el admin los autoriza
  const writeExtras = (userId: string, extras: unknown, approve: boolean) => {
    const before = files.get(userId);
    if (before?.slug == null)
      throw new Refusal('Guarda primero los datos de tu perfil', 'no_profile');
    const next = typeof extras === 'object' && extras !== null ? extras : {};
    const bioState = approve ? 'approved' : 'review';
    files.set(userId, { ...before, extras: next as Record<string, string>, bio_state: bioState });
    return bioState;
  };

  const profileOf = (userId: string) => {
    const file = files.get(userId);
    if (file?.slug == null) throw new Refusal('Ese perfil no existe', 'no_profile');
    return file;
  };
  const beginPhoto = (userId: string) => {
    profileOf(userId);
    const path = `${crypto.randomUUID()}/photo.jpg`;
    started.set(userId, path);
    return path;
  };
  const setPhoto = (userId: string, present: boolean, approve: boolean) => {
    const file = profileOf(userId);
    const path = started.get(userId);
    if (present && (path === undefined || !photos.has(path))) {
      throw new Refusal('La foto no llegó', 'photo_missing');
    }
    file.photo_path = present ? (path ?? null) : null;
    file.photo_state = present && approve ? 'approved' : 'review';
    // Quitar la foto no cumple lo que se pidió
    if (present) file.photo_requested_at = null;
    return file.photo_state;
  };

  /** La ficha es de cuentas que pueden dar cursos, que son los instructores y quienes administran */
  const instructorOf = (userId: unknown): FakePerson => {
    const row = personOf(userId);
    if (!row || !TEACHES.has(row.role)) {
      throw new Refusal('Esa cuenta no es de un instructor', 'not_instructor');
    }
    return row;
  };

  // Los cursos por su nombre. La tabla solo guarda cuántos ve cada quien, así que se toman los primeros de prueba
  const courseOf = (title: string) => ({
    id: uuid(GROUP.subject, Math.max(COURSE_TITLES.indexOf(title), 0) + 1),
    slug: fold(title).replace(/[^a-z0-9]+/g, '-'),
    title,
  });
  const detailOf = (row: FakePerson) => {
    const taught = TEACHES.has(row.role) ? (files.get(row.user_id)?.courses ?? []) : [];
    const allCourses = row.role === 'admin' || row.role === 'owner';
    return {
      state: row.state ?? 'active',
      all_courses: allCourses,
      course_list: allCourses ? [] : COURSE_TITLES.slice(0, row.courses).map(courseOf),
      teaches: taught.map((title) => ({ ...courseOf(title), status: 'published' })),
      teaches_total: taught.length,
    };
  };
  /** La página de la tabla. Con extra, cada renglón lleva además lo suyo */
  const pageOf = (
    args: Record<string, unknown>,
    filter: string,
    keep: (row: FakePerson) => boolean = () => true,
    extra: (row: FakePerson) => object = () => ({}),
  ) => {
    const query = fold(text(args.p_query));
    const found = people
      .filter(keep)
      .filter(
        (row) =>
          filter === 'all' ||
          (filter === 'promoter' && row.promoter) ||
          (filter === 'admin' && (row.role === 'admin' || row.role === 'owner')) ||
          (filter === 'instructor' && TEACHES.has(row.role) && files.has(row.user_id)) ||
          row.role === filter,
      )
      .filter((row) =>
        [row.alias, row.full_name, row.email].some((value) => fold(value).includes(query)),
      )
      .sort(
        (a, b) =>
          ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
          b.created_at.localeCompare(a.created_at),
      );
    const offset = Number(args.p_offset ?? 0);
    return found
      .slice(offset, offset + Number(args.p_limit ?? 25))
      .map(({ state: _, ...row }) => ({ ...row, ...extra(row), total: found.length }));
  };

  const admin: Record<string, (args: Record<string, unknown>) => unknown> = {
    admin_list_people: (args) => pageOf(args, text(args.p_filter) || 'all'),
    admin_list_people_state: (args) => {
      const state = text(args.p_state) || 'all';
      const subject = text(args.p_subject);
      return pageOf(
        args,
        text(args.p_role) || 'all',
        (row) => {
          const detail = detailOf(row);
          return (
            (state === 'all' || detail.state === state) &&
            (subject === '' ||
              detail.all_courses ||
              [...detail.course_list, ...detail.teaches].some((course) => course.id === subject))
          );
        },
        detailOf,
      );
    },
    admin_people_counts: () => ({
      active_students: people.filter((row) => row.role === 'student' && row.courses > 0).length,
      active_instructors: people.filter(
        (row) => TEACHES.has(row.role) && (files.get(row.user_id)?.courses.length ?? 0) > 0,
      ).length,
      profiles_to_review: people.filter((row) => {
        const file = files.get(row.user_id);
        return (
          TEACHES.has(row.role) &&
          file !== undefined &&
          file.slug !== null &&
          (file.bio_state === 'review' ||
            (file.photo_state === 'review' && file.photo_path !== null))
        );
      }).length,
    }),
    admin_user_devices: (args) =>
      (devices.get(String(args.target)) ?? []).map((row) => ({
        ...row,
        created_at: row.last_seen_at,
        removed_by: null,
      })),
    admin_release_device: (args) => {
      const row = devices.get(String(args.p_user))?.find((one) => one.id === args.p_device);
      if (row?.removed_at !== null) return false;
      row.removed_at = new Date().toISOString();
      return true;
    },
    admin_instructor_file: (args) => {
      const row = instructorOf(args.p_user);
      return fileJson(row.user_id, row.alias, row.created_at);
    },
    admin_save_instructor_file: (args) => write(instructorOf(args.p_user).user_id, args, true),
    admin_save_instructor_extras: (args) =>
      writeExtras(instructorOf(args.p_user).user_id, args.p_extras, true),
    admin_begin_instructor_photo: (args) => beginPhoto(instructorOf(args.p_user).user_id),
    admin_set_instructor_photo: (args) =>
      setPhoto(instructorOf(args.p_user).user_id, args.p_present === true, true),
    admin_review_instructor_part: (args) => {
      const file = profileOf(instructorOf(args.p_user).user_id);
      const state = args.p_state === 'hidden' ? 'hidden' : 'approved';
      const key = args.p_part === 'photo' ? 'photo_state' : 'bio_state';
      const changed = file[key] !== state;
      file[key] = state;
      return changed;
    },
    admin_request_instructor_part: (args) => {
      const row = instructorOf(args.p_user);
      const part = args.p_part === 'photo' ? 'photo' : 'bio';
      const file = files.get(row.user_id) ?? blank();
      file[part === 'photo' ? 'photo_requested_at' : 'bio_requested_at'] = new Date().toISOString();
      files.set(row.user_id, file);
      requests.push({ userId: row.user_id, part });
      // Dice si salió un correo, y aquí el envío está apagado
      return false;
    },
    admin_publish_instructor_profile: (args) => {
      const file = profileOf(String(args.p_user));
      const publish = args.p_publish === true;
      const changed = file.published !== publish;
      file.published = publish;
      return changed;
    },
  };

  const own: Record<
    string,
    (args: Record<string, unknown>, me: { id: string; alias: string; createdAt: string }) => unknown
  > = {
    my_instructor_file: (_args, me) => fileJson(me.id, me.alias, me.createdAt),
    save_my_instructor_file: (args, me) => write(me.id, args, false),
    save_my_instructor_extras: (args, me) => writeExtras(me.id, args.p_extras, false),
    begin_my_instructor_photo: (_args, me) => beginPhoto(me.id),
    set_my_instructor_photo: (args, me) => {
      const state = setPhoto(me.id, args.p_present === true, false);
      const file = profileOf(me.id);
      return file.published && (file.photo_path === null || state === 'approved');
    },
  };

  await context.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/*`, async (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    const args = (request.method() === 'POST' ? (request.postDataJSON() ?? {}) : {}) as Record<
      string,
      unknown
    >;
    // admin_release_device con solo target es la de siempre, que libera la cuenta completa
    const isOther = name === 'admin_release_device' && !('p_device' in args);
    // El rol y la promoción los guardan otros servidores. Aquí solo se anota lo que la tabla enseña
    const isAdminCall = ['admin', 'owner'].includes(
      cloud.userByEmail(emailOf(request))?.role ?? '',
    );
    const row = isAdminCall ? personOf(args.p_user ?? args.target) : undefined;
    if (row && name === 'admin_set_instructor_role') {
      row.role = args.p_enabled === true ? 'instructor' : 'student';
    }
    if (row && name === 'set_user_role') row.role = args.new_role as FakePerson['role'];
    if (row && name === 'admin_set_promoter') row.promoter = true;
    if (row && name === 'admin_revoke_promoter') row.promoter = false;
    if (
      request.method() !== 'POST' ||
      isOther ||
      (!ADMIN_NAMES.has(name) && !OWN_NAMES.has(name))
    ) {
      await route.fallback();
      return;
    }
    calls.push({ name, args });
    const headers = { ...cors(request), 'content-type': 'application/json' };
    if (forgotten.has(name)) {
      await route.fulfill({
        status: 404,
        headers,
        body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function' }),
      });
      return;
    }
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, headers, body: JSON.stringify(body) });
    const refuse = (code: string, message: string, hint: string | null, status: number) =>
      json({ code, message, details: null, hint }, status);

    const me = cloud.userByEmail(emailOf(request));
    const isAdmin = me?.role === 'admin' || me?.role === 'owner';
    if (!me || (ADMIN_NAMES.has(name) ? !isAdmin : !isAdmin && me.role !== 'instructor')) {
      await refuse('42501', 'personas simuladas', null, 403);
      return;
    }
    try {
      await json((ADMIN_NAMES.has(name) ? admin[name]?.(args) : own[name]?.(args, me)) ?? null);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      await refuse('22023', error.message, error.hint, 400);
    }
  });

  await context.route(`${FAKE_SUPABASE_URL}/storage/v1/object/**`, async (route) => {
    const request = route.request();
    const match = PHOTO_OBJECT.exec(new URL(request.url()).pathname);
    const path = match?.[2];
    const method = request.method();
    const isRead = method === 'GET' && match?.[1] !== undefined;
    const isWrite = (method === 'POST' || method === 'PUT') && match?.[1] === undefined;
    if (path === undefined || (!isRead && !isWrite)) {
      await route.fallback();
      return;
    }
    const headers = cors(request);
    if (isRead) {
      const file = photos.get(path);
      await (file
        ? route.fulfill({ status: 200, headers, contentType: 'image/jpeg', body: file })
        : route.fulfill({ status: 404, headers, body: '' }));
      return;
    }
    // Solo se puede escribir en la ruta que la base acaba de dar
    const file = [...started.values()].includes(path) ? jpegOf(request) : null;
    if (file) photos.set(path, file);
    await route.fulfill({
      status: file ? 200 : 403,
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(
        file
          ? { Id: crypto.randomUUID(), Key: `instructor-photos/${path}` }
          : { statusCode: '403', error: 'Unauthorized', message: 'Esa ruta no es tuya' },
      ),
    });
  });

  return {
    calls,
    callsTo: (name) => calls.filter((call) => call.name === name),
    people,
    know,
    devices,
    files,
    photos,
    requests,
    forget: (name) => {
      forgotten.add(name);
    },
  };
}
