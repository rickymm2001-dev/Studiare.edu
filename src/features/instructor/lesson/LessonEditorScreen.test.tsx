// @vitest-environment jsdom
// La pantalla de una clase, con su índice, sus pestañas y su recorrido. Lo más importante es que un video que sube sigue vivo al
// pasar a otra clase, al curso o a otra parte. La API es de mentira y el router es de los que detienen la salida, como el de la app
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Link, Outlet } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import { t } from '@/i18n/es-MX';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { LESSON_TITLE_MAX } from '../lessonLimits';
import { UnsavedChangesArea } from '../unsavedChanges';
import { resetVideoUploadAvailability } from '../videoUploadAvailability';
import { LessonEditorScreen } from './LessonEditorScreen';
import { resetVideoUploads } from './videoUploads';

vi.setConfig({ testTimeout: 30_000 });

const text = panelsLaneText.instructor;
const S1 = '11111111-1111-4111-8111-111111111111';
const B1 = '22222222-2222-4222-8222-222222222222';
const B2 = '2a2a2a2a-2222-4222-8222-222222222222';
const L1 = '33333333-3333-4333-8333-333333333333';
const L2 = '44444444-4444-4444-8444-444444444444';
const L3 = '4b4b4b4b-4444-4444-8444-444444444444';
const Q1 = '55555555-5555-4555-8555-555555555555';
const FROM = { from: 'admin' };

const listed = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id,
  title,
  status: 'draft',
  durationSeconds: null,
  assetCount: 0,
  quizCount: 0,
  hasVideo: false,
  videoPending: false,
  ...extra,
});
const tree = (first: Record<string, unknown> = {}) => ({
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
      lessons: [
        listed(L1, 'Corazón', first),
        listed(L2, 'Pulmón', { status: 'published', hasVideo: true, assetCount: 1 }),
      ],
    },
    {
      id: B2,
      title: 'Abdomen',
      description: '',
      status: 'draft',
      lessons: [listed(L3, 'Hígado', { hasVideo: true })],
    },
  ],
});
const TITLES: Record<string, string> = { [L1]: 'Corazón', [L2]: 'Pulmón', [L3]: 'Hígado' };
const detail = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  blockId: id === L3 ? B2 : B1,
  subjectId: S1,
  title: TITLES[id] ?? '',
  description: '',
  durationSeconds: null,
  status: id === L2 ? 'published' : 'draft',
  isFreeSample: false,
  assets: [],
  ...extra,
});
const VIDEO = {
  id: '88888888-8888-4888-8888-888888888888',
  kind: 'video',
  part: 1,
  title: '',
  durationSeconds: 600,
  source: 'bunny',
};

