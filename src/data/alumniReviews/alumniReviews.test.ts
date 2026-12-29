// La capa de datos de las reseñas de exalumnos. Validación, llamadas a la base y el prototipo que guarda en el navegador
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstAlumniError, validateAlumni, type AlumniValues } from './alumniForm';
import {
  ALUMNI_TEACHERS,
  GENERAL_SURVEY_TEACHERS,
  TEACHER_SURVEYS,
  listAlumniReviews,
  loadAlumniOptions,
  loadAlumniReviews,
  removeAlumniReview,
  setAlumniStatus,
  submitAlumniReview,
  type AlumniReviewInput,
} from './alumniReviews';
import { isAlumniDemo } from './api';
import { ALUMNI_DEMO_OPTIONS, alumniDemoApi, resetAlumniDemo } from './demoStore';

const SUBJECT = '3f0b7c1e-5a52-4c0e-9d5a-0c5a2f1b7d11';
const ID = '8c6a3f2d-7f4b-4b8e-8f11-2d9f5e6a7b01';

const valid: AlumniValues = {
  name: 'Ana Pérez',
  email: '',
  teachers: ['paco_aviles'],
  subjectIds: [SUBJECT],
  rating: 5,
  body: 'Me ayudó mucho a entender',
  research: false,
  researchAsked: true,
  consent: true,
};

const input: AlumniReviewInput = {
  name: 'Ana Pérez',
  email: '',
  teachers: ['paco_aviles'],
  subjectIds: [SUBJECT],
  rating: 5,
  body: 'Me ayudó mucho a entender',
  research: false,
  researchAnswers: null,
  consent: true,
  privacyVersion: '2026-12-15',
};

const cloudWith = (reply: unknown) => {
  const rpc = vi.fn().mockResolvedValue(reply);
  return { rpc, cloud: { rpc } as unknown as Parameters<typeof loadAlumniOptions>[0] };
};

describe('validateAlumni', () => {
  it('acepta la encuesta completa sin correo', () => {
    expect(validateAlumni(valid)).toEqual({});
  });

  it('vacía marca todo menos el correo, y el primero es el nombre', () => {
    const errors = validateAlumni({
      ...valid,
      name: ' ',
      teachers: [],
      subjectIds: [],
      rating: 0,
      body: '',
      research: null,
      consent: false,
    });
    expect(errors).toEqual({
      name: 'name_required',
      teachers: 'teachers_required',
      subjects: 'subjects_required',
      rating: 'rating_required',
      body: 'body_short',
      research: 'research_required',
      consent: 'consent_required',
    });
    expect(firstAlumniError(errors)).toBe('name');
  });

  it('con Sí a Investigación el correo deja de ser opcional', () => {
    expect(validateAlumni({ ...valid, research: true })).toEqual({ email: 'email_for_code' });
    expect(validateAlumni({ ...valid, research: true, email: 'ana@ejemplo.mx' })).toEqual({});
  });

  it('con Sí y las preguntas desplegadas, pide para qué le interesa, y Otro tiene tope', () => {
    const yes = { ...valid, email: 'ana@ejemplo.mx', research: true, researchQuestions: true };
    expect(validateAlumni(yes)).toEqual({ researchInterest: 'research_interest_required' });
    expect(firstAlumniError(validateAlumni(yes))).toBe('researchInterest');
    expect(validateAlumni({ ...yes, researchInterest: 'thesis' })).toEqual({});
    expect(
      validateAlumni({ ...yes, researchInterest: 'other', researchInterestOther: 'a'.repeat(201) }),
    ).toEqual({ researchInterestOther: 'research_other_long' });
    expect(
      validateAlumni({ ...yes, researchInterest: 'other', researchInterestOther: '' }),
    ).toEqual({});
    // Con No, o sin las preguntas en la base, no se piden
    expect(validateAlumni({ ...yes, research: false })).toEqual({});
    expect(validateAlumni({ ...yes, researchQuestions: false })).toEqual({});
  });

  it('si la pregunta no sale, no la exige', () => {
    expect(validateAlumni({ ...valid, research: null, researchAsked: false })).toEqual({});
  });

  it('rechaza un correo mal escrito y datos de contacto en lo que se publica', () => {
    expect(validateAlumni({ ...valid, email: 'ana' })).toEqual({ email: 'email_invalid' });
    expect(validateAlumni({ ...valid, name: 'ana@ejemplo.mx' })).toEqual({ name: 'name_contact' });
    expect(validateAlumni({ ...valid, body: 'Escríbeme a ana@ejemplo.mx' })).toEqual({
      body: 'body_contact',
    });
    expect(validateAlumni({ ...valid, body: 'a'.repeat(501) })).toEqual({ body: 'body_long' });
  });
});

