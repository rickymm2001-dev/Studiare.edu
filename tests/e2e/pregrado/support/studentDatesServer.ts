// Servidor simulado de las fechas importantes del alumno para las pruebas de punta a punta
// (20270205000001_student_dates.sql). Guarda las fechas por cuenta y contesta al instructor con las mismas reglas que la
// base, sin privadas, solo de sus materias y solo de alumnos con acceso vigente a ellas. Que la base de verdad las cumpla
// lo prueba supabase/tests/student_dates_test.sql. Se instala después del servidor de cursos y del de contenido
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Request } from '@playwright/test';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import type { StudentDateKind } from '@/data/schemas/studentDates';
import type { FakeSupabaseServer } from '../../support/fakeSupabase';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';
import type { CourseServer, Grant } from './courseServer';

export interface FakeStudentDate {
  id: string;
  email: string;
  kind: StudentDateKind;
  subjectId: string | null;
  day: string;
  note: string;
  isPrivate: boolean;
}

export interface StudentDatesServer {
  dates: FakeStudentDate[];
  /** El nombre completo que cada cuenta tiene guardado, por correo. Quien no está aquí sale con su alias */
  fullNames: Record<string, string>;
  /** Desde cuándo aceptó cada cuenta que el instructor vea su nombre completo, por correo */
  consents: Record<string, string>;
  /** Las materias de quien entra como instructor */
  instructorSubjects: string[];
  /** Lo que se le ha contestado al instructor, para revisar que no viaja nada de más */
  instructorReplies: Record<string, unknown>[][];
}

const NAMES = new Set([
  'my_student_dates',
  'my_student_dates_consent',
  'withdraw_student_dates_consent',
  'save_student_date',
  'delete_student_date',
  'instr_student_dates',
]);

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
    const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    const mine = () => server.dates.filter((date) => date.email === email);

    switch (name) {
      case 'my_student_dates':
        await json(
          mine()
            .sort((a, b) => a.day.localeCompare(b.day))
            .map((date) => ({
              id: date.id,
              kind: date.kind,
              subject_id: date.subjectId,
              subject_title: titleOf(date.subjectId),
              day: date.day,
              note: date.note,
              is_private: date.isPrivate,
            })),
        );
        return;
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
        if (!args.p_private && args.p_subject !== null && !noticeAccepted(email)) {
          await fail('22023', 'notice_required', 400);
          return;
        }
        const alreadySeen = old && !old.isPrivate && old.subjectId === args.p_subject;
        if (!args.p_private && args.p_subject !== null && !server.consents[email] && !alreadySeen) {
          if (args.p_accept_name !== true) {
            await fail('22023', 'consent_required', 400);
            return;
          }
          server.consents[email] = new Date().toISOString();
        }
        const row: FakeStudentDate = {
          id: old?.id ?? randomUUID(),
          email,
          kind: args.p_kind as StudentDateKind,
          subjectId: args.p_subject as string | null,
          day: String(args.p_day),
          note: String(args.p_note),
          isPrivate: args.p_private,
        };
        server.dates = [...server.dates.filter((date) => date !== old), row];
        await json(row.id);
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
