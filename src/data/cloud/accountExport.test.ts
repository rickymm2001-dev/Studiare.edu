// Lo de los cursos para Descargar mis datos. Con un cliente de Supabase mínimo, solo con lo que usa la lectura
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadMyLessonProgress, resetLessonProgressMemo } from '../catalog/lessonProgress';
import {
  COURSE_EXPORT_ROW_LIMIT,
  courseExportUnavailable,
  exportMyCourseData,
} from './accountExport';

const USER = '11111111-1111-4111-8111-111111111111';
const LESSON = '22222222-2222-4222-8222-222222222222';
const QUIZ = '33333333-3333-4333-8333-333333333333';
const ATTEMPT = '44444444-4444-4444-8444-444444444444';
const ORDER = '55555555-5555-4555-8555-555555555555';
const PRODUCT = '66666666-6666-4666-8666-666666666666';
const BLOCK = '77777777-7777-4777-8777-777777777777';
const LESSON_SEEN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const ORDER_ROW = {
  id: ORDER,
  product_id: PRODUCT,
  kind: 'block',
  title: 'Bioquímica 1',
  list_price_mxn: 100,
  credits_applied_mxn: 0,
  charged_mxn: 100,
  method: 'card',
  status: 'paid',
  created_at: '2027-01-12T10:00:00+00:00',
  paid_at: '2027-01-12T10:01:00+00:00',
  expires_at: null,
};
const ACCESS_ROW = {
  scope: 'block',
  subject_id: null,
  block_id: BLOCK,
  lesson_id: null,
  title: 'Bioquímica 1',
  subject_title: 'Bioquímica',
  starts_at: '2027-01-12T10:01:00+00:00',
  ends_at: '2027-07-12T10:01:00+00:00',
  source: 'purchase',
};
const PROGRESS_ROW = {
  lesson_id: LESSON,
  part: 1,
  duration_seconds: 1800,
  max_position_seconds: 900,
  watched_seconds: 850,
  last_reported_at: '2027-01-13T10:00:00+00:00',
  created_at: '2027-01-12T11:00:00+00:00',
  updated_at: '2027-01-13T10:00:00+00:00',
};
const ATTEMPT_ROW = {
  id: ATTEMPT,
  quiz_id: QUIZ,
  submitted_at: '2027-01-14T10:00:00+00:00',
  elapsed_seconds: 300,
  late: false,
  score: '80.00',
  correct_count: 8,
  graded_count: 10,
  open_count: 0,
};

const DATE_ROW = {
  id: '88888888-8888-4888-8888-888888888888',
  kind: 'partial',
  subject_id: '99999999-9999-4999-8999-999999999999',
  subject_title: 'Bioquímica',
  day: '2027-02-03',
  note: 'Solo mía',
  is_private: true,
};

/** Lo que da my_lesson_progress. Una clase con avance sin marca y otra marcada sin avance */
const LESSON_PROGRESS_ROWS = [
  {
    lesson_id: LESSON,
    watched_seconds: 850,
    watched_percent: '47.2',
    seen_marked: false,
    last_watched_at: '2027-01-13T10:00:00+00:00',
  },
  {
    lesson_id: LESSON_SEEN,
    watched_seconds: 0,
    watched_percent: null,
    seen_marked: true,
    last_watched_at: null,
  },
];

interface Reply {
  data: unknown;
  error: unknown;
  status?: number;
}

afterEach(() => {
  // Un servidor sin my_lesson_progress se recuerda unos minutos. Cada prueba empieza sin eso
  resetLessonProgressMemo();
});

