// @vitest-environment jsdom
// Las fechas del alumno. Qué se le manda a la base, cómo se lee lo que contesta y lo último conocido sin conexión
import { readdirSync, readFileSync } from 'node:fs';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import {
  deleteStudentDate,
  instructorSees,
  loadDateSubjects,
  loadMyStudentDates,
  loadNameConsent,
  loadNoticeAccepted,
  needsCurrentNotice,
  needsNameConsent,
  readCachedDates,
  saveStudentDate,
  studentDateProblem,
  withdrawNameConsent,
  writeCachedDates,
  type StudentDate,
  type StudentDateInput,
} from './studentDates';

const ID = '11111111-1111-4111-8111-111111111111';
const SUBJECT = '22222222-2222-4222-8222-222222222222';
const OTHER = '22222222-2222-4222-8222-222222222223';

type Reply = { data?: unknown; error?: unknown; status?: number } | Error;
const cloudWith = (result: Reply) => {
  const rpc = vi.fn(() =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  );
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
};
const failing = (code: string, hint?: string, message = 'fallo') =>
  cloudWith({ data: null, error: { code, message, hint: hint ?? null } }).cloud;

const input = (patch: Partial<StudentDateInput> = {}): StudentDateInput => ({
  id: null,
  kind: 'partial',
  subjectId: SUBJECT,
  day: '2027-02-03',
  note: 'Temas 1 a 4',
  isPrivate: false,
  acceptName: false,
  ...patch,
});
const date = (patch: Partial<StudentDate> = {}): StudentDate => ({
  id: ID,
  kind: 'partial',
  subjectId: SUBJECT,
  subjectTitle: 'Bioquímica',
  day: '2027-02-03',
  note: 'Temas 1 a 4',
  isPrivate: false,
  ...patch,
});

beforeEach(() => {
  localStorage.clear();
});