describe('las llamadas a la base', () => {
  it('lee las opciones, y cerrada, sin la función en la base o rota contesta null', async () => {
    // Una base sin la migración de Noé no manda el tutor, y se lee como sin tutor
    const options = { subjects: [{ id: SUBJECT, title: 'Bioquímica' }], researchOpen: true };
    const open = cloudWith({ data: { open: true, ...options, researchDiscountPct: 15 } });
    expect(await loadAlumniOptions(open.cloud)).toEqual({
      subjects: [{ id: SUBJECT, title: 'Bioquímica', teacher: null }],
      researchOpen: true,
      researchDiscountPct: 15,
      // Una base sin 20270212000001 no dice que guarda las preguntas, y no se despliegan
      researchQuestions: false,
    });
    const withQuestions = cloudWith({
      data: { open: true, ...options, researchDiscountPct: 15, researchQuestions: true },
    });
    expect((await loadAlumniOptions(withQuestions.cloud))?.researchQuestions).toBe(true);
    for (const reply of [
      { data: { open: false, subjects: [], researchOpen: false, researchDiscountPct: 0 } },
      { data: null, error: { code: 'PGRST202' } },
      { data: { open: true } },
    ]) {
      expect(await loadAlumniOptions(cloudWith(reply).cloud)).toBeNull();
    }
  });

  it('si no se pudo leer lanza, para no decir que la encuesta está cerrada', async () => {
    const offline = cloudWith({ data: null, error: { code: '', message: 'Failed to fetch' } });
    await expect(loadAlumniOptions(offline.cloud)).rejects.toThrow();
  });

  it('lee el tutor de cada materia, y uno que no conoce cuenta como sin tutor', async () => {
    const OTHER = '00000000-0000-4000-8000-0000000000aa';
    const { cloud } = cloudWith({
      data: {
        open: true,
        subjects: [
          { id: SUBJECT, title: 'Fisiología Médica', teacher: 'noe_ceballos' },
          { id: OTHER, title: 'Otra', teacher: 'alguien_nuevo' },
        ],
        researchOpen: false,
        researchDiscountPct: 0,
      },
    });
    expect((await loadAlumniOptions(cloud))?.subjects).toEqual([
      { id: SUBJECT, title: 'Fisiología Médica', teacher: 'noe_ceballos' },
      { id: OTHER, title: 'Otra', teacher: null },
    ]);
  });

  it('manda la reseña con los nombres de la función, y sin correo manda null', async () => {
    const { rpc, cloud } = cloudWith({ data: { ok: true, research: 'none' } });
    expect(await submitAlumniReview(cloud, input)).toEqual({ ok: true, research: 'none' });
    expect(rpc).toHaveBeenCalledWith('submit_alumni_review', {
      p_name: 'Ana Pérez',
      p_email: null,
      p_teachers: ['paco_aviles'],
      p_subjects: [SUBJECT],
      p_rating: 5,
      p_body: 'Me ayudó mucho a entender',
      p_research: false,
      p_consent: true,
      p_privacy_version: '2026-12-15',
    });
  });

  it('con Sí y respuestas manda los tres parámetros nuevos, y el texto de Otro solo con Otro', async () => {
    const { rpc, cloud } = cloudWith({ data: { ok: true, research: 'joined' } });
    await submitAlumniReview(cloud, {
      ...input,
      email: 'ana@ejemplo.mx',
      research: true,
      researchAnswers: { interest: 'publish', interestOther: 'no va', stage: 'clinical' },
    });
    expect(rpc).toHaveBeenLastCalledWith(
      'submit_alumni_review',
      expect.objectContaining({
        p_research: true,
        p_research_interest: 'publish',
        p_research_interest_other: null,
        p_research_stage: 'clinical',
      }),
    );
    await submitAlumniReview(cloud, {
      ...input,
      email: 'ana@ejemplo.mx',
      research: true,
      researchAnswers: { interest: 'other', interestOther: ' Un congreso ', stage: null },
    });
    expect(rpc).toHaveBeenLastCalledWith(
      'submit_alumni_review',
      expect.objectContaining({
        p_research_interest: 'other',
        p_research_interest_other: 'Un congreso',
        p_research_stage: null,
      }),
    );
    // Con No, las respuestas no viajan aunque hubiera
    await submitAlumniReview(cloud, {
      ...input,
      researchAnswers: { interest: 'thesis', interestOther: '', stage: null },
    });
    expect(Object.keys(rpc.mock.lastCall?.[1] as object)).not.toContain('p_research_interest');
  });

  it.each([
    ['54000', 'rate_limited'],
    ['P0002', 'unavailable'],
    ['PGRST202', 'unavailable'],
    ['22023', 'invalid'],
    ['', 'network'],
    ['XX000', 'failed'],
  ])('el error %s se lee como %s', async (code, reason) => {
    const { cloud } = cloudWith({ data: null, error: { code } });
    expect(await submitAlumniReview(cloud, input)).toEqual({ ok: false, reason });
  });

  it('lee las publicadas de un curso y la lista del admin', async () => {
    const row = {
      display_name: 'Ana Pérez',
      teachers: ['joss_millet'],
      rating: 5,
      body: 'Muy claro todo',
      created_at: '2026-12-16T18:00:00+00:00',
    };
    const shown = await loadAlumniReviews(cloudWith({ data: [row] }).cloud, SUBJECT);
    expect(shown).toHaveLength(1);
    expect(shown?.[0]).toMatchObject({ name: 'Ana Pérez', teachers: ['joss_millet'], rating: 5 });
    const { rpc, cloud } = cloudWith({
      data: [
        {
          ...row,
          id: ID,
          email: 'ana@ejemplo.mx',
          subjects: ['Bioquímica'],
          research: true,
          status: 'pending',
          total: 26,
        },
      ],
    });
    const list = await listAlumniReviews(cloud, 'pending', 1);
    expect(rpc).toHaveBeenCalledWith('admin_list_alumni_reviews', {
      p_status: 'pending',
      p_limit: 25,
      p_offset: 25,
    });
    expect(list).toMatchObject({ ok: true, value: { total: 26, rows: [{ id: ID }] } });
  });

  it('cambia el estado y borra por las funciones del admin', async () => {
    const { rpc, cloud } = cloudWith({ data: true });
    expect(await setAlumniStatus(cloud, ID, 'published')).toEqual({ ok: true, value: true });
    expect(await removeAlumniReview(cloud, ID)).toEqual({ ok: true, value: true });
    expect(rpc.mock.calls).toEqual([
      ['admin_set_alumni_review_status', { p_id: ID, p_status: 'published' }],
      ['admin_remove_alumni_review', { p_id: ID }],
    ]);
    const denied = cloudWith({ data: null, error: { code: '42501' } });
    expect(await removeAlumniReview(denied.cloud, ID)).toEqual({ ok: false, reason: 'not_admin' });
  });
});

