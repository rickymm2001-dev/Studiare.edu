// @vitest-environment jsdom
// La encuesta de exalumnos, su revisión en Administración y la sección del curso
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import type { AlumniOptions, AlumniReviewsApi } from '@/data/alumniReviews/alumniReviews';
import { ALUMNI_DEMO_OPTIONS, resetAlumniDemo } from '@/data/alumniReviews/demoStore';
import { t } from '@/i18n/es-MX';
import { alumniLaneText as text } from '@/i18n/lanes/alumniReviews';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { AlumniPrototypeScreen } from './AlumniPrototypeScreen';
import { AlumniReviews } from './AlumniReviews';
import { AlumniSurveyScreen } from './AlumniSurveyScreen';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  resetAlumniDemo();
  window.scrollTo = vi.fn();
});
afterEach(cleanup);

const form = text.form;

async function openSurvey(
  options: AlumniOptions | null = ALUMNI_DEMO_OPTIONS,
  submit: AlumniReviewsApi['submit'] = () => Promise.resolve({ ok: true, research: 'none' }),
) {
  render(
    <MemoryRouter>
      <AlumniSurveyScreen api={{ options: () => Promise.resolve(options), submit }} demo={false} />
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1 });
}

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(form.name), '  Ana   Pérez ');
  await user.click(screen.getByRole('checkbox', { name: 'Paco Murguía' }));
  await user.click(screen.getByRole('checkbox', { name: 'Joss Millet' }));
  await user.click(screen.getByRole('checkbox', { name: 'Fisiología' }));
  await user.click(screen.getByRole('checkbox', { name: 'Bioquímica' }));
  await user.click(screen.getByRole('radio', { name: text.rating(4) }));
  await user.type(screen.getByLabelText(form.body), 'Me ayudó mucho a entender');
  await user.click(screen.getByRole('checkbox', { name: form.consent }));
}