beforeEach(() => {
  usePreferences.setState({ role: 'instructor' });
});
afterEach(() => {
  cleanup();
  resetVideoUploads();
  resetVideoUploadAvailability();
  sessionStorage.clear();
  localStorage.clear();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

function open(at = text.lessonScreenPath(S1, L1), overrides: Parameters<typeof fakeApi>[0] = {}) {
  const api = fakeApi({
    getSubject: () => Promise.resolve(ok(tree())),
    getLesson: (id: string) => Promise.resolve(ok(detail(id))),
    ...overrides,
  });
  const router = createMemoryRouter(
    [
      {
        element: (
          <UnsavedChangesArea>
            <Link to="/otra">Otra parte</Link>
            <Outlet />
          </UnsavedChangesArea>
        ),
        children: [
          { path: '/otra', element: <p>Otra parte del sitio</p> },
          { path: '/instructor/materias/:subjectId', element: <p>La página del curso</p> },
          {
            path: '/instructor/materias/:subjectId/clases/:lessonId',
            element: <LessonEditorScreen api={api} readDuration={() => Promise.resolve(600)} />,
          },
          {
            path: '/instructor/materias/:subjectId/cuestionarios/:quizId',
            element: <p>La pantalla del cuestionario</p>,
          },
        ],
      },
    ],
    { initialEntries: [at === '' ? '/' : { ...parts(at), state: FROM }] },
  );
  render(<RouterProvider router={router} />);
  return { api, router, where: () => router.state.location };
}
const parts = (at: string) => {
  const [pathname = '', search = ''] = at.split('?');
  return { pathname, search: search === '' ? '' : `?${search}` };
};

const heading = (name: string) => screen.findByRole('heading', { level: 1, name });
const index = () => screen.findByRole('navigation', { name: text.lessonIndex.label });
/** El enlace de una clase en el índice. Su nombre lleva la marca de en qué va */
const inIndex = async (title: string) =>
  within(await index()).getByRole('link', { name: new RegExp(`^${title}`), hidden: true });
const menu = async (user: ReturnType<typeof userEvent.setup>, title: string) => {
  await user.click(screen.getByRole('button', { name: text.subject.lessonMenuFor(title) }));
  return screen.findByRole('menu');
};
/** Una pestaña por su nombre. En el teléfono un pedazo del nombre no se pinta, y va en su propia etiqueta */
const tab = (name: string) => {
  const found = screen.getAllByRole('tab').find((one) => one.textContent.startsWith(name));
  if (!found) throw new Error(`no hay pestaña ${name}`);
  return found;
};
const chooseVideo = () => {
  fireEvent.change(
    screen.getByLabelText(`${text.lesson.videoFileLabel} ${text.lesson.videoChoose}`),
    { target: { files: [new File(['x'], 'clase.mp4', { type: 'video/mp4' })] } },
  );
};

/** Una subida que avanza y termina cuando la prueba lo dice */
function heldUpload() {
  const held: {
    signal?: AbortSignal;
    progress?: (sent: number, total: number) => void;
    finish?: (value: unknown) => void;
  } = {};
  const uploadLessonVideo = (input: {
    signal: AbortSignal;
    onProgress: (sent: number, total: number) => void;
  }) =>
    new Promise((resolve) => {
      held.signal = input.signal;
      held.progress = input.onProgress;
      held.finish = resolve;
    });
  return { held, uploadLessonVideo };
}

describe('una subida de video al cambiar de pantalla', () => {
  async function uploading(overrides: Parameters<typeof fakeApi>[0] = {}) {
    const user = userEvent.setup();
    const { held, uploadLessonVideo } = heldUpload();
    const screenOf = open(undefined, { uploadLessonVideo, ...overrides });
    await heading('Corazón');
    await screen.findByText(text.lesson.videoEmpty);
    chooseVideo();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await screen.findByRole('button', { name: text.lesson.videoCancel });
    act(() => held.progress?.(4, 10));
    return { user, held, ...screenOf };
  }
  const noQuestion = () => {
    expect(screen.queryByText(text.unsaved.title)).toBeNull();
  };

  it('sigue viva al pasar a otra clase, el índice dice cuál sube y al volver se ve en qué va', async () => {
    const { user, held, api } = await uploading();
    expect(await inIndex('Corazón')).toHaveAccessibleName(
      `Corazón${text.lessonIndex.marks.uploading}`,
    );
    await user.click(await inIndex('Pulmón'));
    await heading('Pulmón');
    noQuestion();
    expect(held.signal?.aborted).toBe(false);
    // La otra clase no muestra esa subida, y desde ella se sabe que la primera sigue
    expect(screen.queryByRole('button', { name: text.lesson.videoCancel })).toBeNull();
    expect(await inIndex('Corazón')).toHaveAccessibleName(
      `Corazón${text.lessonIndex.marks.uploading}`,
    );
    act(() => held.progress?.(8, 10));
    await user.click(await inIndex('Corazón'));
    await heading('Corazón');
    expect(await screen.findByRole('button', { name: text.lesson.videoCancel })).toBeVisible();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '8');
    expect(held.signal?.aborted).toBe(false);
    expect(api.uploadLessonVideo).toHaveBeenCalledTimes(1);
  });

  it('sigue viva al volver al curso y al ir a otra parte del sitio, sin preguntar', async () => {
    const { user, held, router } = await uploading();
    await user.click(screen.getByRole('link', { name: text.lessonScreen.back('Anatomía') }));
    expect(await screen.findByText('La página del curso')).toBeVisible();
    noQuestion();
    await user.click(screen.getByRole('link', { name: 'Otra parte' }));
    expect(await screen.findByText('Otra parte del sitio')).toBeVisible();
    noQuestion();
    expect(held.signal?.aborted).toBe(false);
    await act(() => router.navigate(text.lessonScreenPath(S1, L1)));
    expect(await screen.findByRole('button', { name: text.lesson.videoCancel })).toBeVisible();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '4');
  });

  it('sigue viva al cambiar de pestaña', async () => {
    const { user, held } = await uploading();
    await user.click(tab(text.lessonScreen.tabs.data));
    expect(await screen.findByLabelText(text.lesson.titleLabel)).toBeVisible();
    await user.click(tab(text.lessonScreen.tabs.video));
    expect(screen.getByRole('button', { name: text.lesson.videoCancel })).toBeVisible();
    expect(held.signal?.aborted).toBe(false);
  });

  it('si termina mientras se ve otra clase, el índice se pone al día solo', async () => {
    let arrived = false;
    const { user, held } = await uploading({
      getSubject: () => Promise.resolve(ok(tree(arrived ? { hasVideo: true, assetCount: 1 } : {}))),
    });
    await user.click(await inIndex('Pulmón'));
    await heading('Pulmón');
    arrived = true;
    act(() => held.finish?.({ ok: true }));
    await waitFor(async () => {
      expect(await inIndex('Corazón')).toHaveAccessibleName(
        `Corazón${text.lessonIndex.marks.draft}`,
      );
    });
  });

  it('un archivo PDF que se está subiendo tampoco se corta al salir', async () => {
    const user = userEvent.setup();
    let finish: ((value: unknown) => void) | undefined;
    const { api } = open(undefined, {
      uploadLessonFile: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    await heading('Corazón');
    fireEvent.change(
      await screen.findByLabelText(`${text.lesson.fileChooseLabel} ${text.lesson.fileChoose}`),
      { target: { files: [new File(['x'], 'guia.pdf', { type: 'application/pdf' })] } },
    );
    await user.click(screen.getByRole('button', { name: text.lesson.fileUpload }));
    await user.click(await inIndex('Pulmón'));
    await heading('Pulmón');
    noQuestion();
    // Nadie le pasó cómo cortarla, así que llega completa
    expect(api.uploadLessonFile.mock.calls[0]).toHaveLength(3);
    act(() => finish?.({ ok: true }));
  });

  it('mientras sube no se puede eliminar la clase, y dice por qué', async () => {
    const { user } = await uploading();
    const list = await menu(user, 'Corazón');
    const remove = within(list).getByRole('menuitem', {
      name: new RegExp(text.subject.lessonDelete),
    });
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    expect(remove).toHaveTextContent(text.lessonScreen.removeWaits);
  });
});

describe('la pantalla de una clase', () => {
  it('trae su índice con cada clase marcada, la de ahora señalada y lo de dónde se llegó en cada enlace', async () => {
    const user = userEvent.setup();
    const { where } = open();
    await heading('Corazón');
    expect(await inIndex('Corazón')).toHaveAttribute('aria-current', 'page');
    expect(await inIndex('Corazón')).toHaveAccessibleName(
      `Corazón${text.lessonIndex.marks.missing}`,
    );
    const next = await inIndex('Pulmón');
    expect(next).toHaveAccessibleName(`Pulmón${text.lessonIndex.marks.published}`);
    expect(next).not.toHaveAttribute('aria-current');
    // La otra unidad llega cerrada y se abre aparte
    const unit = within(await index()).getByRole('button', {
      name: text.lessonIndex.unitFor('Abdomen', 1),
    });
    expect(unit).toHaveAttribute('aria-expanded', 'false');
    await user.click(unit);
    await user.click(await inIndex('Hígado'));
    await heading('Hígado');
    expect(where()).toMatchObject({ pathname: text.lessonScreenPath(S1, L3), state: FROM });
    expect(await inIndex('Hígado')).toHaveAttribute('aria-current', 'page');
  });

  it('la pestaña va en la dirección, sin perder de dónde se llegó', async () => {
    const user = userEvent.setup();
    const { where } = open();
    await heading('Corazón');
    await user.click(await waitFor(() => tab(text.lessonScreen.tabs.quizzes)));
    expect(await screen.findByText(text.quizzes.empty)).toBeVisible();
    expect(where()).toMatchObject({ search: '?vista=cuestionarios', state: FROM });
    await user.click(tab(text.lessonScreen.tabs.video));
    expect(where().search).toBe('');
  });

  it('un cuestionario nuevo lleva a su pantalla y dice de qué clase viene', async () => {
    const user = userEvent.setup();
    const { where } = open(`${text.lessonScreenPath(S1, L1)}?vista=cuestionarios`, {
      createQuiz: () => Promise.resolve(ok(Q1)),
    });
    await user.type(await screen.findByLabelText(text.quizzes.createTitle), 'Repaso');
    await user.click(screen.getByRole('button', { name: text.quizzes.createButton }));
    expect(await screen.findByText('La pantalla del cuestionario')).toBeVisible();
    expect(where()).toMatchObject({ search: `?clase=${L1}`, state: FROM });
  });

  it('cambiar el nombre se guarda en la barra, que se ve desde cualquier pestaña', async () => {
    const user = userEvent.setup();
    const { api } = open();
    await heading('Corazón');
    await user.click(
      within(await menu(user, 'Corazón')).getByRole('menuitem', {
        name: text.lessonScreen.rename,
      }),
    );
    const field = await screen.findByLabelText(text.lesson.titleLabel);
    await waitFor(() => {
      expect(field).toHaveFocus();
    });
    await user.clear(field);
    await user.type(field, 'Corazón sano');
    await user.click(tab(text.lessonScreen.tabs.video));
    await user.click(screen.getByRole('button', { name: t.settings.saveChanges }));
    await waitFor(() => {
      expect(api.updateLesson).toHaveBeenCalledWith(L1, 'Corazón sano', '', null);
    });
    expect(await screen.findByText(text.saved)).toBeVisible();
  });

  it('un dato que no vale regresa a su pestaña, con su aviso en el campo', async () => {
    const user = userEvent.setup();
    const { api } = open(`${text.lessonScreenPath(S1, L1)}?vista=datos`);
    await user.clear(await screen.findByLabelText(text.lesson.titleLabel));
    await user.click(tab(text.lessonScreen.tabs.video));
    await user.click(screen.getByRole('button', { name: t.settings.saveChanges }));
    expect(await screen.findByText(text.lessonScreen.titleNeeded)).toBeVisible();
    expect(screen.getByLabelText(text.lesson.titleLabel)).toBeInvalid();
    expect(api.updateLesson).not.toHaveBeenCalled();
  });

  it('pasar a otra clase con algo escrito sin guardar pregunta antes', async () => {
    const user = userEvent.setup();
    open(`${text.lessonScreenPath(S1, L1)}?vista=datos`);
    await user.type(await screen.findByLabelText(text.lesson.titleLabel), ' sano');
    await user.click(await inIndex('Pulmón'));
    expect(await screen.findByText(text.unsaved.title)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.unsaved.stay }));
    expect(screen.getByLabelText(text.lesson.titleLabel)).toHaveValue('Corazón sano');
    await user.click(await inIndex('Pulmón'));
    await user.click(await screen.findByRole('button', { name: text.unsaved.leave }));
    await heading('Pulmón');
  });

  it('un borrador vacío no ofrece enviarse, y con su video sí', async () => {
    const user = userEvent.setup();
    let assets: unknown[] = [];
    const { api } = open(undefined, {
      getLesson: (id: string) => Promise.resolve(ok(detail(id, { assets }))),
    });
    await heading('Corazón');
    await screen.findByText(text.lesson.videoEmpty);
    expect(screen.queryByRole('button', { name: text.submitFor('Corazón') })).toBeNull();
    assets = [VIDEO];
    await user.click(await inIndex('Pulmón'));
    await heading('Pulmón');
    await user.click(await inIndex('Corazón'));
    await user.click(await screen.findByRole('button', { name: text.submitFor('Corazón') }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('lesson', L1, 'published');
    });
  });

  it('enviarla vuelve a leer la clase sin borrar lo que se estaba escribiendo, y si esa lectura falla tampoco', async () => {
    const user = userEvent.setup();
    let online = true;
    open(`${text.lessonScreenPath(S1, L1)}?vista=datos`, {
      getLesson: (id: string) =>
        Promise.resolve(online ? ok(detail(id, { assets: [VIDEO] })) : fail('network')),
    });
    const field = await screen.findByLabelText(text.lesson.titleLabel);
    expect(field).toHaveAttribute('maxlength', String(LESSON_TITLE_MAX));
    await user.type(field, ' sano');
    await user.click(screen.getByRole('button', { name: text.submitFor('Corazón') }));
    expect(await screen.findByText(text.published)).toBeVisible();
    expect(field).toHaveValue('Corazón sano');
    online = false;
    await user.click(screen.getByRole('button', { name: text.submitFor('Corazón') }));
    await waitFor(() => {
      expect(screen.getAllByText(text.stale)[0]).toBeVisible();
    });
    expect(field).toBeVisible();
    expect(field).toHaveValue('Corazón sano');
  });

  it('esconder pregunta antes', async () => {
    const user = userEvent.setup();
    const { api } = open(text.lessonScreenPath(S1, L2));
    await heading('Pulmón');
    await screen.findByText(text.lesson.videoEmpty);
    await user.click(within(await menu(user, 'Pulmón')).getByRole('menuitem', { name: text.hide }));
    const ask = await screen.findByRole('alertdialog');
    expect(api.setStatus).not.toHaveBeenCalled();
    await user.click(within(ask).getByRole('button', { name: text.hideConfirm }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('lesson', L2, 'hidden');
    });
  });

  it('borrar un borrador regresa al curso sin preguntar por lo escrito', async () => {
    const user = userEvent.setup();
    const { api, where } = open(`${text.lessonScreenPath(S1, L1)}?vista=datos`);
    await user.type(await screen.findByLabelText(text.lesson.titleLabel), ' sano');
    await user.click(
      within(await menu(user, 'Corazón')).getByRole('menuitem', {
        name: text.subject.lessonDelete,
      }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: text.deleteConfirm,
      }),
    );
    expect(await screen.findByText('La página del curso')).toBeVisible();
    expect(api.deleteItem).toHaveBeenCalledWith('lesson', L1);
    expect(screen.queryByText(text.unsaved.title)).toBeNull();
    expect(where().state).toEqual(FROM);
  });

  it('un enlace con otro curso lleva al de la clase', async () => {
    const { where } = open(text.lessonScreenPath('otro-curso', L1));
    await heading('Corazón');
    expect(where()).toMatchObject({ pathname: text.lessonScreenPath(S1, L1), state: FROM });
  });

  it('si el curso no se puede leer, la clase se edita igual', async () => {
    open(undefined, { getSubject: () => Promise.resolve(fail('network')) });
    await heading('Corazón');
    expect(await screen.findByText(text.lessonScreen.indexFailed)).toBeVisible();
    expect(await screen.findByText(text.lesson.videoEmpty)).toBeVisible();
  });
});

