// @vitest-environment jsdom
// El hueco de la clase. Lista los cuestionarios o no pinta nada, y un fallo de red deja reintentar
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePreferences } from '@/app/preferences';
import { LessonQuizSlot } from '@/features/store/LessonQuizSlot';
import { contentLaneText } from '@/i18n/lanes/content';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import type { QuizGradeItem } from '@/data/catalog/quizzes';
import type { LoadLessonQuizzes, LoadQuizGradesFn } from './loaders';
import { latestQuizScore, recordQuizScore } from './localQuizScores';

afterEach(cleanup);

const text = contentLaneText.quiz;
const LESSON = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const item = (id: string, extra = {}) => ({
  id,
  title: `Cuestionario ${id.slice(0, 1)}`,
  scope: 'lesson' as const,
  timeLimitSeconds: null,
  questionCount: 3,
  status: 'published' as const,
  ...extra,
});

const renderSlot = (load: LoadLessonQuizzes) =>
  render(
    <MemoryRouter>
      <LessonQuizSlot lessonId={LESSON} loadQuizzes={load} />
    </MemoryRouter>,
  );

describe('LessonQuizSlot', () => {
  it('lista cada cuestionario con sus preguntas, su tiempo y su alcance', async () => {
    renderSlot(() =>
      Promise.resolve({
        ok: true as const,
        items: [
          item('a0000000-0000-4000-8000-000000000001'),
          item('b0000000-0000-4000-8000-000000000002', {
            scope: 'subject',
            timeLimitSeconds: 600,
            questionCount: 1,
            status: 'hidden',
          }),
          item('c0000000-0000-4000-8000-000000000003', { status: 'draft' }),
        ],
      }),
    );
    expect(await screen.findByRole('heading', { name: text.sectionTitle })).toBeVisible();
    expect(screen.getAllByText(text.questions(3), { exact: false })).toHaveLength(2);
    expect(screen.getByText(/1 pregunta\. 10 min de tiempo\. De todo el curso/)).toBeVisible();
    expect(screen.getByText(text.hiddenBadge)).toBeVisible();
    expect(screen.getByText(text.draftBadge)).toBeVisible();
    expect(screen.getAllByRole('link', { name: /Contestar/ })).toHaveLength(3);
  });

  it('sin cuestionarios, sin acceso o en otro dispositivo no pinta nada', async () => {
    for (const reply of [
      { ok: true as const, items: [] },
      { ok: false as const, reason: 'no_access' as const },
      { ok: false as const, reason: 'device' as const },
    ]) {
      const { container, unmount } = renderSlot(() => Promise.resolve(reply));
      await vi.waitFor(() => {
        expect(screen.queryByRole('status')).toBeNull();
      });
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it('un fallo avisa y deja reintentar', async () => {
    const user = userEvent.setup();
    const load = vi
      .fn<LoadLessonQuizzes>()
      .mockResolvedValueOnce({ ok: false as const, reason: 'failed' })
      .mockResolvedValueOnce({
        ok: true as const,
        items: [item('a0000000-0000-4000-8000-000000000001')],
      });
    renderSlot(load);
    expect(await screen.findByRole('alert')).toHaveTextContent(text.slotError);
    await user.click(screen.getByRole('button', { name: text.slotRetry }));
    expect(await screen.findByRole('heading', { name: text.sectionTitle })).toBeVisible();
  });
});

describe('Mis calificaciones desde la clase', () => {
  const BLOCK = '22222222-2222-4222-8222-222222222221';
  const CONTEXT: LessonContext = {
    lessonId: LESSON,
    blockId: BLOCK,
    courseTitle: 'Bloque uno',
    lessonTitle: 'Clase dos',
    subjectName: 'Materia de prueba',
  };
  const oneQuiz: LoadLessonQuizzes = () =>
    Promise.resolve({ ok: true as const, items: [item('a0000000-0000-4000-8000-000000000001')] });
  const gradesOk: LoadQuizGradesFn = () =>
    Promise.resolve({
      ok: true as const,
      grades: { course: { id: BLOCK, title: 'Bloque uno', subjectTitle: 'Materia' }, quizzes: [] },
    });
  const renderWith = (
    loadQuizzes: LoadLessonQuizzes,
    loadGrades: LoadQuizGradesFn,
    lessonContext: LessonContext | null = CONTEXT,
  ) =>
    render(
      <MemoryRouter>
        <LessonQuizSlot
          lessonId={LESSON}
          loadQuizzes={loadQuizzes}
          loadGrades={loadGrades}
          {...(lessonContext ? { lessonContext } : {})}
        />
      </MemoryRouter>,
    );
  const link = () => screen.queryByRole('link', { name: text.history.gradesLink });

  it('con la vista disponible enlaza a las calificaciones del curso y sabe volver a la clase', async () => {
    const loadGrades = vi.fn(gradesOk);
    renderWith(oneQuiz, loadGrades);
    const found = await screen.findByRole('link', { name: text.history.gradesLink });
    expect(found).toHaveAttribute('href', `/calificaciones/${BLOCK}?clase=${LESSON}`);
    expect(loadGrades).toHaveBeenCalledTimes(1);
    expect(loadGrades).toHaveBeenCalledWith(BLOCK);
  });

  it('si el servidor todavía no trae esa vista, o falla, el enlace no sale', async () => {
    for (const reason of ['unavailable', 'failed', 'no_access'] as const) {
      const loadGrades = vi.fn<LoadQuizGradesFn>(() => Promise.resolve({ ok: false, reason }));
      const { unmount } = renderWith(oneQuiz, loadGrades);
      await screen.findByRole('link', { name: /Contestar/ });
      await vi.waitFor(() => {
        expect(loadGrades).toHaveBeenCalledTimes(1);
      });
      await Promise.resolve();
      expect(link()).toBeNull();
      unmount();
    }
    const broken = vi.fn<LoadQuizGradesFn>(() => Promise.reject(new Error('sin red')));
    renderWith(oneQuiz, broken);
    await screen.findByRole('link', { name: /Contestar/ });
    await vi.waitFor(() => {
      expect(broken).toHaveBeenCalledTimes(1);
    });
    expect(link()).toBeNull();
  });

  describe('último resultado', () => {
    const QUIZ = 'a0000000-0000-4000-8000-000000000001';
    const graded = (extra: Partial<QuizGradeItem> = {}): LoadQuizGradesFn => {
      const quiz: QuizGradeItem = {
        id: QUIZ,
        title: 'Cuestionario a',
        scope: 'lesson',
        lessonId: LESSON,
        lessonTitle: 'Clase dos',
        questionCount: 3,
        timeLimitSeconds: null,
        canOpen: true,
        attemptCount: 2,
        bestScore: 90,
        lastScore: 66.67,
        lastAt: '2027-01-20T16:00:00Z',
        attempts: [],
        ...extra,
      };
      return () =>
        Promise.resolve({
          ok: true as const,
          grades: {
            course: { id: BLOCK, title: 'Bloque uno', subjectTitle: 'Materia' },
            quizzes: [quiz],
          },
        });
    };
    const SERVER_AT = Date.parse('2027-01-20T16:00:00Z');
    afterEach(() => {
      usePreferences.setState({ sessionUserId: null });
      localStorage.clear();
    });

    it('no muestra el resultado que dejó otra cuenta en este navegador', async () => {
      usePreferences.setState({ sessionUserId: 'OTRA' });
      recordQuizScore(QUIZ, 40);
      usePreferences.setState({ sessionUserId: null });
      renderWith(oneQuiz, () => Promise.resolve({ ok: false, reason: 'unavailable' }));
      expect(
        await screen.findByRole('link', { name: text.startFor('Cuestionario a') }),
      ).toBeVisible();
      expect(screen.queryByText(text.lastScore(40))).toBeNull();
    });

    it('en un dispositivo donde nunca se contestó, muestra el que guarda el servidor', async () => {
      renderWith(oneQuiz, graded());
      expect(await screen.findByText(text.lastScore(67))).toBeVisible();
      expect(screen.getByRole('link', { name: text.retryFor('Cuestionario a') })).toBeVisible();
      expect(screen.queryByRole('link', { name: text.startFor('Cuestionario a') })).toBeNull();
    });

    it('el del servidor manda sobre uno más viejo de este dispositivo', async () => {
      recordQuizScore(QUIZ, 40, SERVER_AT - 60_000);
      renderWith(oneQuiz, graded());
      expect(await screen.findByText(text.lastScore(67))).toBeVisible();
      expect(screen.queryByText(text.lastScore(40))).toBeNull();
    });

    it('recién contestado aquí, el de este dispositivo es más nuevo y es el que se ve', async () => {
      recordQuizScore(QUIZ, 100, SERVER_AT + 60_000);
      const loadGrades = vi.fn(graded());
      renderWith(oneQuiz, loadGrades);
      await screen.findByRole('link', { name: text.history.gradesLink });
      expect(screen.getByText(text.lastScore(100))).toBeVisible();
      expect(screen.queryByText(text.lastScore(67))).toBeNull();
    });

    it('si el servidor no contesta o no trae la vista, queda el de este dispositivo', async () => {
      recordQuizScore(QUIZ, 75);
      const loadGrades = vi.fn<LoadQuizGradesFn>(() =>
        Promise.resolve({ ok: false, reason: 'unavailable' }),
      );
      renderWith(oneQuiz, loadGrades);
      expect(await screen.findByText(text.lastScore(75))).toBeVisible();
      await vi.waitFor(() => {
        expect(loadGrades).toHaveBeenCalledTimes(1);
      });
      expect(screen.getByText(text.lastScore(75))).toBeVisible();
      expect(screen.getByRole('link', { name: text.retryFor('Cuestionario a') })).toBeVisible();
    });

    it('un cuestionario sin intentos en el servidor ni aquí se ofrece para contestar', async () => {
      renderWith(
        oneQuiz,
        graded({ attemptCount: 0, lastScore: null, lastAt: null, bestScore: null }),
      );
      await screen.findByRole('link', { name: text.history.gradesLink });
      expect(screen.getByRole('link', { name: text.startFor('Cuestionario a') })).toBeVisible();
      expect(screen.queryByText(/Tu último resultado/)).toBeNull();
      expect(screen.queryByText(text.lastDone)).toBeNull();
    });

    it('contestado sin preguntas calificadas dice que ya lo contestaste', async () => {
      renderWith(oneQuiz, graded({ attemptCount: 1, lastScore: null }));
      expect(await screen.findByText(text.lastDone)).toBeVisible();
    });
  });

  it('sin cuestionarios en la clase ni pregunta ni enlaza', async () => {
    const loadGrades = vi.fn(gradesOk);
    const { container } = renderWith(
      () => Promise.resolve({ ok: true as const, items: [] }),
      loadGrades,
    );
    await vi.waitFor(() => {
      expect(screen.queryByRole('status')).toBeNull();
    });
    expect(container).toBeEmptyDOMElement();
    expect(loadGrades).not.toHaveBeenCalled();
  });

  it('sin saber de qué curso es la clase no pregunta ni enlaza', async () => {
    const loadGrades = vi.fn(gradesOk);
    renderWith(oneQuiz, loadGrades, null);
    await screen.findByRole('link', { name: /Contestar/ });
    expect(loadGrades).not.toHaveBeenCalled();
    expect(link()).toBeNull();
  });
});

describe('latestQuizScore', () => {
  const local = (score: number | null, at: number) => ({ score, at });
  it('sin ninguno de los dos no hay resultado', () => {
    expect(latestQuizScore(undefined, undefined)).toBeNull();
  });

  it('con uno solo usa ese', () => {
    expect(latestQuizScore({ score: 80, at: 1000 }, undefined)).toEqual({ score: 80 });
    expect(latestQuizScore(undefined, local(55, 1000))).toEqual({ score: 55 });
  });

  it('con los dos gana el servidor, salvo que el de este dispositivo sea más nuevo', () => {
    expect(latestQuizScore({ score: 80, at: 2000 }, local(55, 1000))).toEqual({ score: 80 });
    expect(latestQuizScore({ score: 80, at: 2000 }, local(55, 2000))).toEqual({ score: 80 });
    expect(latestQuizScore({ score: 80, at: 2000 }, local(55, 3000))).toEqual({ score: 55 });
  });

  it('si el servidor no dice cuándo fue, el de este dispositivo es el que tiene fecha', () => {
    expect(latestQuizScore({ score: 80, at: null }, local(55, 1000))).toEqual({ score: 55 });
    expect(latestQuizScore({ score: 80, at: null }, undefined)).toEqual({ score: 80 });
  });
});
