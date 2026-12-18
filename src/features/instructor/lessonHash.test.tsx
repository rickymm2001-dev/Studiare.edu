// @vitest-environment jsdom
// La clase abierta vive en la dirección después de #. Llegar por el enlace de una clase la abre ahí mismo y le da el
// foco, y abrir otra la esconde sin desmontarla, para no cortar un video que sube ni perder lo escrito. La API es de
// mentira
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { SubjectEditorScreen } from './SubjectEditorScreen';

vi.setConfig({ testTimeout: 30_000 });

const text = panelsLaneText.instructor;
const S1 = '11111111-1111-4111-8111-111111111111';
const B1 = '22222222-2222-4222-8222-222222222222';
const L1 = '33333333-3333-4333-8333-333333333333';
const L2 = '44444444-4444-4444-8444-444444444444';

const lesson = (id: string, title: string) => ({
  id,
  title,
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
    {
      id: B1,
      title: 'Tórax',
      description: '',
      status: 'draft',
      lessons: [lesson(L1, 'Corazón'), lesson(L2, 'Pulmón')],
    },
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
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  usePreferences.setState(DEFAULT_PREFERENCES);
});

function open(at: string, overrides: Parameters<typeof fakeApi>[0] = {}) {
  const api = fakeApi({
    getSubject: () => Promise.resolve(ok(TREE)),
    getLesson: (id: string) =>
      Promise.resolve(
        ok({
          id,
          blockId: B1,
          subjectId: S1,
          title: id === L1 ? 'Corazón' : 'Pulmón',
          description: '',
          durationSeconds: null,
          status: 'draft',
          isFreeSample: false,
          assets: [],
        }),
      ),
    ...overrides,
  });
  const router = createMemoryRouter(
    [
      {
        path: `${panelsNav.paths.instructor}/materias/:subjectId`,
        element: <SubjectEditorScreen api={api} />,
      },
    ],
    { initialEntries: [at] },
  );
  render(<RouterProvider router={router} />);
  const where = () => `${router.state.location.pathname}${router.state.location.hash}`;
  return { api, router, where };
}

/** El renglón que abre una clase. Su nombre junta el título con lo que trae adentro */
const row = (title: string) =>
  screen.findByRole('button', {
    name: new RegExp(`^${title}\\s*${text.subject.lessonMeta(0, 0)}$`),
  });
/** Lo de adentro de una clase, por el id que anuncia su botón */
const body = (button: HTMLElement) =>
  document.getElementById(button.getAttribute('aria-controls') ?? '') as HTMLElement;

/** Al llegar por el enlace, el foco pasa al renglón un cuadro después. Escribir antes mandaría las teclas al botón */
const arrived = async () => {
  const button = await row('Corazón');
  await waitFor(() => {
    expect(button).toHaveFocus();
  });
};

