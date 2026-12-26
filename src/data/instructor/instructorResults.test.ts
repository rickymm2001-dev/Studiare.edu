// Las llamadas del panel que llegaron con 20270121000004_instructor_quiz_results.sql. Resultados por cuestionario, lo
// que le toca al instructor, mover una clase y la lista completa de alumnos. Los montos son datos de prueba
import { describe, expect, it, vi } from 'vitest';
import {
  earningsByMonth,
  royaltyNow,
  getQuizResult,
  listAllStudents,
  listQuizResults,
  moveLesson,
  myPayouts,
  STUDENTS_MAX,
  type InstructorCloud,
} from './instructorApi';

const QUIZ = '11111111-1111-4111-8111-111111111111';
const SUBJECT = '22222222-2222-4222-8222-222222222222';
const QUESTION = '33333333-3333-4333-8333-333333333333';

const cloudWith = (rpc: unknown) =>
  ({ rpc: vi.fn(rpc as never), functions: { invoke: vi.fn() } }) as unknown as InstructorCloud & {
    rpc: ReturnType<typeof vi.fn>;
  };
const replies = (data: unknown) => cloudWith(() => Promise.resolve({ data, error: null }));
const fails = (error: unknown) => cloudWith(() => Promise.resolve({ data: null, error }));

const quizRow = {
  id: QUIZ,
  title: 'Quiz de epitelio',
  status: 'published',
  scope: 'lesson',
  question_count: 4,
  subject_id: SUBJECT,
  subject_title: 'Histología',
  block_title: 'Epitelio',
  lesson_title: 'Clase uno',
  attempts: 7,
  students: 4,
  late_attempts: 1,
  calibrating: false,
  average: 58.3,
};

describe('resultados de los cuestionarios', () => {
  it('lee la lista con sus agregados y el umbral que manda la base', async () => {
    const cloud = replies({
      min_attempts: 5,
      quizzes: [quizRow, { ...quizRow, calibrating: true, average: null, attempts: 2 }],
    });
    const result = await listQuizResults(cloud, SUBJECT);
    expect(cloud.rpc).toHaveBeenCalledWith('instr_quiz_results', { p_subject: SUBJECT });
    expect(result).toEqual({
      ok: true,
      value: {
        minAttempts: 5,
        quizzes: [
          {
            id: QUIZ,
            title: 'Quiz de epitelio',
            status: 'published',
            scope: 'lesson',
            questionCount: 4,
            subjectId: SUBJECT,
            subjectTitle: 'Histología',
            blockTitle: 'Epitelio',
            lessonTitle: 'Clase uno',
            attempts: 7,
            students: 4,
            lateAttempts: 1,
            calibrating: false,
            average: 58.3,
          },
          expect.objectContaining({ calibrating: true, average: null, attempts: 2 }),
        ],
      },
    });
  });

  it('sin curso pide los de todos los cursos de quien llama', async () => {
    const cloud = replies({ min_attempts: 5, quizzes: [] });
    await listQuizResults(cloud);
    expect(cloud.rpc).toHaveBeenCalledWith('instr_quiz_results', { p_subject: null });
  });

  it('rechaza una respuesta con otra forma en lugar de pintar datos a medias', async () => {
    expect(await listQuizResults(replies({ quizzes: [quizRow] }))).toEqual({
      ok: false,
      reason: 'unknown',
    });
    expect(
      await listQuizResults(replies({ min_attempts: 5, quizzes: [{ ...quizRow, average: 140 }] })),
    ).toMatchObject({ ok: false });
  });

  it('lee el acierto por pregunta, con null donde todavía no hay porcentaje', async () => {
    const cloud = replies({
      min_attempts: 5,
      attempts: 6,
      calibrating: false,
      questions: [
        {
          id: QUESTION,
          position: 2,
          kind: 'single',
          prompt: 'Pregunta difícil',
          open: false,
          graded_count: 6,
          correct_count: 2,
          unanswered_count: 1,
          correct_pct: 33.3,
        },
        {
          id: QUIZ,
          position: 3,
          kind: 'fill_blank',
          prompt: 'Pregunta abierta',
          open: true,
          graded_count: 0,
          correct_count: 0,
          unanswered_count: 0,
          correct_pct: null,
        },
      ],
    });
    const result = await getQuizResult(cloud, QUIZ);
    expect(cloud.rpc).toHaveBeenCalledWith('instr_quiz_result', { p_quiz: QUIZ });
    expect(result).toEqual({
      ok: true,
      value: {
        minAttempts: 5,
        attempts: 6,
        calibrating: false,
        questions: [
          {
            id: QUESTION,
            position: 2,
            kind: 'single',
            prompt: 'Pregunta difícil',
            open: false,
            graded: 6,
            correct: 2,
            unanswered: 1,
            correctPct: 33.3,
          },
          expect.objectContaining({ open: true, correctPct: null }),
        ],
      },
    });
  });

  it('si el servidor todavía no trae la función, lo dice con su hint y no como error genérico', async () => {
    for (const code of ['PGRST202', '42883']) {
      const missing = { code, message: 'Could not find the function' };
      expect(await listQuizResults(fails(missing))).toEqual({
        ok: false,
        reason: 'unknown',
        hint: 'server_update_needed',
      });
      expect(await getQuizResult(fails(missing), QUIZ)).toMatchObject({
        hint: 'server_update_needed',
      });
      expect(await earningsByMonth(fails(missing))).toMatchObject({
        hint: 'server_update_needed',
      });
      expect(await moveLesson(fails(missing), QUIZ, SUBJECT)).toMatchObject({
        hint: 'server_update_needed',
      });
    }
  });

  it('un cuestionario ajeno contesta como no encontrado', async () => {
    const foreign = fails({ code: '42501', hint: 'not_found', message: 'x' });
    expect(await getQuizResult(foreign, QUIZ)).toMatchObject({ ok: false, reason: 'not_found' });
  });
});