describe('la encuesta', () => {
  it('empieza con el aviso de la página nueva y su enlace', async () => {
    await openSurvey();
    const link = screen.getByRole('link', { name: 'www.studiare.com.mx' });
    expect(link).toHaveAttribute('href', 'https://www.studiare.com.mx');
    const title = screen.getByRole('heading', { level: 1, name: text.page.title });
    expect(link.compareDocumentPosition(title)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('manda los dos tutores, todas las materias y las estrellas, sin correo si dice No', async () => {
    const user = userEvent.setup();
    const submit = vi
      .fn<AlumniReviewsApi['submit']>()
      .mockResolvedValue({ ok: true, research: 'none' });
    await openSurvey(ALUMNI_DEMO_OPTIONS, submit);
    await fill(user);
    // Con Sí se despliegan las preguntas del registro, y al cambiar a No se esconden
    const interestGroup = { name: waitlistLaneText.form.interestLegend };
    await user.click(screen.getByRole('radio', { name: form.researchYes }));
    expect(screen.getByRole('radiogroup', interestGroup)).toBeVisible();
    await user.click(screen.getByRole('radio', { name: waitlistLaneText.interests.thesis }));
    await user.click(screen.getByRole('radio', { name: form.researchNo }));
    expect(screen.queryByRole('radiogroup', interestGroup)).toBeNull();
    expect(screen.queryByLabelText(waitlistLaneText.form.stage)).toBeNull();
    await user.click(screen.getByRole('button', { name: form.submit }));
    const idOf = (title: string) =>
      ALUMNI_DEMO_OPTIONS.subjects.find((item) => item.title === title)?.id;
    expect(submit).toHaveBeenCalledWith({
      name: 'Ana Pérez',
      email: '',
      teachers: ['joss_millet', 'paco_aviles'],
      subjectIds: [idOf('Bioquímica'), idOf('Fisiología')],
      rating: 4,
      body: 'Me ayudó mucho a entender',
      research: false,
      researchAnswers: null,
      consent: true,
      privacyVersion: PRIVACY_NOTICE_VERSION,
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: text.done.title('Ana Pérez') }),
    ).toBeVisible();
    expect(screen.queryByText(text.done.researchOffer)).toBeNull();
  });

  it('con Sí pide el correo ahí mismo, no deja enviar sin él y promete el código sin asegurarlo', async () => {
    const user = userEvent.setup();
    const submit = vi
      .fn<AlumniReviewsApi['submit']>()
      .mockResolvedValue({ ok: true, research: 'joined' });
    await openSurvey(ALUMNI_DEMO_OPTIONS, submit);
    expect(screen.getByText(form.researchOffer(15))).toBeVisible();
    await fill(user);
    expect(screen.queryByLabelText(form.researchEmail)).toBeNull();
    await user.click(screen.getByRole('radio', { name: form.researchYes }));
    await user.click(screen.getByRole('button', { name: form.submit }));
    expect(submit).not.toHaveBeenCalled();
    const email = screen.getByLabelText(form.researchEmail);
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription(form.errors.email_for_code);
    await user.type(email, ' Ana@Ejemplo.MX ');
    // Con Sí se despliegan las preguntas de /proximamente/investigacion, y para qué le interesa es obligatoria
    await user.click(screen.getByRole('button', { name: form.submit }));
    expect(submit).not.toHaveBeenCalled();
    const interest = screen.getByRole('radiogroup', { name: waitlistLaneText.form.interestLegend });
    expect(within(interest).getByText(form.errors.research_interest_required)).toBeVisible();
    expect(within(interest).getAllByRole('radio')[0]).toHaveFocus();
    await user.click(
      within(interest).getByRole('radio', { name: waitlistLaneText.interests.other }),
    );
    await user.type(screen.getByLabelText(waitlistLaneText.form.interestOther), ' Un congreso ');
    await user.selectOptions(
      screen.getByLabelText(waitlistLaneText.form.stage),
      waitlistLaneText.stages.clinical,
    );
    await user.click(screen.getByRole('button', { name: form.submit }));
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'ana@ejemplo.mx',
        research: true,
        researchAnswers: { interest: 'other', interestOther: 'Un congreso', stage: 'clinical' },
      }),
    );
    expect(await screen.findByText(text.done.researchOffer)).toBeVisible();
  });

  it('si la base todavía no guarda las preguntas, con Sí no las despliega ni las manda', async () => {
    const user = userEvent.setup();
    const submit = vi
      .fn<AlumniReviewsApi['submit']>()
      .mockResolvedValue({ ok: true, research: 'joined' });
    await openSurvey({ ...ALUMNI_DEMO_OPTIONS, researchQuestions: false }, submit);
    await fill(user);
    await user.click(screen.getByRole('radio', { name: form.researchYes }));
    expect(
      screen.queryByRole('radiogroup', { name: waitlistLaneText.form.interestLegend }),
    ).toBeNull();
    expect(screen.queryByLabelText(waitlistLaneText.form.stage)).toBeNull();
    await user.type(screen.getByLabelText(form.researchEmail), 'ana@ejemplo.mx');
    await user.click(screen.getByRole('button', { name: form.submit }));
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ research: true, researchAnswers: null }),
    );
  });

  it('vacía marca los errores, lleva el foco al nombre y no envía', async () => {
    const user = userEvent.setup();
    const submit = vi.fn<AlumniReviewsApi['submit']>();
    await openSurvey(ALUMNI_DEMO_OPTIONS, submit);
    await user.click(screen.getByRole('button', { name: form.submit }));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByLabelText(form.name)).toHaveFocus();
    for (const code of [
      'teachers_required',
      'subjects_required',
      'rating_required',
      'research_required',
      'consent_required',
    ] as const) {
      expect(screen.getByText(form.errors[code])).toBeVisible();
    }
    expect(screen.getByText(form.errorSummary)).toBeVisible();
  });

  it('sin códigos ofrece avisar y con Investigación cerrada no pregunta', async () => {
    await openSurvey({ ...ALUMNI_DEMO_OPTIONS, researchDiscountPct: 0 });
    expect(screen.getByText(form.researchNoOffer)).toBeVisible();
    expect(screen.queryByText(/%/)).toBeNull();
    cleanup();
    await openSurvey({ ...ALUMNI_DEMO_OPTIONS, researchOpen: false });
    expect(screen.queryByText(form.researchTitle)).toBeNull();
  });

  it('un fallo conserva lo escrito y lo dice, y cerrada no pinta preguntas', async () => {
    const user = userEvent.setup();
    await openSurvey(ALUMNI_DEMO_OPTIONS, () =>
      Promise.resolve({ ok: false, reason: 'rate_limited' }),
    );
    await fill(user);
    await user.click(screen.getByRole('radio', { name: form.researchNo }));
    await user.click(screen.getByRole('button', { name: form.submit }));
    expect(await screen.findByText(form.failures.rate_limited)).toBeVisible();
    expect(screen.getByLabelText(form.body)).toHaveValue('Me ayudó mucho a entender');
    cleanup();
    await openSurvey(null);
    expect(screen.getByRole('heading', { level: 1, name: text.page.closedTitle })).toBeVisible();
    expect(screen.queryByRole('button', { name: form.submit })).toBeNull();
  });

  it('si no se pudo leer lo dice, sin afirmar que está cerrada, y deja volver a intentar', async () => {
    const user = userEvent.setup();
    const options = vi
      .fn<() => Promise<AlumniOptions | null>>()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValue(ALUMNI_DEMO_OPTIONS);
    render(
      <MemoryRouter>
        <AlumniSurveyScreen api={{ options, submit: vi.fn() }} demo={false} />
      </MemoryRouter>,
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.page.failedTitle);
    expect(screen.queryByText(text.page.closedTitle)).toBeNull();
    await user.click(within(alert).getByRole('button', { name: t.states.error.retry }));
    expect(await screen.findByRole('button', { name: form.submit })).toBeVisible();
  });

  it('si el registro de Investigación falló, da el enlace para hacerlo', async () => {
    const user = userEvent.setup();
    await openSurvey(ALUMNI_DEMO_OPTIONS, () => Promise.resolve({ ok: true, research: 'failed' }));
    await user.type(screen.getByLabelText(form.email), 'ana@ejemplo.mx');
    await fill(user);
    await user.click(screen.getByRole('radio', { name: form.researchYes }));
    expect(screen.queryByLabelText(form.researchEmail)).toBeNull();
    await user.click(screen.getByRole('radio', { name: waitlistLaneText.interests.thesis }));
    await user.click(screen.getByRole('button', { name: form.submit }));
    expect(await screen.findByRole('link', { name: text.done.researchLink })).toHaveAttribute(
      'href',
      '/proximamente/investigacion',
    );
  });
});