describe('leer', () => {
  it('pide my_student_dates sin mandar de quién y deja las fechas', async () => {
    const { cloud, rpc } = cloudWith({
      data: [
        {
          id: ID,
          kind: 'partial',
          subject_id: SUBJECT,
          subject_title: 'Bioquímica',
          day: '2027-02-03',
          note: 'Temas 1 a 4',
          is_private: false,
        },
      ],
      error: null,
    });
    expect(await loadMyStudentDates(cloud)).toEqual({ ok: true, dates: [date()] });
    expect(rpc).toHaveBeenCalledWith('my_student_dates');
  });

  it('sin la migración queda unavailable, y lo que no se entiende es una falla', async () => {
    const missing = cloudWith({ data: null, error: { code: 'PGRST202' }, status: 404 }).cloud;
    expect(await loadMyStudentDates(missing)).toEqual({ ok: false, reason: 'unavailable' });
    const odd = cloudWith({ data: [{ id: ID, kind: 'quiz' }], error: null }).cloud;
    expect(await loadMyStudentDates(odd)).toEqual({ ok: false, reason: 'failed' });
    expect(await loadMyStudentDates(cloudWith(new Error('sin red')).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('con la bandera apagada en el servidor también queda unavailable', async () => {
    const off = () => failing('0A000', 'feature_off');
    expect(await loadMyStudentDates(off())).toEqual({ ok: false, reason: 'unavailable' });
    expect(await saveStudentDate(off(), input())).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('distingue sin sesión y otro equipo activo', async () => {
    expect(await loadMyStudentDates(failing('28000'))).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await loadMyStudentDates(failing('42501'))).toEqual({ ok: false, reason: 'device' });
  });

  it('las materias salen en el orden del catálogo y solo las publicadas', async () => {
    const eq = vi.fn(() =>
      Promise.resolve({
        data: [
          { id: OTHER, title: 'Fisiología', position: 2 },
          { id: SUBJECT, title: 'Bioquímica', position: 1 },
        ],
        error: null,
      }),
    );
    const from = vi.fn(() => ({ select: () => ({ eq }) }));
    const cloud = { from } as unknown as SupabaseClient;
    expect(await loadDateSubjects(cloud)).toEqual({
      ok: true,
      subjects: [
        { id: SUBJECT, title: 'Bioquímica' },
        { id: OTHER, title: 'Fisiología' },
      ],
    });
    expect(from).toHaveBeenCalledWith('subjects');
    expect(eq).toHaveBeenCalledWith('status', 'published');
  });
});

describe('el aviso de privacidad vigente', () => {
  const accepted = async (reply: { data: unknown; error: unknown }) => {
    const select = vi.fn(() => Promise.resolve(reply));
    const from = vi.fn(() => ({ select }));
    const result = await loadNoticeAccepted({ from } as unknown as SupabaseClient);
    expect(from).toHaveBeenCalledWith('privacy_acceptances');
    return result;
  };
  const versions = (...list: string[]) => ({
    data: list.map((notice_version) => ({ notice_version })),
    error: null,
  });

  it('cuenta la vigente y las más nuevas, no una anterior ni un texto que no es una versión', async () => {
    expect(await accepted(versions('2026-10-14', PRIVACY_NOTICE_VERSION))).toEqual({
      ok: true,
      accepted: true,
    });
    expect(await accepted(versions(`${PRIVACY_NOTICE_VERSION}b`))).toEqual({
      ok: true,
      accepted: true,
    });
    for (const list of [[], ['2026-12-15b'], ['zz'], ['2026-12-21']]) {
      expect(await accepted(versions(...list))).toEqual({ ok: true, accepted: false });
    }
    expect(await accepted({ data: null, error: { code: 'XX000' } })).toEqual({ ok: false });
  });

  it('la base pide la misma versión que publica la página', () => {
    const folder = 'supabase/migrations';
    const definition =
      /function public\.privacy_notice_current\(\) returns text[\s\S]*?select '([^']+)'::text/;
    const versionsInOrder = readdirSync(folder)
      .filter((name) => name.endsWith('.sql'))
      .sort()
      .flatMap((name) => definition.exec(readFileSync(`${folder}/${name}`, 'utf8'))?.[1] ?? []);
    expect(versionsInOrder.at(-1)).toBe(PRIVACY_NOTICE_VERSION);
  });

  it('solo se pide para lo que ve un instructor, también al corregir una ya visible', () => {
    expect(needsCurrentNotice({ isPrivate: false, subjectId: SUBJECT }, false)).toBe(true);
    expect(needsCurrentNotice({ isPrivate: false, subjectId: SUBJECT }, true)).toBe(false);
    expect(needsCurrentNotice({ isPrivate: true, subjectId: SUBJECT }, false)).toBe(false);
    expect(needsCurrentNotice({ isPrivate: null, subjectId: SUBJECT }, false)).toBe(false);
    expect(needsCurrentNotice({ isPrivate: false, subjectId: null }, false)).toBe(false);
  });
});

describe('guardar y borrar', () => {
  it('manda solo los campos de la fecha, nunca la cuenta', async () => {
    const { cloud, rpc } = cloudWith({ data: ID, error: null });
    expect(await saveStudentDate(cloud, input({ id: ID, isPrivate: true }))).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('save_student_date', {
      p_id: ID,
      p_kind: 'partial',
      p_subject: SUBJECT,
      p_day: '2027-02-03',
      p_note: 'Temas 1 a 4',
      p_private: true,
      p_accept_name: false,
    });
    expect(await deleteStudentDate(cloud, ID)).toEqual({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith('delete_student_date', { p_id: ID });
  });

  it('traduce lo que la base rechaza', async () => {
    expect(await saveStudentDate(failing('22023', 'too_many'), input())).toEqual({
      ok: false,
      reason: 'invalid',
      problem: 'too_many',
    });
    expect(await saveStudentDate(failing('22023', 'algo_nuevo'), input())).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(await deleteStudentDate(failing('42501', 'not_found'), ID)).toEqual({
      ok: false,
      reason: 'not_found',
    });
    expect(await deleteStudentDate(failing('42501'), ID)).toEqual({ ok: false, reason: 'device' });
    expect(await saveStudentDate(cloudWith(new Error('sin red')).cloud, input())).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('studentDateProblem', () => {
  const today = '2027-01-15';
  it('un examen pide materia y «otro» no', () => {
    expect(studentDateProblem(input({ subjectId: null }), today)).toBe('subject_required');
    expect(studentDateProblem(input({ kind: 'other', subjectId: null }), today)).toBeNull();
    expect(studentDateProblem(input(), today)).toBeNull();
  });

  it('el día va de hace un año a dentro de dos y tiene que existir', () => {
    for (const day of ['', '2027-02-30', '2026-01-14', '2029-01-15']) {
      expect(studentDateProblem(input({ day }), today), day).toBe('invalid_day');
    }
    for (const day of ['2026-01-15', '2029-01-14']) {
      expect(studentDateProblem(input({ day }), today), day).toBeNull();
    }
  });

  it('la nota topa en 140', () => {
    expect(studentDateProblem(input({ note: 'a'.repeat(140) }), today)).toBeNull();
    expect(studentDateProblem(input({ note: 'a'.repeat(141) }), today)).toBe('invalid_note');
  });
});

describe('la aceptación del nombre', () => {
  const AT = '2027-01-15T18:00:00.123456+00:00';

  it('se lee del servidor con su fecha, y null es que no hay', async () => {
    const { cloud, rpc } = cloudWith({ data: AT, error: null });
    expect(await loadNameConsent(cloud)).toEqual({ ok: true, acceptedAt: AT });
    expect(rpc).toHaveBeenCalledWith('my_student_dates_consent');
    expect(await loadNameConsent(cloudWith({ data: null, error: null }).cloud)).toEqual({
      ok: true,
      acceptedAt: null,
    });
    expect(await loadNameConsent(cloudWith({ data: 'sí', error: null }).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await loadNameConsent(failing('PGRST202'))).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('se retira sin mandar de quién', async () => {
    const { cloud, rpc } = cloudWith({ data: null, error: null });
    expect(await withdrawNameConsent(cloud)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('withdraw_student_dates_consent');
    expect(await withdrawNameConsent(failing('42501'))).toEqual({ ok: false, reason: 'device' });
  });

  it('viaja con la fecha, y la base dice si falta', async () => {
    const { cloud, rpc } = cloudWith({ data: ID, error: null });
    await saveStudentDate(cloud, input({ acceptName: true }));
    expect(rpc).toHaveBeenCalledWith(
      'save_student_date',
      expect.objectContaining({ p_private: false, p_accept_name: true }),
    );
    expect(await saveStudentDate(failing('22023', 'consent_required'), input())).toEqual({
      ok: false,
      reason: 'invalid',
      problem: 'consent_required',
    });
  });

  it('hace falta solo para una fecha que un instructor va a ver por primera vez', () => {
    expect(needsNameConsent(input(), null, false)).toBe(true);
    expect(needsNameConsent(input(), null, true)).toBe(false);
    expect(needsNameConsent(input({ isPrivate: true }), null, false)).toBe(false);
    expect(needsNameConsent({ ...input(), isPrivate: null }, null, false)).toBe(false);
    expect(needsNameConsent(input({ kind: 'other', subjectId: null }), null, false)).toBe(false);
    // Ya estaba visible para esa materia. Cambiar el día no la pide, cambiar de materia sí
    expect(needsNameConsent(input({ day: '2027-02-04' }), date(), false)).toBe(false);
    expect(needsNameConsent(input({ subjectId: OTHER }), date(), false)).toBe(true);
    expect(needsNameConsent(input(), date({ isPrivate: true }), false)).toBe(true);
  });

  it('la frase que se muestra es la que guarda la base', () => {
    const sql = readFileSync('supabase/migrations/20270205000001_student_dates.sql', 'utf8');
    expect(sql).toContain(`'${studentDatesText.calendar.form.accept}'`);
  });
});

describe('quién la ve', () => {
  it('sin elegir una de las dos opciones no se puede mandar', () => {
    const today = '2027-01-15';
    expect(studentDateProblem({ ...input(), isPrivate: null }, today)).toBe('invalid_private');
    expect(
      studentDateProblem({ ...input({ kind: 'other', subjectId: null }), isPrivate: null }, today),
    ).toBe('invalid_private');
    for (const isPrivate of [true, false]) {
      expect(studentDateProblem(input({ isPrivate }), today)).toBeNull();
    }
  });
});

describe('instructorSees', () => {
  it('no ve las privadas ni las que no tienen materia', () => {
    expect(instructorSees(date())).toBe(true);
    expect(instructorSees(date({ isPrivate: true }))).toBe(false);
    expect(instructorSees(date({ kind: 'other', subjectId: null }))).toBe(false);
  });
});

describe('lo último conocido', () => {
  it('se recuerda por cuenta, y otra cuenta en el mismo equipo no lo ve', () => {
    writeCachedDates('ana', [date()]);
    expect(readCachedDates('ana')).toEqual([date()]);
    expect(readCachedDates('beto')).toEqual([]);
    writeCachedDates('beto', []);
    expect(readCachedDates('ana')).toEqual([]);
  });

  it('un valor roto cuenta como vacío', () => {
    localStorage.setItem('studiare.fechas.v1', '{"viewerId":"ana","dates":[{"id":1}]}');
    expect(readCachedDates('ana')).toEqual([]);
    localStorage.setItem('studiare.fechas.v1', 'no es json');
    expect(readCachedDates('ana')).toEqual([]);
  });
});