describe('lo que le toca al instructor', () => {
  it('lee cada mes con lo cobrado, lo descontado y lo que le toca, aunque los montos lleguen como texto', async () => {
    const cloud = replies([
      {
        month: '2027-01-01',
        orders: 3,
        gross_mxn: '1160.00',
        iva_mxn: '160.00',
        net_of_iva_mxn: '1000.00',
        refunded_mxn: '200.00',
        commission_mxn: '20.00',
        royalty_base_mxn: '780.00',
        royalty_mxn: '78.00',
        balance_mxn: '702.00',
        iva_pct: '16',
        iva_since: '2027-01-01',
        royalty_pcts: ['10'],
      },
    ]);
    const result = await earningsByMonth(cloud, 6);
    expect(cloud.rpc).toHaveBeenCalledWith('instr_royalty_by_month', { p_months: 6 });
    expect(result).toEqual({
      ok: true,
      value: [
        {
          month: '2027-01-01',
          orders: 3,
          grossMxn: 1160,
          ivaMxn: 160,
          netOfIvaMxn: 1000,
          refundedMxn: 200,
          commissionMxn: 20,
          royaltyBaseMxn: 780,
          royaltyMxn: 78,
          balanceMxn: 702,
          ivaPct: 16,
          ivaSince: '2027-01-01',
          royaltyPcts: [10],
        },
      ],
    });
  });

  it('sin tasa guardada llega null y no un 0', async () => {
    const zeros = {
      month: '2027-01-01',
      orders: 1,
      gross_mxn: 1000,
      iva_mxn: 0,
      net_of_iva_mxn: 1000,
      refunded_mxn: 0,
      commission_mxn: 0,
      royalty_base_mxn: 1000,
      royalty_mxn: 100,
      balance_mxn: 900,
      iva_since: null,
      royalty_pcts: [],
    };
    const result = await earningsByMonth(replies([{ ...zeros, iva_pct: null }]));
    expect(result).toMatchObject({ ok: true, value: [{ ivaPct: null, ivaSince: null }] });
    const zero = await earningsByMonth(replies([{ ...zeros, iva_pct: 0 }]));
    expect(zero).toMatchObject({ ok: true, value: [{ ivaPct: 0 }] });
  });

  it('lee el porcentaje de regalía vigente, y sin definir es null y no un 0', async () => {
    const cloud = replies('12.5');
    expect(await royaltyNow(cloud)).toEqual({ ok: true, value: { pct: 12.5 } });
    expect(cloud.rpc).toHaveBeenCalledWith('instr_royalty_now', {});
    expect(await royaltyNow(replies(null))).toEqual({ ok: true, value: { pct: null } });
    expect(await royaltyNow(replies('diez'))).toMatchObject({ ok: false });
  });

  it('sin ventas regresa una lista vacía', async () => {
    expect(await earningsByMonth(replies(null))).toEqual({ ok: true, value: [] });
  });
});