describe('la encuesta de Noé', () => {
  const noe = text.teacherSurvey.noe_ceballos;

  async function openNoe(
    options: AlumniOptions | null = ALUMNI_DEMO_OPTIONS,
    submit: AlumniReviewsApi['submit'] = () => Promise.resolve({ ok: true, research: 'none' }),
  ) {
    render(
      <MemoryRouter>
        <AlumniSurveyScreen
          api={{ options: () => Promise.resolve(options), submit }}
          demo={false}
          teacher="noe_ceballos"
        />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { level: 1 });
  }

  it('no pregunta quién dio la clase ni las materias, y manda su clave y su materia con Investigación', async () => {
    const user = userEvent.setup();
    const submit = vi
      .fn<AlumniReviewsApi['submit']>()
      .mockResolvedValue({ ok: true, research: 'joined' });
    await openNoe(ALUMNI_DEMO_OPTIONS, submit);
    expect(screen.getByRole('heading', { level: 1, name: noe.title })).toBeVisible();
    expect(screen.getByText(noe.noticeTitle)).toBeVisible();
    expect(screen.queryByRole('group', { name: form.teachers })).toBeNull();
    expect(screen.queryByRole('group', { name: form.subjects })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Fisiología Médica' })).toBeNull();
    expect(screen.getByRole('radiogroup', { name: noe.rating })).toBeVisible();
    expect(screen.getByText(form.researchOffer(15))).toBeVisible();

    await user.type(screen.getByLabelText(form.name), 'Luis Gómez');
    await user.click(screen.getByRole('radio', { name: text.rating(5) }));
    await user.type(screen.getByLabelText(form.body), 'Explica clarísimo y con calma');
    await user.click(screen.getByRole('radio', { name: form.researchYes }));
    await user.type(screen.getByLabelText(form.researchEmail), 'luis@correo.test');
    await user.click(screen.getByRole('radio', { name: waitlistLaneText.interests.publish }));
    await user.click(screen.getByRole('checkbox', { name: form.consent }));
    await user.click(screen.getByRole('button', { name: form.submit }));
    const noeCourse = ALUMNI_DEMO_OPTIONS.subjects.find((item) => item.teacher === 'noe_ceballos');
    expect(submit).toHaveBeenCalledWith({
      name: 'Luis Gómez',
      email: 'luis@correo.test',
      teachers: ['noe_ceballos'],
      subjectIds: [noeCourse?.id],
      rating: 5,
      body: 'Explica clarísimo y con calma',
      research: true,
      researchAnswers: { interest: 'publish', interestOther: '', stage: null },
      consent: true,
      privacyVersion: PRIVACY_NOTICE_VERSION,
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: text.done.title('Luis Gómez') }),
    ).toBeVisible();
    expect(screen.getByText(noe.doneBody)).toBeVisible();
    expect(screen.getByText(text.done.researchOffer)).toBeVisible();
  });

  it('si Noé tiene varias materias la reseña va a todas, sin preguntar', async () => {
    const user = userEvent.setup();
    const submit = vi
      .fn<AlumniReviewsApi['submit']>()
      .mockResolvedValue({ ok: true, research: 'none' });
    const second = {
      id: '99999999-0000-4000-8000-000000000009',
      title: 'Fisiopatología',
      teacher: 'noe_ceballos' as const,
    };
    await openNoe(
      {
        ...ALUMNI_DEMO_OPTIONS,
        researchOpen: false,
        subjects: [...ALUMNI_DEMO_OPTIONS.subjects, second],
      },
      submit,
    );
    expect(screen.queryByRole('group', { name: form.subjects })).toBeNull();
    await user.type(screen.getByLabelText(form.name), 'Ana Ruiz');
    await user.click(screen.getByRole('radio', { name: text.rating(4) }));
    await user.type(screen.getByLabelText(form.body), 'Muy buenas clases de Noé');
    await user.click(screen.getByRole('checkbox', { name: form.consent }));
    await user.click(screen.getByRole('button', { name: form.submit }));
    const noeIds = ALUMNI_DEMO_OPTIONS.subjects
      .filter((item) => item.teacher === 'noe_ceballos')
      .map((item) => item.id);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0]?.[0].subjectIds).toEqual([...noeIds, second.id]);
    expect(submit.mock.calls[0]?.[0].research).toBe(false);
  });

  it('sin cursos de Noé dice que está cerrada, y la general no ofrece los suyos', async () => {
    await openNoe({
      ...ALUMNI_DEMO_OPTIONS,
      subjects: ALUMNI_DEMO_OPTIONS.subjects.filter((item) => item.teacher === null),
    });
    expect(screen.getByRole('heading', { level: 1, name: text.page.closedTitle })).toBeVisible();
    cleanup();
    await openSurvey();
    expect(screen.queryByRole('checkbox', { name: 'Fisiología Médica' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Fisiología' })).toBeVisible();
    expect(screen.getByRole('group', { name: form.teachers })).toBeVisible();
  });
});

describe('el recorrido del prototipo', () => {
  const openTour = (demo: boolean) =>
    render(
      <MemoryRouter initialEntries={['/resena/prototipo']}>
        <Routes>
          <Route path="/resena/prototipo" element={<AlumniPrototypeScreen demo={demo} />} />
          <Route path="/resena" element={<p>encuesta</p>} />
        </Routes>
      </MemoryRouter>,
    );

  it('al publicar una reseña aparece en la materia que marcó, y se puede borrar', async () => {
    const user = userEvent.setup();
    openTour(true);
    const name = 'Alumno de ejemplo';
    await user.selectOptions(await screen.findByLabelText(text.demo.course), 'Anatomía I');
    const course = screen.getByRole('region', { name: text.demo.step2 });
    expect(await within(course).findByText(text.course.empty)).toBeVisible();
    await user.click(await screen.findByRole('button', { name: text.admin.publishFor(name) }));
    expect(await screen.findByText(text.admin.published(name))).toBeVisible();
    expect(await within(course).findByText(name)).toBeVisible();
    expect(within(course).getByText(text.course.withTeachers('Joss Millet'))).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: new RegExp(`^${text.admin.statuses.published}`) }),
    );
    await user.click(await screen.findByRole('button', { name: text.admin.removeFor(name) }));
    await user.click(screen.getByRole('button', { name: text.admin.removeConfirm }));
    expect(await screen.findByText(text.admin.removed(name))).toBeVisible();
    await waitFor(() => {
      expect(within(course).queryByText(name)).toBeNull();
    });
  });

  it('con la base de verdad lleva a la encuesta', () => {
    openTour(false);
    expect(screen.getByText('encuesta')).toBeVisible();
  });
});