describe('el prototipo', () => {
  beforeEach(resetAlumniDemo);
  afterEach(resetAlumniDemo);

  it('nunca es prototipo en producción ni con la nube configurada', () => {
    const cloud = {
      VITE_SUPABASE_URL: 'https://ejemplo.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'sb_publishable_ejemplo',
    };
    expect(isAlumniDemo({ VITE_APP_ENV: 'production' })).toBe(false);
    expect(isAlumniDemo({ VITE_APP_ENV: 'demo' })).toBe(true);
    expect(isAlumniDemo({ VITE_APP_ENV: 'demo', ...cloud })).toBe(false);
  });

  it('una reseña espera aprobación y al publicarla sale en cada materia marcada', async () => {
    const [first, second, third] = ALUMNI_DEMO_OPTIONS.subjects;
    if (!first || !second || !third) throw new Error('faltan materias');
    const has = async (id: string) =>
      (await alumniDemoApi.forSubject(id))?.some((row) => row.name === 'Ana Pérez');
    await alumniDemoApi.submit({ ...input, subjectIds: [first.id, second.id] });
    expect(await has(first.id)).toBe(false);
    const pending = await alumniDemoApi.adminList('pending', 0);
    const row = pending.ok ? pending.value.rows.find((item) => item.name === 'Ana Pérez') : null;
    expect(row?.subjects).toEqual([first.title, second.title]);
    await alumniDemoApi.setStatus(row?.id ?? '', 'published');
    expect(await has(first.id)).toBe(true);
    expect(await has(second.id)).toBe(true);
    expect(await has(third.id)).toBe(false);
    await alumniDemoApi.remove(row?.id ?? '');
    expect(await has(first.id)).toBe(false);
  });
});

it('la encuesta general pregunta por los dos que pidió Ricardo, y Noé tiene la suya', () => {
  expect(GENERAL_SURVEY_TEACHERS).toEqual(['joss_millet', 'paco_aviles']);
  expect(TEACHER_SURVEYS).toEqual(['noe_ceballos']);
  expect(ALUMNI_TEACHERS).toEqual(['joss_millet', 'paco_aviles', 'noe_ceballos']);
});
