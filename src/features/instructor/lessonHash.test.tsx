// @vitest-environment jsdom
// Antes la clase se abría dentro de la página del curso, con su id después de #. Los enlaces de entonces siguen sirviendo y llevan a
// la pantalla de la clase. Al volver de ella, el curso enseña su renglón. La API es de mentira
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fakeApi, ok } from '@/data/instructor/fakeApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { LessonEditorScreen } from './lesson/LessonEditorScreen';
import { SubjectEditorScreen } from './SubjectEditorScreen';

vi.setConfig({ testTimeout: 30_000 });

const text = panelsLaneText.instructor;
const S1 = '11111111-1111-4111-8111-111111111111';
const B1 = '22222222-2222-4222-8222-222222222222';
const L1 = '33333333-3333-4333-8333-333333333333';
const L2 = '44444444-4444-4444-8444-444444444444';
const FROM = { from: 'instructor' };
const TITLES: Record<string, string> = { [L1]: 'Corazón', [L2]: 'Pulmón' };

const lesson = (id: string) => ({
  id,
  title: TITLES[id],
  status: 'draft',
  durationSeconds: null,
  assetCount: 0,
  quizCount: 0,
});
const TREE = {
  id: S1,
  title: 'Anatomía',
  description: '',
  status: 'draft',
  blocks: [
    { id: B1, title: 'Tórax', description: '', status: 'draft', lessons: [lesson(L1), lesson(L2)] },
  ],
};

const scrolled = vi.fn();

beforeEach(() => {
  // jsdom no trae CSS.escape ni scrollIntoView
  vi.stubGlobal('CSS', { escape: (value: string) => value });
  scrolled.mockClear();
  Element.prototype.scrollIntoView = scrolled;
  usePreferences.setState({ role: 'instructor' });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

function open(hash: string) {
  const api = fakeApi({
    getSubject: () => Promise.resolve(ok(TREE)),
    getLesson: (id: string) =>
      Promise.resolve(
        ok({
          id,
          blockId: B1,
          subjectId: S1,
          title: TITLES[id] ?? '',
          description: '',
          durationSeconds: null,
          status: 'draft',
          isFreeSample: false,
          assets: [],
        }),
      ),
  });
  const router = createMemoryRouter(
    [
      { path: '/instructor/materias', element: <p>Mis cursos</p> },
      { path: '/instructor/materias/:subjectId', element: <SubjectEditorScreen api={api} /> },
      {
        path: '/instructor/materias/:subjectId/clases/:lessonId',
        element: <LessonEditorScreen api={api} />,
      },
    ],
    { initialEntries: [{ pathname: text.subjectPath(S1), hash, state: FROM }] },
  );
  render(<RouterProvider router={router} />);
  return { api, router, where: () => router.state.location };
}
const title = (name: string) => screen.findByRole('heading', { level: 1, name });

describe('las direcciones de antes de una clase', () => {
  it('sin nada después de # se queda en el curso y no sube a ningún renglón', async () => {
    const { api, where } = open('');
    await title('Anatomía');
    expect(where().pathname).toBe(text.subjectPath(S1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(scrolled).not.toHaveBeenCalled();
    expect(api.getLesson).not.toHaveBeenCalled();
  });

  it('un enlace con la clase después de # lleva a su pantalla, sin perder de dónde se llegó ni dejar rastro', async () => {
    const { where, router } = open(`#clase-${L2}`);
    await title('Pulmón');
    expect(where()).toMatchObject({
      pathname: text.lessonScreenPath(S1, L2),
      hash: '',
      state: FROM,
    });
    expect(router.state.historyAction).toBe('REPLACE');
    expect(text.lessonPath(S1, L2)).toBe(text.lessonScreenPath(S1, L2));
  });

  it('también cuando ya se está en el curso', async () => {
    const { router } = open('');
    await title('Anatomía');
    await act(() => router.navigate(`${text.subjectPath(S1)}#clase-${L1}`));
    await title('Corazón');
  });

  it('al volver de una clase el curso sube a su renglón y le da el foco', async () => {
    const user = userEvent.setup();
    const { where } = open(`#clase-${L2}`);
    await title('Pulmón');
    await user.click(screen.getByRole('link', { name: text.lessonScreen.back('Anatomía') }));
    await title('Anatomía');
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /^Pulmón/ })).toHaveFocus();
    });
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(where().state).toMatchObject(FROM);
  });
});

describe('al volver del cuestionario de una unidad', () => {
  const back = async (unitId: string) => {
    const shown = open('');
    await title('Anatomía');
    // La clase de antes no gana, porque se viene de la unidad
    await act(() =>
      shown.router.navigate('/instructor/materias', { state: { ...FROM, lesson: L2 } }),
    );
    await act(() =>
      shown.router.navigate(`${text.subjectPath(S1)}?unidad=${unitId}`, {
        state: { ...FROM, lesson: L2 },
      }),
    );
    return shown;
  };

  it('se abren los cuestionarios de esa unidad, una sola vez, y al cerrarlos el foco queda en ella', async () => {
    const user = userEvent.setup();
    const { where, router } = await back(B1);
    const drawer = await screen.findByRole('dialog', { name: 'Tórax' });
    expect(
      within(drawer).getByRole('group', { name: text.subject.blockQuizzesFor('Tórax') }),
    ).toBeVisible();
    await waitFor(() => {
      expect(where()).toMatchObject({ pathname: text.subjectPath(S1), search: '', state: FROM });
    });
    expect(router.state.historyAction).toBe('REPLACE');
    expect(scrolled).not.toHaveBeenCalled();
    await user.click(within(drawer).getByRole('button', { name: text.subject.closeQuizzes }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 3, name: 'Tórax' })).toHaveFocus();
    });
  });

  it('una unidad que ya no está no abre nada, y la dirección queda limpia', async () => {
    const { where } = await back('99999999-9999-4999-8999-999999999999');
    await title('Anatomía');
    await waitFor(() => {
      expect(where().search).toBe('');
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
