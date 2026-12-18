// @vitest-environment jsdom
// El hueco de la clase. Lista los cuestionarios o no pinta nada, y un fallo de red deja reintentar
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LessonQuizSlot } from '@/features/store/LessonQuizSlot';
import { contentLaneText } from '@/i18n/lanes/content';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import type { LoadLessonQuizzes, LoadQuizGradesFn } from './loaders';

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
    expect(screen.getByText(/1 pregunta\. 10 min de tiempo\. De toda la materia/)).toBeVisible();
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
