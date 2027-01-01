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
import { resetFileUploads } from './fileUploads';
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
  resetFileUploads();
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
/** El botón de arriba, que dice que se envía la clase y cuál */
const sendLesson = (title: string) => text.sendOne.named(text.sendOne.lesson.send, title);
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

  /** Empieza a subir un PDF en Corazón y se pasa a Pulmón */
  async function leavingFile() {
    const user = userEvent.setup();
    const held: { finish?: (value: unknown) => void } = {};
    const shown = open(undefined, {
      uploadLessonFile: () =>
        new Promise((resolve) => {
          held.finish = resolve;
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
    const back = async () => {
      await user.click(await inIndex('Corazón'));
      await heading('Corazón');
    };
    return { user, held, back, ...shown };
  }

  it('un archivo PDF que se está subiendo tampoco se corta al salir, y al volver se ve que sigue', async () => {
    const { api, held, back } = await leavingFile();
    // Nadie le pasó cómo cortarla, así que llega completa
    expect(api.uploadLessonFile.mock.calls[0]).toHaveLength(3);
    // La otra clase no la muestra
    expect(screen.queryByRole('button', { name: text.lesson.fileUploading })).toBeNull();
    await back();
    expect(await screen.findByRole('button', { name: text.lesson.fileUploading })).toBeDisabled();
    expect(screen.getByLabelText(text.lesson.fileNameLabel)).toHaveValue('guia');
    const reads = api.getLesson.mock.calls.length;
    act(() => held.finish?.({ ok: true }));
    expect(await screen.findByText(text.lesson.fileUploaded)).toBeVisible();
    // Y la clase se lee otra vez, para que el archivo salga en su lista
    await waitFor(() => {
      expect(api.getLesson.mock.calls.length).toBeGreaterThan(reads);
    });
    expect(api.uploadLessonFile).toHaveBeenCalledTimes(1);
  });

  it('si el archivo no se pudo subir mientras veía otra clase, al volver lo dice y sigue elegido', async () => {
    const { user, api, held, back } = await leavingFile();
    await act(async () => {
      held.finish?.({ ok: false, reason: 'rejected' });
      await Promise.resolve();
    });
    expect(screen.queryByText(text.lesson.fileFailed.rejected)).toBeNull();
    await back();
    expect(await screen.findByText(text.lesson.fileFailed.rejected)).toBeVisible();
    expect(screen.getByLabelText(text.lesson.fileNameLabel)).toHaveValue('guia');
    await user.click(screen.getByRole('button', { name: text.lesson.fileUpload }));
    expect(api.uploadLessonFile).toHaveBeenCalledTimes(2);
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

  it('donde no cabe al lado, el índice llega plegado y su botón lo despliega', async () => {
    const user = userEvent.setup();
    open();
    await heading('Corazón');
    await inIndex('Corazón');
    const fold = within(await index()).getByRole('button', {
      name: text.lessonIndex.where('Tórax', 1, 2),
    });
    const list = document.getElementById(fold.getAttribute('aria-controls') ?? '');
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    // La variante va en este orden. Al revés Tailwind no la escribe y la lista se queda abierta en el teléfono
    expect(list).toHaveClass('@max-4xl:hidden');
    await user.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    expect(list).not.toHaveClass('@max-4xl:hidden');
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

  it('al guardar, el foco regresa al campo donde se estaba escribiendo', async () => {
    const user = userEvent.setup();
    let title = 'Corazón';
    open(`${text.lessonScreenPath(S1, L1)}?vista=datos`, {
      getLesson: (id: string) => Promise.resolve(ok(detail(id, { title }))),
      updateLesson: (_: string, next: string) => {
        title = next;
        return Promise.resolve(ok(true));
      },
    });
    const field = await screen.findByLabelText(text.lesson.titleLabel);
    await user.type(field, ' sano');
    // La barra se va al guardar, así que su botón no puede quedarse con el foco
    await user.click(screen.getByRole('button', { name: t.settings.saveChanges }));
    expect(await screen.findByText(text.saved)).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: t.settings.saveChanges })).toBeNull();
    });
    await waitFor(() => {
      expect(field).toHaveFocus();
    });
  });

  it('un dato que no vale regresa a su pestaña, con su aviso en el campo', async () => {
    const user = userEvent.setup();
    const { api } = open(`${text.lessonScreenPath(S1, L1)}?vista=datos`);
    await user.clear(await screen.findByLabelText(text.lesson.titleLabel));
    await user.click(tab(text.lessonScreen.tabs.video));
    await user.click(screen.getByRole('button', { name: t.settings.saveChanges }));
    // El aviso se pinta antes de que su pestaña vuelva a abrirse, así que se espera a que se vea
    await waitFor(() => {
      expect(screen.getByText(text.lessonScreen.titleNeeded)).toBeVisible();
    });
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
    expect(screen.queryByRole('button', { name: sendLesson('Corazón') })).toBeNull();
    assets = [VIDEO];
    await user.click(await inIndex('Pulmón'));
    await heading('Pulmón');
    await user.click(await inIndex('Corazón'));
    await user.click(await screen.findByRole('button', { name: sendLesson('Corazón') }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('lesson', L1, 'published');
    });
  });

  it('sin video listo ni archivos avisa antes de enviarla, sin impedirlo', async () => {
    const user = userEvent.setup();
    const { api } = open(undefined, {
      setStatus: () => Promise.resolve(ok('pending')),
    });
    await heading('Corazón');
    await screen.findByText(text.lesson.videoEmpty);
    await user.click(
      within(await menu(user, 'Corazón')).getByRole('menuitem', {
        name: text.sendOne.lesson.send,
      }),
    );
    const ask = within(await screen.findByRole('alertdialog'));
    const said = text.bareLesson;
    expect(ask.getByText(`${said.missing('Corazón')} ${said.rule(true)}`)).toBeVisible();
    expect(api.setStatus).not.toHaveBeenCalled();
    await user.click(ask.getByRole('button', { name: said.confirm(true) }));
    expect(await screen.findByText(text.statusSaid.lesson.pending)).toBeVisible();
    expect(api.setStatus).toHaveBeenCalledWith('lesson', L1, 'published');
  });

  describe('si el servidor no acepta el envío', () => {
    /** Contesta cuando la prueba lo dice, para ver dónde está el foco mientras se envía */
    function heldStatus() {
      const held: { answer?: (value: unknown) => void } = {};
      const setStatus = () =>
        new Promise((resolve) => {
          held.answer = resolve;
        });
      return { held, setStatus };
    }
    const closed = async () => {
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(screen.queryByRole('alertdialog')).toBeNull();
      });
    };

    it('tras el aviso de que no lleva nada listo, el foco regresa al botón de arriba', async () => {
      const user = userEvent.setup();
      const { held, setStatus } = heldStatus();
      const { api } = open(undefined, {
        getSubject: () => Promise.resolve(ok(tree({ quizCount: 1 }))),
        setStatus,
      });
      await heading('Corazón');
      const send = await screen.findByRole('button', { name: sendLesson('Corazón') });
      await user.click(send);
      await user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: text.bareLesson.confirm(true),
        }),
      );
      await closed();
      // Mientras se envía no se apaga, así que la pregunta le regresa el foco, y otro toque no lo manda dos veces
      expect(send).toHaveFocus();
      expect(send).toHaveAttribute('aria-disabled', 'true');
      await user.click(send);
      expect(screen.queryByRole('alertdialog')).toBeNull();
      act(() => held.answer?.(fail('invalid', 'needs_content')));
      expect(await screen.findByText(text.hints.needs_content as string)).toBeVisible();
      expect(send).toHaveFocus();
      expect(send).not.toHaveAttribute('aria-disabled');
      expect(api.setStatus).toHaveBeenCalledTimes(1);
    });

    it('tras la pregunta por lo que no se guardó, también', async () => {
      const user = userEvent.setup();
      const { held, setStatus } = heldStatus();
      open(`${text.lessonScreenPath(S1, L1)}?vista=datos`, {
        getSubject: () => Promise.resolve(ok(tree({ hasVideo: true, assetCount: 1 }))),
        getLesson: (id: string) => Promise.resolve(ok(detail(id, { assets: [VIDEO] }))),
        setStatus,
      });
      await user.type(await screen.findByLabelText(text.lesson.titleLabel), ' sano');
      const send = screen.getByRole('button', { name: sendLesson('Corazón') });
      await user.click(send);
      await user.click(
        await screen.findByRole('button', { name: text.lessonScreen.publishAsk.skip(true) }),
      );
      await closed();
      expect(send).toHaveFocus();
      act(() => held.answer?.(fail('network')));
      expect(await screen.findByText(text.failed.network)).toBeVisible();
      expect(send).toHaveFocus();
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
    const sendSaved = async () => {
      await user.click(screen.getByRole('button', { name: sendLesson('Corazón') }));
      await user.click(
        await screen.findByRole('button', { name: text.lessonScreen.publishAsk.skip(true) }),
      );
    };
    await sendSaved();
    expect(await screen.findByText(text.statusSaid.lesson.published)).toBeVisible();
    expect(field).toHaveValue('Corazón sano');
    online = false;
    await sendSaved();
    await waitFor(() => {
      expect(screen.getAllByText(text.stale)[0]).toBeVisible();
    });
    expect(field).toBeVisible();
    expect(field).toHaveValue('Corazón sano');
  });

  /** Una clase con su video y el nombre a medio cambiar */
  async function renaming(overrides: Parameters<typeof fakeApi>[0] = {}) {
    const user = userEvent.setup();
    const shown = open(`${text.lessonScreenPath(S1, L1)}?vista=datos`, {
      getLesson: (id: string) => Promise.resolve(ok(detail(id, { assets: [VIDEO] }))),
      ...overrides,
    });
    await user.type(await screen.findByLabelText(text.lesson.titleLabel), ' sano');
    return { user, ...shown };
  }
  const sendAsk = text.lessonScreen.publishAsk;

  it('enviarla con algo sin guardar pregunta antes, y se puede guardar y enviar de una vez', async () => {
    const order: string[] = [];
    const { user, api } = await renaming({
      updateLesson: () => {
        order.push('guardar');
        return Promise.resolve(ok(true));
      },
      setStatus: () => {
        order.push('enviar');
        return Promise.resolve(ok('pending'));
      },
    });
    await user.click(screen.getByRole('button', { name: sendLesson('Corazón') }));
    const question = await screen.findByRole('dialog', { name: text.unsaved.title });
    expect(question).toHaveAccessibleDescription(sendAsk.body);
    expect(within(question).getByText(sendAsk.keeps(true))).toBeVisible();
    expect(order).toEqual([]);
    // Cancelar no hace nada
    await user.click(within(question).getByText(text.cancel));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(order).toEqual([]);
    await user.click(screen.getByRole('button', { name: sendLesson('Corazón') }));
    await user.click(await screen.findByRole('button', { name: sendAsk.save(true) }));
    expect(await screen.findByText(text.statusSaid.lesson.pending)).toBeVisible();
    expect(order).toEqual(['guardar', 'enviar']);
    expect(api.updateLesson).toHaveBeenCalledWith(L1, 'Corazón sano', '', null);
  });

  it('si lo escrito no se puede guardar, no la envía', async () => {
    const { user, api } = await renaming({
      updateLesson: () => Promise.resolve(fail('network')),
    });
    await user.click(screen.getByRole('button', { name: sendLesson('Corazón') }));
    await user.click(await screen.findByRole('button', { name: sendAsk.save(true) }));
    expect(await screen.findByText(text.failed.network)).toBeVisible();
    expect(api.setStatus).not.toHaveBeenCalled();
  });

  it('la pregunta por lo que no se guardó también avisa que no lleva video listo ni archivos', async () => {
    const user = userEvent.setup();
    open(`${text.lessonScreenPath(S1, L1)}?vista=datos`);
    await user.type(await screen.findByLabelText(text.lesson.titleLabel), ' sano');
    await user.click(
      within(await menu(user, 'Corazón')).getByRole('menuitem', {
        name: text.sendOne.lesson.send,
      }),
    );
    const question = within(await screen.findByRole('dialog', { name: text.unsaved.title }));
    expect(question.getByText(new RegExp(text.bareLesson.rule(true)))).toBeVisible();
  });

  it('mientras guarda lo dice, y un segundo toque no lo manda dos veces', async () => {
    let finish: ((value: unknown) => void) | undefined;
    const { user, api } = await renaming({
      updateLesson: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    const save = screen.getByRole('button', { name: t.settings.saveChanges });
    await user.click(save);
    expect(await screen.findByText(text.saving)).toBeVisible();
    await user.click(save);
    await user.click(screen.getByRole('button', { name: t.settings.discard }));
    expect(screen.getByLabelText(text.lesson.titleLabel)).toHaveValue('Corazón sano');
    expect(api.updateLesson).toHaveBeenCalledTimes(1);
    act(() => finish?.(ok(true)));
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(screen.queryByText(text.saving)).toBeNull();
  });

  describe('con un solo video cargado', () => {
    const withVideo = {
      getLesson: (id: string) => Promise.resolve(ok(detail(id, { assets: [VIDEO] }))),
    };
    const fileFor = (label: string) =>
      screen.findByLabelText(`${text.lesson.videoFileLabel} ${label}`);
    const clip = new File(['x'], 'nuevo.mp4', { type: 'video/mp4' });

    it.each([
      [text.lesson.videoSwapThis, text.lesson.partReplace(1), 1],
      [text.lesson.videoAddOther, text.lesson.partNew(2), 2],
    ])('%s elige el archivo, dice qué va a pasar y sube a su número', async (label, says, part) => {
      const user = userEvent.setup();
      const { api } = open(undefined, withVideo);
      const input = await fileFor(label);
      // Nada que escoger de una lista
      expect(screen.queryByLabelText(text.lesson.partLabel)).toBeNull();
      expect(screen.queryByText(says)).toBeNull();
      fireEvent.change(input, { target: { files: [clip] } });
      expect(await screen.findByText(says)).toBeVisible();
      expect(screen.queryByLabelText(text.lesson.partLabel)).toBeNull();
      const upload = screen.getByRole('button', { name: text.lesson.videoUpload });
      await waitFor(() => {
        expect(upload).toBeEnabled();
      });
      await user.click(upload);
      expect(api.uploadLessonVideo).toHaveBeenCalledWith(
        expect.objectContaining({ part, file: clip }),
      );
    });

    it('cancelar antes de subir regresa a los dos botones, y el foco no se pierde', async () => {
      const user = userEvent.setup();
      const { api } = open(undefined, withVideo);
      fireEvent.change(await fileFor(text.lesson.videoAddOther), { target: { files: [clip] } });
      await user.click(await screen.findByRole('button', { name: text.cancel }));
      expect(await fileFor(text.lesson.videoSwapThis)).toHaveFocus();
      expect(await fileFor(text.lesson.videoAddOther)).toBeInTheDocument();
      expect(api.uploadLessonVideo).not.toHaveBeenCalled();
    });

    it('con una subida por retomar la lista sí sale', async () => {
      open(undefined, {
        ...withVideo,
        lessonVideoStatus: () =>
          Promise.resolve({
            ok: true,
            checked: true,
            parts: [
              {
                job: 'J1',
                part: 1,
                state: 'waiting',
                progress: null,
                expectedSeconds: 600,
                measuredSeconds: null,
                canRestore: false,
                canYoutube: false,
              },
            ],
          }),
      });
      expect(await screen.findByLabelText(text.lesson.partLabel)).toHaveValue('1');
      expect(
        screen.queryByLabelText(`${text.lesson.videoFileLabel} ${text.lesson.videoSwapThis}`),
      ).toBeNull();
    });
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