describe('la sección del curso', () => {
  it('dice que las estrellas no son de la materia y con quién tomó clase cada quien, y si no se pudo leer no estorba', async () => {
    const { rerender } = render(
      <AlumniReviews
        subjectId="a"
        load={() =>
          Promise.resolve([
            {
              name: 'Ana Pérez',
              teachers: ['joss_millet', 'paco_aviles'],
              rating: 5,
              body: 'Muy claro todo',
              createdAt: '2026-12-16T18:00:00Z',
            },
            {
              name: 'Luis Gómez',
              teachers: ['noe_ceballos'],
              rating: 4,
              body: 'Explica clarísimo',
              createdAt: '2026-12-27T18:00:00Z',
            },
          ])
        }
      />,
    );
    expect(await screen.findByText(text.course.note)).toBeVisible();
    expect(screen.getByRole('img', { name: '5 estrellas' })).toBeVisible();
    expect(screen.getByText('Clases con Joss Millet y Paco Murguía')).toBeVisible();
    expect(screen.getByText('Clases con Noé Ceballos')).toBeVisible();
    rerender(<AlumniReviews key="b" subjectId="b" load={() => Promise.resolve(null)} />);
    await waitFor(() => {
      expect(screen.queryByText(text.course.title)).toBeNull();
    });
  });
});