describe('lo que se le pagó al instructor', () => {
  it('lee los meses cerrados, los pagos y lo pendiente, aunque los montos lleguen como texto', async () => {
    const cloud = replies({
      closed_through: '2027-02-01',
      owed_mxn: '775.86',
      paid_mxn: '300.00',
      pending_mxn: '475.86',
      months: [
        { month: '2027-02-01', owed_mxn: '387.93', adjustments_mxn: '-387.93', paid_mxn: '300.00' },
      ],
      payouts: [
        {
          month: '2027-02-01',
          amount_mxn: '300.00',
          paid_on: '2027-03-05',
          reference: 'SPEI de prueba',
          voids: false,
        },
      ],
    });
    expect(await myPayouts(cloud)).toEqual({
      ok: true,
      value: {
        closedThrough: '2027-02-01',
        owedMxn: 775.86,
        paidMxn: 300,
        pendingMxn: 475.86,
        months: [{ month: '2027-02-01', owedMxn: 387.93, adjustmentsMxn: -387.93, paidMxn: 300 }],
        payouts: [
          {
            month: '2027-02-01',
            amountMxn: 300,
            paidOn: '2027-03-05',
            reference: 'SPEI de prueba',
            voids: false,
          },
        ],
      },
    });
    expect(cloud.rpc).toHaveBeenCalledWith('instr_my_payouts', {});
  });

  it('una respuesta incompleta no se enseña y sin la función lo dice con su hint', async () => {
    expect(await myPayouts(replies({ owed_mxn: 1 }))).toMatchObject({ ok: false });
    expect(await myPayouts(replies(null))).toMatchObject({ ok: false });
    const missing = { code: 'PGRST202', message: 'Could not find the function' };
    expect(await myPayouts(fails(missing))).toMatchObject({ hint: 'server_update_needed' });
  });
});

describe('mover una clase', () => {
  it('manda la clase y la unidad de destino', async () => {
    const cloud = replies(null);
    expect(await moveLesson(cloud, QUIZ, SUBJECT)).toEqual({ ok: true, value: true });
    expect(cloud.rpc).toHaveBeenCalledWith('instr_move_lesson', {
      p_lesson: QUIZ,
      p_block: SUBJECT,
    });
  });

  it('una clase publicada regresa con el hint de la base', async () => {
    const published = fails({ code: '22023', hint: 'published_move', message: 'x' });
    expect(await moveLesson(published, QUIZ, SUBJECT)).toMatchObject({
      ok: false,
      reason: 'invalid',
      hint: 'published_move',
    });
  });
});

describe('la lista completa de alumnos', () => {
  const student = (n: number) => ({
    alias: `Alumno ${String(n)}`,
    subject_id: SUBJECT,
    subject_title: 'Histología',
    access_until: '2027-06-01T00:00:00Z',
    lessons_done: 1,
    lessons_total: 4,
  });
  const batch = (from: number, size: number) =>
    Array.from({ length: size }, (_, i) => student(from + i));

  it('pide de 200 en 200 hasta que una tanda llega incompleta', async () => {
    const cloud = cloudWith((_fn: string, args: { p_offset: number }) =>
      Promise.resolve({ data: args.p_offset === 0 ? batch(0, 200) : batch(200, 30), error: null }),
    );
    const result = await listAllStudents(cloud, SUBJECT);
    expect(cloud.rpc).toHaveBeenCalledTimes(2);
    expect(cloud.rpc).toHaveBeenNthCalledWith(1, 'instr_students', {
      p_subject: SUBJECT,
      p_limit: 200,
      p_offset: 0,
    });
    expect(cloud.rpc).toHaveBeenNthCalledWith(2, 'instr_students', {
      p_subject: SUBJECT,
      p_limit: 200,
      p_offset: 200,
    });
    expect(result.ok && result.value.rows).toHaveLength(230);
    expect(result.ok && result.value.truncated).toBe(false);
    expect(result.ok && result.value.rows[229]).toMatchObject({ alias: 'Alumno 229' });
  });

  it('se detiene en el tope y avisa que la lista está cortada', async () => {
    const cloud = cloudWith((_fn: string, args: { p_offset: number }) =>
      Promise.resolve({ data: batch(args.p_offset, 200), error: null }),
    );
    const result = await listAllStudents(cloud);
    expect(cloud.rpc).toHaveBeenCalledTimes(STUDENTS_MAX / 200);
    expect(result.ok && result.value.rows).toHaveLength(STUDENTS_MAX);
    expect(result.ok && result.value.truncated).toBe(true);
  });

  it('si una tanda falla, falla toda la lectura', async () => {
    const cloud = cloudWith((_fn: string, args: { p_offset: number }) =>
      args.p_offset === 0
        ? Promise.resolve({ data: batch(0, 200), error: null })
        : Promise.resolve({ data: null, error: { code: '28000' } }),
    );
    expect(await listAllStudents(cloud)).toEqual({ ok: false, reason: 'no_session' });
  });
});