function stubCloud(
  replies: {
    my_orders?: Reply;
    my_access?: Reply;
    lesson_progress?: Reply | Error;
    quiz_attempts?: Reply;
    /** Sin decirla, la base es la de antes y no tiene la función */
    my_calendar_dates_export?: Reply;
    my_student_dates?: Reply;
    student_dates?: Reply;
    my_lesson_progress?: Reply;
  } = {},
  userId: string | null = USER,
) {
  const queries: {
    table: string;
    columns: string;
    filters: [string, unknown][];
    limit?: number;
  }[] = [];
  const rpc = vi.fn((name: string) =>
    Promise.resolve(
      name === 'my_orders'
        ? (replies.my_orders ?? { data: [ORDER_ROW], error: null })
        : name === 'my_calendar_dates_export'
          ? (replies.my_calendar_dates_export ?? {
              data: null,
              error: { code: 'PGRST202', message: 'no existe' },
              status: 404,
            })
          : name === 'my_student_dates'
            ? (replies.my_student_dates ?? { data: [DATE_ROW], error: null })
            : name === 'my_lesson_progress'
              ? (replies.my_lesson_progress ?? { data: LESSON_PROGRESS_ROWS, error: null })
              : (replies.my_access ?? { data: [ACCESS_ROW], error: null }),
    ),
  );
  const from = vi.fn((table: 'lesson_progress' | 'quiz_attempts' | 'student_dates') => {
    const query = {
      table,
      columns: '',
      filters: [] as [string, unknown][],
      limit: undefined as number | undefined,
    };
    queries.push(query);
    const reply = replies[table] ?? {
      data: [table === 'lesson_progress' ? PROGRESS_ROW : ATTEMPT_ROW],
      error: null,
    };
    const builder = {
      select(columns: string) {
        query.columns = columns;
        return builder;
      },
      eq(column: string, value: unknown) {
        query.filters.push([column, value]);
        return builder;
      },
      order() {
        return builder;
      },
      limit(count: number) {
        query.limit = count;
        return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
      },
    };
    return builder;
  });
  const cloud = {
    auth: {
      getSession: () =>
        Promise.resolve({ data: { session: userId ? { user: { id: userId } } : null } }),
    },
    rpc,
    from,
  };
  return { cloud: cloud as unknown as SupabaseClient, rpc, from, queries };
}

