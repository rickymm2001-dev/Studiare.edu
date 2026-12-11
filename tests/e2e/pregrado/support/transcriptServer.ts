// Servidor simulado de la transcripción de clase para las pruebas de punta a punta (docs/TRANSCRIPCION.md). Contesta la
// lectura del alumno, las tres funciones del instructor y, para abrir el editor de clase, instr_get_lesson e
// instr_list_quizzes. Lo demás pasa al servidor de cursos (route.fallback), así que se instala después de él. El acceso
// del alumno se decide con los accesos del servidor de cursos y la misma regla que el video. Todo el texto es de relleno
import type { BrowserContext, Request } from '@playwright/test';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';
import type { CourseServer, Grant } from './courseServer';
import type { WorldLesson } from './courseWorld';

export interface FakeTranscript {
  lessonId: string;
  part: number;
  segments: { start: number; end: number; text: string }[];
  source: 'upload' | 'auto';
  corrected: boolean;
  published: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

export interface TranscriptServer {
  transcripts: FakeTranscript[];
  /** Las llamadas a lesson_transcript, con el usuario que la pidió (null sin sesión) */
  studentCalls: { userId: string | null; lessonId: string; part: number }[];
  /** Contesta como si la base no tuviera las funciones de la transcripción */
  setMissing: (missing: boolean) => void;
}

const NAMES = new Set([
  'lesson_transcript',
  'instructor_lesson_transcript',
  'instructor_save_lesson_transcript',
  'instructor_publish_lesson_transcript',
  'instr_get_lesson',
  'instr_list_quizzes',
]);

/** Una transcripción publicada y sin corregir, de relleno */
export const seedTranscript = (
  lessonId: string,
  patch: Partial<FakeTranscript> = {},
): FakeTranscript => ({
  lessonId,
  part: 1,
  segments: [
    { start: 0, end: 4, text: 'Bienvenidos a esta clase de prueba' },
    { start: 4, end: 9, text: 'El riñón filtra la sangre (texto de relleno)' },
    { start: 9, end: 15, text: 'La nefrona es la unidad funcional (texto de relleno)' },
  ],
  source: 'upload',
  corrected: false,
  published: true,
  publishedAt: '2026-12-10T12:00:00+00:00',
  updatedAt: '2026-12-10T12:00:00+00:00',
  ...patch,
});

const cors = (request: Request): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  vary: 'origin',
});

