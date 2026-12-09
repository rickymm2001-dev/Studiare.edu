// @vitest-environment jsdom
// El hueco de la clase. Lista los cuestionarios o no pinta nada, y un fallo de red deja reintentar
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LessonQuizSlot } from '@/features/store/LessonQuizSlot';
import { contentLaneText } from '@/i18n/lanes/content';
import type { LoadLessonQuizzes } from './loaders';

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
      .mockResolvedValueOnce({ ok: true as const, items: [item('a0000000-0000-4000-8000-000000000001')] });
    renderSlot(load);
    expect(await screen.findByRole('alert')).toHaveTextContent(text.slotError);
    await user.click(screen.getByRole('button', { name: text.slotRetry }));
    expect(await screen.findByRole('heading', { name: text.sectionTitle })).toBeVisible();
  });
});