describe('exportMyCourseData', () => {
  it('trae compras, accesos vigentes, avance de clases, intentos y fechas, solo de la cuenta propia', async () => {
    const { cloud, queries } = stubCloud();
    const data = await exportMyCourseData(cloud);
    expect(data.orders).toEqual({
      status: 'included',
      data: [expect.objectContaining({ id: ORDER, title: 'Bioquímica 1', status: 'paid' })],
    });
    expect(data.access).toEqual({
      status: 'included',
      data: [expect.objectContaining({ scope: 'block', blockId: BLOCK, source: 'purchase' })],
    });
    expect(data.lessonProgress).toEqual({
      status: 'included',
      data: [
        {
          lessonId: LESSON,
          part: 1,
          durationSeconds: 1800,
          maxPositionSeconds: 900,
          watchedSeconds: 850,
          lastReportedAt: PROGRESS_ROW.last_reported_at,
          createdAt: PROGRESS_ROW.created_at,
          updatedAt: PROGRESS_ROW.updated_at,
        },
      ],
    });
    expect(data.quizAttempts).toEqual({
      status: 'included',
      data: [
        {
          id: ATTEMPT,
          quizId: QUIZ,
          submittedAt: ATTEMPT_ROW.submitted_at,
          elapsedSeconds: 300,
          late: false,
          score: 80,
          correctCount: 8,
          gradedCount: 10,
          openCount: 0,
        },
      ],
    });
    // También las que marcó solo para él, porque el archivo es suyo
    expect(data.studentDates).toEqual({
      status: 'included',
      data: [
        {
          id: DATE_ROW.id,
          kind: 'partial',
          subjectId: DATE_ROW.subject_id,
          subjectTitle: 'Bioquímica',
          day: '2027-02-03',
          note: 'Solo mía',
          isPrivate: true,
        },
      ],
    });
    // Las clases que marcó como vistas, aunque no tengan avance del reproductor. Una con avance y sin marca no sale
    expect(data.seenMarks).toEqual({ status: 'included', data: [{ lessonId: LESSON_SEEN }] });
    // Quien administra lee filas de todos, así que cada consulta directa se filtra por la cuenta propia y lleva tope
    expect(queries).toHaveLength(2);
    for (const query of queries) {
      expect(query.filters).toEqual([['user_id', USER]]);
      expect(query.limit).toBe(COURSE_EXPORT_ROW_LIMIT);
    }
  });

  it('de los intentos no pide lo que el alumno contestó ni si cada pregunta salió bien', async () => {
    const { cloud, queries } = stubCloud({
      quiz_attempts: {
        // Aunque el servidor mandara de más, no pasa al archivo
        data: [
          {
            ...ATTEMPT_ROW,
            answers: { q1: 'b' },
            results: [{ question_id: 'q1', status: 'correct' }],
          },
        ],
        error: null,
      },
    });
    const data = await exportMyCourseData(cloud);
    const columns = queries.find((query) => query.table === 'quiz_attempts')?.columns ?? '';
    expect(columns).not.toMatch(/answers|results|\*/);
    expect(JSON.stringify(data.quizAttempts)).not.toMatch(/answers|results|"correct"/);
  });

  it('si una parte falla, las demás salen y la que faltó dice por qué', async () => {
    const { cloud } = stubCloud({
      my_orders: { data: null, error: { code: '42501', message: 'otro dispositivo' } },
      lesson_progress: new Error('sin red'),
      quiz_attempts: { data: [{ id: 'no-es-uuid' }], error: null },
    });
    const data = await exportMyCourseData(cloud);
    expect(data.orders).toEqual({ status: 'unavailable', reason: 'device' });
    expect(data.lessonProgress).toEqual({ status: 'unavailable', reason: 'network' });
    expect(data.quizAttempts).toEqual({ status: 'unavailable', reason: 'failed' });
    expect(data.access.status).toBe('included');
  });

  it('con el calendario nuevo salen los pendientes, el título, las horas, el color y lo hecho', async () => {
    const pending = {
      id: DATE_ROW.id,
      kind: 'pending',
      subject_id: null,
      subject_title: null,
      day: '2027-02-03',
      starts_at_time: '18:00:00',
      ends_at_time: '19:30:00',
      title: 'Terminar glucólisis',
      note: '',
      color: 'aqua',
      is_private: true,
      done_at: '2027-02-03T01:00:00+00:00',
    };
    const { cloud, rpc, queries } = stubCloud({
      my_calendar_dates_export: { data: [pending], error: null },
    });
    expect((await exportMyCourseData(cloud)).studentDates).toEqual({
      status: 'included',
      data: [
        {
          id: DATE_ROW.id,
          kind: 'pending',
          subjectId: null,
          subjectTitle: null,
          day: '2027-02-03',
          startsAt: '18:00',
          endsAt: '19:30',
          title: 'Terminar glucólisis',
          note: '',
          color: 'aqua',
          isPrivate: true,
          doneAt: pending.done_at,
        },
      ],
    });
    // Ni la función de antes ni la tabla, que no traen los pendientes
    expect(rpc).not.toHaveBeenCalledWith('my_student_dates');
    expect(queries.some((query) => query.table === 'student_dates')).toBe(false);
  });

  it('si el calendario nuevo existe y falla, lo dice y no entrega la lista de antes sin los pendientes', async () => {
    for (const [code, reason] of [
      ['42501', 'device'],
      ['28000', 'unauthorized'],
      ['XX000', 'failed'],
    ]) {
      const { cloud, rpc } = stubCloud({
        my_calendar_dates_export: { data: null, error: { code, message: 'falla' } },
      });
      expect((await exportMyCourseData(cloud)).studentDates).toEqual({
        status: 'unavailable',
        reason,
      });
      expect(rpc).not.toHaveBeenCalledWith('my_student_dates');
    }
  });

  it('con 42883, que es la otra manera de decir que no existe, también usa lo de antes', async () => {
    const { cloud } = stubCloud({
      my_calendar_dates_export: { data: null, error: { code: '42883', message: 'no existe' } },
    });
    expect((await exportMyCourseData(cloud)).studentDates).toMatchObject({
      status: 'included',
      data: [{ id: DATE_ROW.id, kind: 'partial' }],
    });
  });

  it('con la bandera apagada en el servidor las fechas guardadas salen de su tabla', async () => {
    const { subject_title: title, ...row } = DATE_ROW;
    const { cloud, queries } = stubCloud({
      my_student_dates: { data: null, error: { code: '0A000', message: 'apagada' } },
      student_dates: { data: [{ ...row, subjects: { title } }], error: null },
    });
    expect((await exportMyCourseData(cloud)).studentDates).toEqual({
      status: 'included',
      data: [expect.objectContaining({ id: DATE_ROW.id, subjectTitle: title, isPrivate: true })],
    });
    expect(queries.find((query) => query.table === 'student_dates')?.filters).toEqual([
      ['user_id', USER],
    ]);
    // Quien nunca guardó una fecha tampoco ve que falten
    const empty = stubCloud({
      my_student_dates: { data: null, error: { code: '0A000', message: 'apagada' } },
      student_dates: { data: [], error: null },
    });
    expect((await exportMyCourseData(empty.cloud)).studentDates).toEqual({
      status: 'included',
      data: [],
    });
    const failed = stubCloud({
      my_student_dates: { data: null, error: { code: '0A000', message: 'apagada' } },
      student_dates: { data: null, error: { code: 'XX000', message: 'falla' } },
    });
    expect((await exportMyCourseData(failed.cloud)).studentDates).toEqual({
      status: 'unavailable',
      reason: 'failed',
    });
  });

  it('sin la función de las fechas en el servidor no falta nada, y si falla lo dice', async () => {
    const missing = stubCloud({
      my_student_dates: { data: null, error: { code: 'PGRST202', message: 'no existe' } },
      student_dates: { data: null, error: { code: 'PGRST205', message: 'no existe' } },
    });
    expect((await exportMyCourseData(missing.cloud)).studentDates).toEqual({
      status: 'included',
      data: [],
    });
    const other = stubCloud({
      my_student_dates: { data: null, error: { code: '42501', message: 'otro dispositivo' } },
    });
    expect((await exportMyCourseData(other.cloud)).studentDates).toEqual({
      status: 'unavailable',
      reason: 'device',
    });
  });

  it('las clases vistas salen de my_lesson_progress, y si la función falla o no se encuentra lo dice', async () => {
    const { cloud, rpc } = stubCloud();
    await exportMyCourseData(cloud);
    expect(rpc).toHaveBeenCalledWith('my_lesson_progress');
    // Sin ninguna marca la parte va vacía, no falta
    const none = stubCloud({
      my_lesson_progress: { data: [LESSON_PROGRESS_ROWS[0]], error: null },
    });
    expect((await exportMyCourseData(none.cloud)).seenMarks).toEqual({
      status: 'included',
      data: [],
    });
    const device = stubCloud({
      my_lesson_progress: { data: null, error: { code: '42501', message: 'otro dispositivo' } },
    });
    const fromOtherDevice = await exportMyCourseData(device.cloud);
    expect(fromOtherDevice.seenMarks).toEqual({ status: 'unavailable', reason: 'device' });
    // Las demás partes salen igual
    expect(fromOtherDevice.lessonProgress.status).toBe('included');
    // La base ya tiene la función. Si no la encuentra fue algo pasajero, y el archivo no dice que no hay marcas
    const missing = stubCloud({
      my_lesson_progress: {
        data: null,
        error: { code: 'PGRST202', message: 'no existe' },
        status: 404,
      },
    });
    const withoutFunction = await exportMyCourseData(missing.cloud);
    expect(withoutFunction.seenMarks).toEqual({ status: 'unavailable', reason: 'failed' });
    expect(withoutFunction.lessonProgress.status).toBe('included');
  });

  it('las clases vistas se vuelven a pedir aunque una pantalla haya recordado hace poco que la función no contestó', async () => {
    const flaky = stubCloud({
      my_lesson_progress: {
        data: null,
        error: { code: 'PGRST202', message: 'recargando el esquema' },
        status: 404,
      },
    });
    // La pantalla de la clase pidió el avance durante una recarga del esquema y lo recuerda unos minutos
    expect(await loadMyLessonProgress(flaky.cloud)).toEqual({ ok: false, reason: 'unavailable' });
    expect(await loadMyLessonProgress(flaky.cloud)).toEqual({ ok: false, reason: 'unavailable' });
    expect(flaky.rpc).toHaveBeenCalledTimes(1);
    // Descargar mis datos vuelve a preguntar y trae las marcas
    const { cloud, rpc } = stubCloud();
    expect((await exportMyCourseData(cloud)).seenMarks).toEqual({
      status: 'included',
      data: [{ lessonId: LESSON_SEEN }],
    });
    expect(rpc).toHaveBeenCalledWith('my_lesson_progress');
  });

  it('sin sesión no pide nada y todas las partes faltan', async () => {
    const { cloud, rpc, from } = stubCloud({}, null);
    expect(await exportMyCourseData(cloud)).toEqual(courseExportUnavailable('unauthorized'));
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });
});