describe('la clase abierta desde la dirección', () => {
  it('sin nada después de # no abre ni pide ninguna clase', async () => {
    const { api } = open(text.subjectPath(S1));
    const first = await row('Corazón');
    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(await row('Pulmón')).toHaveAttribute('aria-expanded', 'false');
    expect(body(first)).not.toBeVisible();
    expect(api.getLesson).not.toHaveBeenCalled();
    expect(scrolled).not.toHaveBeenCalled();
  });

  it('el enlace de una clase la abre, la sube a la vista y le da el foco', async () => {
    const { api } = open(text.lessonPath(S1, L2));
    const button = await row('Pulmón');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(body(button)).toBeVisible();
    await waitFor(() => {
      expect(button).toHaveFocus();
    });
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(api.getLesson).toHaveBeenCalledExactlyOnceWith(L2);
    expect(await row('Corazón')).toHaveAttribute('aria-expanded', 'false');
  });

  it('abrir una clase la pone en la dirección y volver a tocarla la quita', async () => {
    const user = userEvent.setup();
    const { where } = open(text.subjectPath(S1));
    const button = await row('Corazón');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(where()).toBe(text.lessonPath(S1, L1));
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(where()).toBe(text.subjectPath(S1));
  });

  it('al abrir otra, la primera se esconde pero sigue puesta con lo que se estaba escribiendo', async () => {
    const user = userEvent.setup();
    const { api } = open(text.lessonPath(S1, L1));
    const first = await row('Corazón');
    const second = await row('Pulmón');
    const field = await screen.findByLabelText(text.lesson.fileNameLabel);
    await arrived();
    await user.type(field, 'Apuntes a medias');
    await user.click(second);
    expect(second).toHaveAttribute('aria-expanded', 'true');
    expect(first).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => {
      expect(api.getLesson).toHaveBeenCalledWith(L2);
    });
    // Es el mismo campo, escondido, no uno nuevo
    expect(body(first)).toContainElement(field);
    expect(field).not.toBeVisible();
    await user.click(first);
    expect(body(first)).toContainElement(field);
    expect(field).toBeVisible();
    expect(field).toHaveValue('Apuntes a medias');
    expect(api.getLesson.mock.calls.filter(([id]) => id === L1)).toHaveLength(1);
  });

  it('publicar vuelve a leer el curso sin cerrar la clase ni borrar lo que se estaba escribiendo', async () => {
    const user = userEvent.setup();
    const { api } = open(text.lessonPath(S1, L1));
    const field = await screen.findByLabelText(text.lesson.fileNameLabel);
    await arrived();
    await user.type(field, 'Apuntes a medias');
    await user.click(screen.getByRole('button', { name: text.submitFor('Pulmón') }));
    expect(await screen.findByText(text.published)).toBeVisible();
    await waitFor(() => {
      expect(api.getSubject).toHaveBeenCalledTimes(2);
    });
    expect(body(await row('Corazón'))).toContainElement(field);
    expect(field).toBeVisible();
    expect(field).toHaveValue('Apuntes a medias');
  });

  it('si al volver a leer el curso falla, lo dice y deja la clase abierta con lo que se estaba escribiendo', async () => {
    const user = userEvent.setup();
    const getSubject = vi
      .fn()
      .mockResolvedValueOnce(ok(TREE))
      .mockResolvedValueOnce(fail('network'))
      .mockResolvedValue(ok(TREE));
    open(text.lessonPath(S1, L1), { getSubject });
    const field = await screen.findByLabelText(text.lesson.fileNameLabel);
    await arrived();
    await user.type(field, 'Apuntes a medias');
    await user.click(screen.getByRole('button', { name: text.submitFor('Pulmón') }));
    expect(await screen.findByText(text.stale)).toBeVisible();
    expect(screen.getByText(text.published)).toBeVisible();
    expect(field).toBeVisible();
    expect(field).toHaveValue('Apuntes a medias');
    await user.click(screen.getByRole('button', { name: text.retry }));
    await waitFor(() => {
      expect(screen.queryByText(text.stale)).not.toBeInTheDocument();
    });
    expect(field).toHaveValue('Apuntes a medias');
  });

  it('al borrar una clase el foco pasa al título de su unidad', async () => {
    const user = userEvent.setup();
    const { where } = open(text.lessonPath(S1, L1));
    const button = await row('Corazón');
    const inside = within(body(button));
    await user.click(await inside.findByText(text.lesson.dataTitle));
    await user.click(inside.getByRole('button', { name: text.deleteFor('Corazón') }));
    await user.click(inside.getByRole('button', { name: text.deleteConfirm }));
    expect(await screen.findByText(text.deleted)).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 3, name: 'Tórax' })).toHaveFocus();
    });
    expect(where()).toBe(text.subjectPath(S1));
  });

  it('una dirección nueva dentro de la misma página cambia la clase abierta', async () => {
    const { router } = open(text.lessonPath(S1, L1));
    const first = await row('Corazón');
    expect(first).toHaveAttribute('aria-expanded', 'true');
    await act(() => router.navigate(text.lessonPath(S1, L2)));
    expect(await row('Pulmón')).toHaveAttribute('aria-expanded', 'true');
    expect(first).toHaveAttribute('aria-expanded', 'false');
  });

  it('una clase que no es del curso no abre nada ni rompe la página', async () => {
    const { api } = open(text.lessonPath(S1, '99999999-9999-4999-8999-999999999999'));
    expect(await row('Corazón')).toHaveAttribute('aria-expanded', 'false');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.getLesson).not.toHaveBeenCalled();
    expect(scrolled).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, name: 'Anatomía' })).toBeVisible();
  });
});
