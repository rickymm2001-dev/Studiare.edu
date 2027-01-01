// Servidor simulado del panel del instructor (las funciones instr_*) para las pruebas de punta a punta. Trabaja sobre el
// mismo mundo del servidor de cursos, así que lo que el instructor publica o cambia se ve después en la tienda. Guarda
// los cuestionarios nuevos, las ventas y los alumnos de muestra en memoria. Todo es de prueba
import type { BrowserContext, Request } from '@playwright/test';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';
import type { CourseServer } from './courseServer';
import { uuid, type CatalogStatus, type WorldQuestion } from './courseWorld';

export interface ContentCall {
  name: string;
  args: Record<string, unknown>;
}

export interface ContentServer {
  calls: ContentCall[];
  callsTo: (name: string) => ContentCall[];
  /** De dónde se ve el video de una clase. Una clase que no está aquí no muestra video en el panel */
  videos: Map<string, 'youtube' | 'bunny'>;
  /** Si el primer video de una clase va en camino. Lo contesta videoServer.ts, que lleva las subidas */
  videoPending: (lessonId: string) => boolean;
}

type Scope = 'lesson' | 'block' | 'subject';

interface Quiz {
  id: string;
  scope: Scope;
  scopeId: string;
  title: string;
  status: CatalogStatus;
  timeLimitSeconds: number | null;
  questions: (Omit<WorldQuestion, 'correct'> & {
    correct: string[] | null;
    biasTags: { tag: string; ai_generated: boolean }[];
  })[];
}

const cors = (request: Request): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  vary: 'origin',
});