describe('el recorrido de la clase', () => {
  const copy = text.lessonTour;

  it('pasa por cinco partes, resalta la que toca y termina en el botón que lo empezó', async () => {
    const user = userEvent.setup();
    open(`${text.lessonScreenPath(S1, L1)}?vista=datos`);
    await heading('Corazón');
    const tour = within(await index()).getByRole('button', { name: text.lessonIndex.tour });
    await user.click(tour);
    const targets = [
      [copy.index, () => document.getElementById('clase-indice')],
      [copy.tabs, () => screen.getByRole('tablist', { hidden: true })],
      [copy.video, () => document.getElementById('clase-video')],
      [copy.files, () => document.getElementById('clase-archivos')],
      [copy.status, () => document.getElementById('clase-estado')],
    ] as const;
    for (const [at, [words, target]] of targets.entries()) {
      const bubble = await screen.findByRole('dialog', { name: copy.label });
      expect(await within(bubble).findByText(words)).toBeVisible();
      expect(within(bubble).getByText(copy.step(at + 1, 5))).toBeVisible();
      expect(target()?.style.outline).toContain('solid');
      await user.click(
        within(bubble).getByRole('button', { name: at === 4 ? copy.done : copy.next }),
      );
      await waitFor(() => {
        expect(target()?.style.outline).not.toContain('solid');
      });
    }
    expect(screen.queryByRole('dialog', { name: copy.label })).toBeNull();
    await waitFor(() => {
      expect(tour).toHaveFocus();
    });
  });

  it('se puede saltar, regresar un paso y cerrar con Escape', async () => {
    const user = userEvent.setup();
    open();
    await heading('Corazón');
    const tour = within(await index()).getByRole('button', { name: text.lessonIndex.tour });
    await user.click(tour);
    expect(screen.queryByRole('button', { name: copy.previous })).toBeNull();
    await user.click(await screen.findByRole('button', { name: copy.next }));
    await user.click(screen.getByRole('button', { name: copy.previous }));
    expect(screen.getByText(copy.step(1, 5))).toBeVisible();
    await user.click(screen.getByRole('button', { name: copy.skip }));
    expect(screen.queryByText(copy.step(1, 5))).toBeNull();
    await user.click(tour);
    await screen.findByText(copy.step(1, 5));
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByText(copy.step(1, 5))).toBeNull();
    });
  });
});