function subjectOf(request: Request): string | null {
  const token = (request.headers().authorization ?? '').replace(/^Bearer\s+/i, '');
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const payload = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as {
      sub?: string;
      role?: string;
    };
    // La llave anónima también es un JWT, pero sin sub
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

export async function installTranscriptServer(
  context: BrowserContext,
  courses: CourseServer,
  initial: FakeTranscript[] = [],
): Promise<TranscriptServer> {
  const server: TranscriptServer = {
    transcripts: [...initial],
    studentCalls: [],
    setMissing: () => undefined,
  };
  let missing = false;
  server.setMissing = (value) => {
    missing = value;
  };

  const world = courses.world;
  const lessonOf = (id: unknown) => world.lessons.find((lesson) => lesson.id === id);
  const subjectIdOf = (lesson: WorldLesson) =>
    world.blocks.find((block) => block.id === lesson.blockId)?.subjectId;
  const isActive = (grant: Grant) =>
    grant.revokedAt === null &&
    Date.parse(grant.startsAt) <= Date.now() &&
    Date.parse(grant.endsAt) > Date.now();
  const covers = (grant: Grant, lesson: WorldLesson) =>
    grant.scope === 'all_courses' ||
    (grant.scope === 'lesson' && grant.targetId === lesson.id) ||
    (grant.scope === 'block' && grant.targetId === lesson.blockId) ||
    (grant.scope === 'subject' && grant.targetId === subjectIdOf(lesson));
  // La misma regla que el video. La clase de muestra la ve cualquiera con sesión
  const hasAccess = (userId: string, lesson: WorldLesson) =>
    lesson.isFreeSample ||
    courses.grants.some(
      (grant) => grant.userId === userId && isActive(grant) && covers(grant, lesson),
    );
  const find = (lessonId: unknown, part: unknown) =>
    server.transcripts.find((row) => row.lessonId === lessonId && row.part === part);

  await context.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/*`, async (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    if (!NAMES.has(name) || request.method() !== 'POST') {
      await route.fallback();
      return;
    }
    const headers = { ...cors(request), 'content-type': 'application/json' };
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, headers, body: JSON.stringify(body) });
    const fail = (code: string, hint: string | null, status = 400) =>
      json({ code, message: 'transcripción simulada', details: null, hint }, status);
    const userId = subjectOf(request);
    const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;

    if (missing && name !== 'instr_get_lesson' && name !== 'instr_list_quizzes') {
      await json({ code: 'PGRST202', message: 'Could not find the function' }, 404);
      return;
    }

    switch (name) {
      case 'lesson_transcript': {
        server.studentCalls.push({
          userId,
          lessonId: String(args.p_lesson),
          part: Number(args.p_part),
        });
        if (!userId) {
          await fail('28000', null, 401);
          return;
        }
        const lesson = lessonOf(args.p_lesson);
        if (lesson?.status !== 'published' || !hasAccess(userId, lesson)) {
          await json({ ok: false, reason: 'no_access' });
          return;
        }
        const row = find(args.p_lesson, args.p_part);
        if (!row?.published) {
          await json({ ok: false, reason: 'none' });
          return;
        }
        await json({
          ok: true,
          part: row.part,
          corrected: row.corrected,
          segments: row.segments,
          updated_at: row.updatedAt,
        });
        return;
      }
      case 'instr_get_lesson': {
        const lesson = lessonOf(args.p_lesson);
        if (!userId || !lesson) {
          await fail('42501', 'not_found', 403);
          return;
        }
        await json({
          id: lesson.id,
          block_id: lesson.blockId,
          subject_id: subjectIdOf(lesson),
          title: lesson.title,
          description: lesson.description,
          duration_seconds: lesson.durationSeconds,
          status: lesson.status,
          is_free_sample: lesson.isFreeSample,
          assets: [],
        });
        return;
      }
      case 'instr_list_quizzes':
        await json([]);
        return;
      case 'instructor_lesson_transcript': {
        if (!userId) {
          await fail('28000', null, 401);
          return;
        }
        const row = find(args.p_lesson, args.p_part);
        await json(
          row
            ? {
                lesson_id: row.lessonId,
                part: row.part,
                segments: row.segments,
                source: row.source,
                corrected: row.corrected,
                published: row.published,
                published_at: row.publishedAt,
                updated_at: row.updatedAt,
              }
            : null,
        );
        return;
      }
      case 'instructor_save_lesson_transcript': {
        if (!userId) {
          await fail('28000', null, 401);
          return;
        }
        const segments = Array.isArray(args.p_segments)
          ? (args.p_segments as FakeTranscript['segments'])
          : [];
        if (segments.length === 0) {
          await fail('22023', 'empty_transcript');
          return;
        }
        const source = String(args.p_source);
        const now = new Date().toISOString();
        const old = find(args.p_lesson, args.p_part);
        const row: FakeTranscript =
          source === 'edit'
            ? {
                ...(old ??
                  seedTranscript(String(args.p_lesson), { published: false, publishedAt: null })),
                part: Number(args.p_part),
                segments,
                corrected: true,
                updatedAt: now,
              }
            : {
                lessonId: String(args.p_lesson),
                part: Number(args.p_part),
                segments,
                source: source === 'auto' ? 'auto' : 'upload',
                corrected: false,
                published: false,
                publishedAt: null,
                updatedAt: now,
              };
        server.transcripts = [...server.transcripts.filter((item) => item !== old), row];
        await json({
          lesson_id: row.lessonId,
          part: row.part,
          segment_count: row.segments.length,
          source: row.source,
          corrected: row.corrected,
          published: row.published,
          published_at: row.publishedAt,
          updated_at: row.updatedAt,
        });
        return;
      }
      case 'instructor_publish_lesson_transcript': {
        if (!userId) {
          await fail('28000', null, 401);
          return;
        }
        const row = find(args.p_lesson, args.p_part);
        if (!row) {
          await fail('22023', 'no_transcript');
          return;
        }
        const publish = args.p_publish === true;
        const changed = row.published !== publish;
        row.published = publish;
        row.publishedAt = publish ? (row.publishedAt ?? new Date().toISOString()) : null;
        await json(changed);
        return;
      }
    }
    await route.fallback();
  });

  return server;
}
