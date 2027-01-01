// Servidor simulado de las fechas importantes del alumno para las pruebas de punta a punta
// (20270205000001_student_dates.sql y 20270215000001_calendar_dates.sql). Guarda las fechas por cuenta y contesta al
// instructor con las mismas reglas que la base, solo exámenes, sin privadas, solo de sus materias y solo de alumnos con
// acceso vigente a ellas. Que la base de verdad las cumpla lo prueban supabase/tests/student_dates_test.sql y las pruebas del
// calendario nuevo. Con details en false se porta como la base de antes. Se instala después del servidor de cursos y del de
// contenido
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Request } from '@playwright/test';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { isExamKind, type CalendarDateKind, type DateColor } from '@/data/schemas/studentDates';
import type { FakeSupabaseServer } from '../../support/fakeSupabase';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';
import type { CourseServer, Grant } from './courseServer';

export interface FakeStudentDate {
  id: string;
  email: string;
  kind: CalendarDateKind;
  subjectId: string | null;
  day: string;
  note: string;
  isPrivate: boolean;
  /** Lo que solo guarda el calendario nuevo. Sin ponerlo va vacío, como en una fecha de antes */
  title?: string;
  /** HH:MM o HH:MM:SS */
  startsAt?: string | null;
  endsAt?: string | null;
  color?: DateColor | null;
  doneAt?: string | null;
}

export interface StudentDatesServer {
  dates: FakeStudentDate[];
  /** La base ya tiene las funciones del calendario nuevo. En false contesta que no existen, como la de antes */
  details: boolean;
  /** El nombre de cada función de fechas que se ha llamado, en orden. Estas no pasan por rpcCalls de la nube simulada */
  calls: string[];
  /** El nombre completo que cada cuenta tiene guardado, por correo. Quien no está aquí sale con su alias */
  fullNames: Record<string, string>;
  /** Desde cuándo aceptó cada cuenta que el instructor vea su nombre completo, por correo */
  consents: Record<string, string>;
  /** Las materias de quien entra como instructor */
  instructorSubjects: string[];
  /** Lo que se le ha contestado al instructor, para revisar que no viaja nada de más */
  instructorReplies: Record<string, unknown>[][];
}

/** Las de 20270215000001_calendar_dates.sql */
const NEW_NAMES = new Set([
  'my_calendar_dates',
  'my_calendar_dates_export',
  'save_calendar_date',
  'set_calendar_date_done',
]);
const NAMES = new Set([
  ...NEW_NAMES,
  'my_student_dates',
  'my_student_dates_consent',
  'withdraw_student_dates_consent',
  'save_student_date',
  'delete_student_date',
  'instr_student_dates',
]);

/** La base guarda las horas con segundos */
const withSeconds = (time: string | null | undefined): string | null =>
  time ? (time.length === 5 ? `${time}:00` : time) : null;

const cors = (request: Request): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  vary: 'origin',
});