/** Se instala después del servidor de cursos. Playwright atiende primero la última ruta registrada */
export async function installContentServer(
  context: BrowserContext,
  courses: CourseServer,
): Promise<ContentServer> {
  const { world } = courses;
  const calls: ContentCall[] = [];
  const videos: ContentServer['videos'] = new Map();
  const server: ContentServer = {
    calls,
    videos,
    videoPending: () => false,
    callsTo: (name) => calls.filter((call) => call.name === name),
  };
  let created = 0;
  const newId = () => {
    created += 1;
    return uuid(99, created);
  };
  let booking: string | null = null;
  const quizzes: Quiz[] = world.quizzes.map((quiz) => ({
    id: quiz.id,
    scope: 'lesson',
    scopeId: quiz.lessonId,
    title: quiz.title,
    status: quiz.status,
    timeLimitSeconds: quiz.timeLimitSeconds,
    questions: quiz.questions.map((question) => ({ ...question, biasTags: [] })),
  }));
  const byPosition = <T extends { position: number }>(rows: T[]) =>
    [...rows].sort((a, b) => a.position - b.position);
  const blocksOf = (subjectId: unknown) =>
    byPosition(world.blocks.filter((block) => block.subjectId === subjectId));
  const lessonsOf = (blockId: unknown) =>
    byPosition(world.lessons.filter((lesson) => lesson.blockId === blockId));
  const need = <T>(value: T | undefined): T => {
    if (value === undefined) throw new Error('not_found');
    return value;
  };
  const rowOf = (kind: unknown, id: unknown) =>
    need(
      (kind === 'subject' ? world.subjects : kind === 'block' ? world.blocks : world.lessons).find(
        (row) => row.id === id,
      ),
    );
  const quizOf = (id: unknown) => need(quizzes.find((quiz) => quiz.id === id));
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const seconds = (value: unknown) => (typeof value === 'number' ? value : null);

  const handlers: Record<string, (args: Record<string, unknown>) => unknown> = {
    instr_list_subjects: () =>
      byPosition(world.subjects).map((subject) => ({
        id: subject.id,
        slug: subject.slug,
        title: subject.title,
        description: subject.description,
        status: subject.status,
        position: subject.position,
        block_count: blocksOf(subject.id).length,
        lesson_count: blocksOf(subject.id).flatMap((block) => lessonsOf(block.id)).length,
      })),
    instr_get_subject: (args) => {
      const subject = need(world.subjects.find((row) => row.id === args.p_subject));
      return {
        id: subject.id,
        title: subject.title,
        description: subject.description,
        status: subject.status,
        blocks: blocksOf(subject.id).map((block) => ({
          id: block.id,
          title: block.title,
          description: block.description,
          status: block.status,
          position: block.position,
          lessons: lessonsOf(block.id).map((lesson) => ({
            id: lesson.id,
            title: lesson.title,
            status: lesson.status,
            position: lesson.position,
            duration_seconds: lesson.durationSeconds,
            asset_count: lesson.materials.length,
            quiz_count: quizzes.filter((quiz) => quiz.scopeId === lesson.id).length,
            // Migración 20270215000003. Solo sí o no, y cuántos archivos
            has_video: videos.has(lesson.id),
            video_pending: !videos.has(lesson.id) && server.videoPending(lesson.id),
            file_count: lesson.materials.length,
          })),
        })),
      };
    },
    instr_create_subject: (args) => {
      const id = newId();
      world.subjects.push({
        id,
        slug: `curso-nuevo-${String(created)}`,
        title: text(args.p_title),
        description: text(args.p_description),
        position: world.subjects.length + 1,
        status: 'draft',
        instructorId: null,
      });
      return id;
    },
    instr_update_subject: (args) => {
      Object.assign(need(world.subjects.find((row) => row.id === args.p_subject)), {
        title: text(args.p_title),
        description: text(args.p_description),
      });
      return null;
    },
    instr_create_block: (args) => {
      const id = newId();
      world.blocks.push({
        id,
        subjectId: text(args.p_subject),
        slug: `unidad-nueva-${String(created)}`,
        title: text(args.p_title),
        description: text(args.p_description),
        position: blocksOf(args.p_subject).length + 1,
        status: 'draft',
      });
      return id;
    },
    instr_update_block: (args) => {
      Object.assign(need(world.blocks.find((row) => row.id === args.p_block)), {
        title: text(args.p_title),
        description: text(args.p_description),
      });
      return null;
    },
    instr_create_lesson: (args) => {
      const id = newId();
      world.lessons.push({
        id,
        blockId: text(args.p_block),
        title: text(args.p_title),
        description: text(args.p_description),
        durationSeconds: seconds(args.p_duration_seconds),
        position: lessonsOf(args.p_block).length + 1,
        isFreeSample: false,
        status: 'draft',
        materials: [],
      });
      return id;
    },
    instr_update_lesson: (args) => {
      Object.assign(need(world.lessons.find((row) => row.id === args.p_lesson)), {
        title: text(args.p_title),
        description: text(args.p_description),
        durationSeconds: seconds(args.p_duration_seconds),
      });
      return null;
    },
    instr_get_lesson: (args) => {
      const lesson = need(world.lessons.find((row) => row.id === args.p_lesson));
      const video = videos.get(lesson.id);
      return {
        id: lesson.id,
        block_id: lesson.blockId,
        subject_id: need(world.blocks.find((block) => block.id === lesson.blockId)).subjectId,
        title: lesson.title,
        description: lesson.description,
        duration_seconds: lesson.durationSeconds,
        status: lesson.status,
        is_free_sample: lesson.isFreeSample,
        assets: [
          ...(video
            ? [
                {
                  id: uuid(98, 1),
                  kind: 'video',
                  part: 1,
                  title: '',
                  duration_seconds: lesson.durationSeconds,
                  source: video,
                },
              ]
            : []),
          ...lesson.materials.map((material) => ({
            id: material.id,
            kind: material.kind,
            part: material.part,
            title: material.title,
            duration_seconds: null,
            source: 'storage',
          })),
        ],
      };
    },
    instr_set_status: (args) => {
      const row = rowOf(args.p_kind, args.p_id);
      row.status = args.p_status as CatalogStatus;
      return row.status;
    },
    instr_delete: (args) => {
      const row = rowOf(args.p_kind, args.p_id);
      world.subjects = world.subjects.filter((one) => one !== row);
      world.blocks = world.blocks.filter((one) => one !== row);
      world.lessons = world.lessons.filter((one) => one !== row);
      return null;
    },
    instr_reorder: (args) => {
      (args.p_ids as string[]).forEach((id, index) => {
        rowOf(args.p_kind, id).position = index + 1;
      });
      return null;
    },
    instr_list_quizzes: (args) =>
      quizzes
        .filter((quiz) => quiz.scope === args.p_scope && quiz.scopeId === args.p_id)
        .map((quiz, index) => ({
          id: quiz.id,
          title: quiz.title,
          status: quiz.status,
          time_limit_seconds: quiz.timeLimitSeconds,
          question_count: quiz.questions.length,
          position: index + 1,
        })),
    instr_get_quiz: (args) => {
      const quiz = quizOf(args.p_quiz);
      return {
        id: quiz.id,
        title: quiz.title,
        status: quiz.status,
        time_limit_seconds: quiz.timeLimitSeconds,
        question_count: quiz.questions.length,
        scope: quiz.scope,
        has_attempts: false,
        questions: quiz.questions.map((question, index) => ({
          id: question.id,
          position: index + 1,
          kind: question.kind,
          prompt: question.prompt,
          options: question.options,
          correct: question.correct,
          explanation: question.explanation,
          bias_tags: question.biasTags,
        })),
      };
    },
    instr_create_quiz: (args) => {
      const id = newId();
      quizzes.push({
        id,
        scope: args.p_scope as Scope,
        scopeId: text(args.p_scope_id),
        title: text(args.p_title),
        status: 'draft',
        timeLimitSeconds: seconds(args.p_time_limit_seconds),
        questions: [],
      });
      return id;
    },
    instr_update_quiz: (args) => {
      Object.assign(quizOf(args.p_quiz), {
        title: text(args.p_title),
        timeLimitSeconds: seconds(args.p_time_limit_seconds),
      });
      return null;
    },
    instr_set_quiz_status: (args) => {
      const quiz = quizOf(args.p_quiz);
      quiz.status = args.p_status as CatalogStatus;
      return quiz.status;
    },
    instr_delete_quiz: (args) => {
      quizzes.splice(quizzes.indexOf(quizOf(args.p_quiz)), 1);
      return null;
    },
    instr_save_question: (args) => {
      const quiz = quizOf(args.p_quiz);
      const id = typeof args.p_id === 'string' ? args.p_id : newId();
      const question: Quiz['questions'][number] = {
        id,
        kind: args.p_kind as WorldQuestion['kind'],
        prompt: text(args.p_prompt),
        options: args.p_options as WorldQuestion['options'],
        correct: args.p_correct as string[] | null,
        explanation: text(args.p_explanation),
        biasTags: args.p_bias_tags as { tag: string; ai_generated: boolean }[],
      };
      const at = quiz.questions.findIndex((row) => row.id === id);
      if (at === -1) quiz.questions.push(question);
      else quiz.questions[at] = question;
      return id;
    },
    instr_delete_question: (args) => {
      for (const quiz of quizzes) {
        quiz.questions = quiz.questions.filter((question) => question.id !== args.p_question);
      }
      return null;
    },
    instr_reorder_questions: (args) => {
      const ids = args.p_ids as string[];
      quizOf(args.p_quiz).questions.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      return null;
    },
    instr_students: () => {
      const subject = world.subjects[0];
      return subject
        ? [
            {
              alias: 'Alumna Prueba',
              subject_id: subject.id,
              subject_title: subject.title,
              access_until: '2027-06-01T12:00:00.000Z',
              lessons_done: 1,
              lessons_total: 3,
            },
          ]
        : [];
    },
    instr_sales: () => {
      const subject = world.subjects[0];
      return subject
        ? [
            {
              paid_at: '2026-12-10T18:00:00.000Z',
              kind: 'subject',
              title: subject.title,
              subject_title: subject.title,
              amount_mxn: world.prices[0]?.amountMxn ?? 0,
            },
          ]
        : [];
    },
    instr_sales_by_month: () => [
      { month: '2026-12', orders: 1, total_mxn: world.prices[0]?.amountMxn ?? 0 },
    ],
    // Con un solo alumno la base todavía no dice cuántos estudiaron, así que active va en null
    instr_weekly_activity: (args) => {
      const count = typeof args.p_weeks === 'number' ? args.p_weeks : 12;
      // El lunes de esta semana en la hora del centro de México
      const here = new Date(Date.now() - 6 * 3_600_000);
      const monday = here.getUTCDate() - ((here.getUTCDay() + 6) % 7);
      return {
        min_students: 5,
        calibrating: true,
        weeks: Array.from({ length: count }, (_, i) => ({
          week_start: new Date(
            Date.UTC(here.getUTCFullYear(), here.getUTCMonth(), monday - 7 * (count - 1 - i)),
          )
            .toISOString()
            .slice(0, 10),
          active: null,
          orders: i === count - 1 ? 1 : 0,
        })),
      };
    },
    instr_my_profile: () => ({ booking_url: booking }),
    instr_set_booking_url: (args) => {
      booking = text(args.p_url) === '' ? null : text(args.p_url);
      return booking;
    },
  };

  await context.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/instr_*`, async (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    const handler = handlers[name];
    if (!handler || request.method() !== 'POST') {
      await route.fallback();
      return;
    }
    const headers = { ...cors(request), 'content-type': 'application/json' };
    const answer = (body: unknown, status = 200) =>
      route.fulfill({ status, headers, body: JSON.stringify(body) });
    // Sin la sesión el gateway contesta 401, como el real
    if (!(request.headers().authorization ?? '').includes('.')) {
      await answer({ code: '28000', message: 'panel simulado', details: null, hint: null }, 401);
      return;
    }
    const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ name, args });
    try {
      await answer(handler(args) ?? null);
    } catch {
      await answer(
        { code: '42501', message: 'panel simulado', details: null, hint: 'not_found' },
        403,
      );
    }
  });

  return server;
}