function callerOf(request: Request): string | null {
  const token = (request.headers().authorization ?? '').replace(/^Bearer\s+/i, '');
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const payload = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as {
      sub?: string;
    };
    // La llave anónima también es un JWT, pero sin sub
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

export async function installStudentDatesServer(
  context: BrowserContext,
  cloud: FakeSupabaseServer,
  courses: CourseServer,
  /** Las cuentas de la prueba, para saber de quién es cada sesión */
  emails: readonly string[],
): Promise<StudentDatesServer> {
  const server: StudentDatesServer = {
    dates: [],
    details: true,
    calls: [],
    fullNames: {},
    consents: {},
    instructorSubjects: [],
    instructorReplies: [],
  };
  const world = courses.world;
  const titleOf = (id: string | null) =>
    world.subjects.find((subject) => subject.id === id)?.title ?? null;
  const subjectOfGrant = (grant: Grant): string | undefined => {
    if (grant.scope === 'subject') return grant.targetId ?? undefined;
    const lesson = world.lessons.find((row) => row.id === grant.targetId);
    const blockId = grant.scope === 'block' ? grant.targetId : lesson?.blockId;
    return world.blocks.find((row) => row.id === blockId)?.subjectId;
  };
  const hasAccess = (userId: string, subjectId: string) =>
    courses.grants.some(
      (grant) =>
        grant.userId === userId &&
        grant.revokedAt === null &&
        Date.parse(grant.startsAt) <= Date.now() &&
        Date.parse(grant.endsAt) > Date.now() &&
        subjectOfGrant(grant) === subjectId,
    );

  /** La regla de privacy_notice_accepted. Sin el aviso vigente no se guarda una visible y el instructor ve el alias */
  const noticeAccepted = (email: string) =>
    cloud.acceptancesOf(email).some((version) => version >= PRIVACY_NOTICE_VERSION);

  await context.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/*`, async (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    if (name === 'delete_my_data' && request.method() === 'POST') {
      // Borrar mis datos quita también las fechas, y lo demás lo borra la nube simulada
      const caller = callerOf(request);
      server.dates = server.dates.filter((date) => cloud.userByEmail(date.email)?.id !== caller);
      await route.fallback();
      return;
    }
    if (!NAMES.has(name) || request.method() !== 'POST') {
      await route.fallback();
      return;
    }
    server.calls.push(name);
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        headers: { ...cors(request), 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const fail = (code: string, hint: string | null, status: number) =>
      json({ code, message: 'fechas simuladas', details: null, hint }, status);

    const userId = callerOf(request);
    const email = emails.find((item) => cloud.userByEmail(item)?.id === userId);
    if (!userId || !email) {
      await fail('28000', null, 401);
      return;
    }
    if (NEW_NAMES.has(name) && !server.details) {
      await fail('PGRST202', null, 404);
      return;
    }
    const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    const mine = () => server.dates.filter((date) => date.email === email);
    /** Las columnas que ya daba my_student_dates. Lo que no es examen sale como privado aunque la fila diga otra cosa */
    const columns = (date: FakeStudentDate) => ({
      id: date.id,
      kind: date.kind,
      subject_id: date.subjectId,
      subject_title: titleOf(date.subjectId),
      day: date.day,
      note: date.note,
      is_private: date.isPrivate || !isExamKind(date.kind),
    });
    /** Lo que cuidan las dos maneras de guardar. Devuelve el id, o null si ya contestó por qué no se pudo */
    const store = async (
      input: Omit<FakeStudentDate, 'id' | 'email'>,
      old: FakeStudentDate | undefined,
    ): Promise<string | null> => {
      const isPrivate = input.isPrivate || !isExamKind(input.kind);
      if (!isPrivate && !noticeAccepted(email)) {
        await fail('22023', 'notice_required', 400);
        return null;
      }
      const alreadySeen =
        old && isExamKind(old.kind) && !old.isPrivate && old.subjectId === input.subjectId;
      if (!isPrivate && !server.consents[email] && !alreadySeen) {
        if (args.p_accept_name !== true) {
          await fail('22023', 'consent_required', 400);
          return null;
        }
        server.consents[email] = new Date().toISOString();
      }
      const row: FakeStudentDate = { ...input, id: old?.id ?? randomUUID(), email, isPrivate };
      server.dates = [...server.dates.filter((date) => date !== old), row];
      return row.id;
    };

    switch (name) {
      case 'my_student_dates':
        // La página de antes no conoce los pendientes, y la base no se los manda
        await json(
          mine()
            .filter((date) => date.kind !== 'pending')
            .sort((a, b) => a.day.localeCompare(b.day))
            .map(columns),
        );
        return;
      case 'my_calendar_dates':
      case 'my_calendar_dates_export':
        await json(
          mine()
            .sort(
              (a, b) =>
                a.day.localeCompare(b.day) || (a.startsAt ?? '').localeCompare(b.startsAt ?? ''),
            )
            .map((date) => ({
              ...columns(date),
              title: date.title ?? '',
              starts_at_time: withSeconds(date.startsAt),
              ends_at_time: withSeconds(date.endsAt),
              color: date.color ?? null,
              done_at: date.doneAt ?? null,
            })),
        );
        return;
      case 'save_calendar_date': {
        const old = mine().find((date) => date.id === args.p_id);
        if (args.p_id !== null && !old) {
          await fail('42501', 'not_found', 403);
          return;
        }
        const kind = args.p_kind as CalendarDateKind;
        const id = await store(
          {
            kind,
            subjectId: args.p_subject as string | null,
            day: String(args.p_day),
            title: String(args.p_title),
            note: String(args.p_note),
            startsAt: args.p_starts_at as string | null,
            endsAt: args.p_ends_at as string | null,
            color: args.p_color as DateColor | null,
            // Lo hecho se conserva al corregir un pendiente y se pierde si deja de serlo
            doneAt: kind === 'pending' ? (old?.doneAt ?? null) : null,
            isPrivate: args.p_share !== true,
          },
          old,
        );
        if (id !== null) await json(id);
        return;
      }
      case 'set_calendar_date_done': {
        const old = mine().find((date) => date.id === args.p_id);
        if (!old) {
          await fail('42501', 'not_found', 403);
          return;
        }
        if (old.kind !== 'pending') {
          await fail('22023', 'not_pending', 400);
          return;
        }
        const doneAt = args.p_done === true ? (old.doneAt ?? new Date().toISOString()) : null;
        server.dates = server.dates.map((date) => (date === old ? { ...old, doneAt } : date));
        await json(doneAt);
        return;
      }
      case 'my_student_dates_consent':
        await json(server.consents[email] ?? null);
        return;
      case 'withdraw_student_dates_consent':
        server.consents = Object.fromEntries(
          Object.entries(server.consents).filter(([owner]) => owner !== email),
        );
        await json(null);
        return;
      case 'save_student_date': {
        const old = mine().find((date) => date.id === args.p_id);
        if (args.p_id !== null && !old) {
          await fail('42501', 'not_found', 403);
          return;
        }
        if (typeof args.p_private !== 'boolean') {
          await fail('22023', 'invalid_private', 400);
          return;
        }
        // Lo que solo conoce el calendario nuevo se queda como estaba
        const id = await store(
          {
            ...old,
            kind: args.p_kind as CalendarDateKind,
            subjectId: args.p_subject as string | null,
            day: String(args.p_day),
            note: String(args.p_note),
            isPrivate: args.p_private,
          },
          old,
        );
        if (id !== null) await json(id);
        return;
      }
      case 'delete_student_date': {
        const old = mine().find((date) => date.id === args.p_id);
        if (!old) {
          await fail('42501', 'not_found', 403);
          return;
        }
        server.dates = server.dates.filter((date) => date !== old);
        await json(null);
        return;
      }
      default: {
        if (cloud.userByEmail(email)?.role === 'student') {
          await fail('42501', null, 403);
          return;
        }
        const rows = server.dates.flatMap((date) => {
          const owner = cloud.userByEmail(date.email);
          const visible =
            owner !== undefined &&
            !date.isPrivate &&
            isExamKind(date.kind) &&
            date.subjectId !== null &&
            server.instructorSubjects.includes(date.subjectId) &&
            (args.p_subject === null || args.p_subject === date.subjectId) &&
            hasAccess(owner.id, date.subjectId);
          return visible
            ? [
                {
                  student_name:
                    (server.consents[date.email] && noticeAccepted(date.email)
                      ? server.fullNames[date.email]
                      : undefined) ?? owner.alias,
                  subject_id: date.subjectId,
                  subject_title: titleOf(date.subjectId),
                  kind: date.kind,
                  day: date.day,
                  note: date.note,
                },
              ]
            : [];
        });
        server.instructorReplies.push(rows);
        await json(rows);
      }
    }
  });
  return server;
}
