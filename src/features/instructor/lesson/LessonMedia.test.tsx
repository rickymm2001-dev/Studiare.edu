// @vitest-environment jsdom
// El video, los archivos, los datos y los cuestionarios de una clase dentro de su pantalla, con una API falsa. Cada cambio vuelve a
// leer la clase y el curso, que es lo que dice su índice. El índice, las pestañas y lo que pasa al salir están en
// LessonEditorScreen.test.tsx, y las preguntas de un cuestionario en QuizEditorScreen.test.tsx
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, type Location } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fakeApi, ok } from '@/data/instructor/fakeApi';
import type * as CloudClient from '@/data/cloud/client';
import type { Playback, PlaybackResult } from '@/data/video/lessonVideo';
import { t } from '@/i18n/es-MX';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { resetVideoUploadAvailability } from '../videoUploadAvailability';
import { resetFileUploads } from './fileUploads';
import { LessonEditorScreen } from './LessonEditorScreen';
import { resumeUntil } from './lessonVideo';
import { resetVideoUploads } from './videoUploads';

// La nube que ve el reproductor. Casi siempre no hay. Una prueba pone una falsa para ver si el reproductor del panel
// manda avance por el camino de siempre (getCloud y la función lesson-progress)
const playerCloud = vi.hoisted((): { current: unknown } => ({ current: null }));
vi.mock('@/data/cloud/client', async (importOriginal) => ({
  ...(await importOriginal<typeof CloudClient>()),
  getCloud: () => playerCloud.current,
}));

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  usePreferences.setState({ role: 'instructor' });
});
afterEach(() => {
  cleanup();
  // Las subidas viven fuera de la pantalla, así que la de una prueba no pasa a la otra
  resetVideoUploads();
  resetFileUploads();
  vi.restoreAllMocks();
  playerCloud.current = null;
  // Lo que el panel recuerda de las subidas incompletas vive en la pestaña
  sessionStorage.clear();
  localStorage.clear();
  // Y si la subida de video ya contestó que no está lista vive en la página
  resetVideoUploadAvailability();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

const text = panelsLaneText.instructor;

const S1 = '11111111-1111-4111-8111-111111111111';
const B1 = '22222222-2222-4222-8222-222222222222';
const L1 = '33333333-3333-4333-8333-333333333333';
const Q1 = '55555555-5555-4555-8555-555555555555';
const A1 = '66666666-6666-4666-8666-666666666666';
const A2 = '88888888-8888-4888-8888-888888888888';
/** El id que devuelve la API falsa al crear algo */
const CREATED = '00000000-0000-4000-8000-000000000001';

const LESSON = {
  id: L1,
  blockId: B1,
  subjectId: S1,
  title: 'Corazón',
  description: '',
  durationSeconds: 600,
  status: 'draft',
  isFreeSample: false,
  assets: [
    { id: A1, kind: 'pdf', part: 1, title: 'Apuntes', durationSeconds: null, source: 'storage' },
  ],
};
/** El curso, con esa sola clase en el estado que se pida */
const courseWith = (status: string) => ({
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
        {
          id: L1,
          title: 'Corazón',
          status,
          durationSeconds: 600,
          assetCount: 1,
          quizCount: 0,
          hasVideo: false,
          videoPending: false,
        },
      ],
    },
  ],
});
const VIDEO = {
  id: A2,
  kind: 'video',
  part: 1,
  title: 'Corazón',
  durationSeconds: 600,
  source: 'bunny',
};
const QUIZ = {
  id: Q1,
  title: 'Repaso',
  status: 'draft',
  timeLimitSeconds: null,
  questionCount: 0,
};

const withLesson = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({
    getSubject: () => Promise.resolve(ok(courseWith('draft'))),
    getLesson: () => Promise.resolve(ok(LESSON)),
    ...overrides,
  });
const withQuiz = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
  withLesson({ listQuizzes: () => Promise.resolve(ok([QUIZ])), ...overrides });

/** A dónde llevó lo que se tocó */
function Where() {
  const { pathname, search, state } = useLocation() as Location<unknown>;
  return (
    <output aria-label="dirección">{`${pathname}${search} ${JSON.stringify(state ?? null)}`}</output>
  );
}
/** De qué panel se llegó a la clase */
const FROM = { from: 'admin' };

/** Lo que en la página real hace el navegador. Aquí se inyecta, para no depender de un video ni de la nube */
interface Tools {
  readDuration?: (file: Blob) => Promise<number | null>;
  loadPlayback?: (lessonId: string, part: number) => Promise<PlaybackResult>;
}

/** La clase en su pantalla, en la pestaña del video si no se pide otra */
function open(
  api: ReturnType<typeof fakeApi>,
  tools: Tools = {},
  view?: 'datos' | 'cuestionarios',
) {
  const before = api.getSubject.mock.calls.length;
  render(
    <MemoryRouter
      initialEntries={[
        {
          pathname: text.lessonScreenPath(S1, L1),
          search: view ? `?vista=${view}` : '',
          state: FROM,
        },
      ]}
    >
      <Routes>
        <Route
          path="/instructor/materias/:subjectId/clases/:lessonId"
          element={
            <LessonEditorScreen
              api={api}
              // Sin dato, como un archivo que el navegador no sabe leer
              readDuration={tools.readDuration ?? (() => Promise.resolve(null))}
              loadPlayback={tools.loadPlayback}
            />
          }
        />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
  return {
    /** Cuántas veces se volvió a leer el curso después de abrir. Cada cambio de la clase lo pide una vez */
    rereads: () => api.getSubject.mock.calls.length - before - 1,
  };
}

/** El aviso de una acción empieza con este texto. Después puede traer lo que pasó con la duración */
const noteStarting = (start: string) => screen.findByText((content) => content.startsWith(start));

/** Pasa a otra pestaña de la clase. En el teléfono un pedazo de su nombre no se pinta, así que se busca por cómo empieza */
async function goTo(user: UserEvent, name: string) {
  const found = screen.getAllByRole('tab').find((one) => one.textContent.startsWith(name));
  if (!found) throw new Error(`no hay pestaña ${name}`);
  await user.click(found);
}
const tabs = text.lessonScreen.tabs;

describe('los datos de la clase', () => {
  it('guardan la duración en segundos', async () => {
    const api = withLesson();
    const user = userEvent.setup();
    const { rereads } = open(api, {}, 'datos');
    const minutes = await screen.findByLabelText(text.lesson.minutesLabel);
    expect(minutes).toHaveValue('10');
    await user.clear(minutes);
    await user.type(minutes, '12');
    await user.click(screen.getByRole('button', { name: t.settings.saveChanges }));
    await waitFor(() => {
      expect(api.updateLesson).toHaveBeenCalledWith(L1, 'Corazón', '', 720);
    });
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(rereads()).toBe(1);
  });

  it('rechaza una duración que no es número', async () => {
    const api = withLesson();
    const user = userEvent.setup();
    open(api, {}, 'datos');
    const minutes = await screen.findByLabelText(text.lesson.minutesLabel);
    await user.clear(minutes);
    await user.type(minutes, 'abc');
    await user.click(screen.getByRole('button', { name: t.settings.saveChanges }));
    expect(await screen.findByText(text.hints.invalid_duration as string)).toBeVisible();
    expect(minutes).toBeInvalid();
    expect(api.updateLesson).not.toHaveBeenCalled();
  });
});

describe('los archivos de la clase', () => {
  it('sube un archivo y avisa cuando el servidor lo rechaza por tipo', async () => {
    const api = withLesson({
      uploadLessonFile: () => Promise.resolve({ ok: false, reason: 'type' }),
    });
    const user = userEvent.setup();
    const { rereads } = open(api);
    await screen.findByText('Apuntes');
    const input = screen.getByLabelText(`${text.lesson.fileChooseLabel} ${text.lesson.fileChoose}`);
    fireEvent.change(input, { target: { files: [new File(['x'], 'raro.bin')] } });
    await user.click(screen.getByRole('button', { name: text.lesson.fileUpload }));
    expect(await screen.findByText(text.lesson.fileFailed.type)).toBeVisible();
    expect(rereads()).toBe(0);
  });

  const fileInput = () =>
    screen.getByLabelText(`${text.lesson.fileChooseLabel} ${text.lesson.fileChoose}`);
  /** Un archivo del tamaño pedido sin llenar la memoria de bytes */
  const sized = (name: string, type: string, megabytes: number) => {
    const file = new File(['x'], name, { type });
    Object.defineProperty(file, 'size', { value: megabytes * 1024 * 1024 });
    return file;
  };

  it('sin nombre escrito, el archivo se llama como el archivo pero sin su extensión', async () => {
    const api = withLesson();
    const user = userEvent.setup();
    open(api);
    await screen.findByText('Apuntes');
    const file = new File(['x'], 'Guía de estudio v2.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await user.click(screen.getByRole('button', { name: text.lesson.fileUpload }));
    await waitFor(() => {
      expect(api.uploadLessonFile).toHaveBeenCalledWith(L1, file, 'Guía de estudio v2');
    });
  });

  it('un archivo que es pura extensión conserva su nombre, y el nombre escrito manda', async () => {
    const api = withLesson();
    const user = userEvent.setup();
    open(api);
    await screen.findByText('Apuntes');
    const hidden = new File(['x'], '.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput(), { target: { files: [hidden] } });
    await user.click(screen.getByRole('button', { name: text.lesson.fileUpload }));
    await waitFor(() => {
      expect(api.uploadLessonFile).toHaveBeenCalledWith(L1, hidden, '.pdf');
    });
    expect(await screen.findByText(text.lesson.fileUploaded)).toBeVisible();
    const named = new File(['x'], 'esquema.png', { type: 'image/png' });
    fireEvent.change(fileInput(), { target: { files: [named] } });
    const nameField = screen.getByLabelText(text.lesson.fileNameLabel);
    // Ya trae propuesto el del archivo
    expect(nameField).toHaveValue('esquema');
    await user.clear(nameField);
    await user.type(nameField, 'Esquema del corazón');
    await user.click(screen.getByRole('button', { name: text.lesson.fileUpload }));
    await waitFor(() => {
      expect(api.uploadLessonFile).toHaveBeenCalledWith(L1, named, 'Esquema del corazón');
    });
  });

  it('una imagen de más de 8 MB se rechaza antes de subirla, y un PDF de ese tamaño sí sube', async () => {
    const api = withLesson();
    const user = userEvent.setup();
    open(api);
    await screen.findByText('Apuntes');
    fireEvent.change(fileInput(), { target: { files: [sized('foto.jpg', 'image/jpeg', 9)] } });
    // Se dice al elegirla, y no hay nada que subir
    expect(screen.queryByRole('button', { name: text.lesson.fileUpload })).toBeNull();
    expect(await screen.findByText(text.lesson.fileFailed.too_large)).toBeVisible();
    expect(api.uploadLessonFile).not.toHaveBeenCalled();
    // El mismo tamaño en PDF cabe en su tope de 25 MB
    const pdf = sized('atlas.pdf', 'application/pdf', 9);
    fireEvent.change(fileInput(), { target: { files: [pdf] } });
    await user.click(screen.getByRole('button', { name: text.lesson.fileUpload }));
    await waitFor(() => {
      expect(api.uploadLessonFile).toHaveBeenCalledWith(L1, pdf, 'atlas');
    });
  });

  it('un PDF de más de 25 MB tampoco se sube', async () => {
    const api = withLesson();
    open(api);
    await screen.findByText('Apuntes');
    fireEvent.change(fileInput(), {
      target: { files: [sized('enorme.pdf', 'application/pdf', 26)] },
    });
    expect(screen.queryByRole('button', { name: text.lesson.fileUpload })).toBeNull();
    expect(await screen.findByText(text.lesson.fileFailed.too_large)).toBeVisible();
    expect(api.uploadLessonFile).not.toHaveBeenCalled();
  });

  it('quitar un archivo pide confirmación', async () => {
    const api = withLesson();
    const user = userEvent.setup();
    const { rereads } = open(api);
    await user.click(
      await screen.findByRole('button', { name: text.lesson.fileRemoveFor('Apuntes') }),
    );
    expect(api.removeLessonFile).not.toHaveBeenCalled();
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: text.lesson.fileRemoveConfirm,
      }),
    );
    await waitFor(() => {
      expect(api.removeLessonFile).toHaveBeenCalledWith(A1);
    });
    expect(await screen.findByText(text.lesson.fileRemoved)).toBeVisible();
    await waitFor(() => {
      expect(rereads()).toBe(1);
    });
  });
});

describe('el video de la clase', () => {
  const clip = () => new File(['x'], 'clase.mp4', { type: 'video/mp4' });
  const chooser = (label: string) => `${text.lesson.videoFileLabel} ${label}`;
  const choose = () => {
    fireEvent.change(screen.getByLabelText(chooser(text.lesson.videoChoose)), {
      target: { files: [clip()] },
    });
  };
  /** Con un solo video cargado hay dos botones. Uno lo cambia y otro agrega uno más */
  const swapThis = text.lesson.videoSwapThis;
  const addOther = text.lesson.videoAddOther;
  const chooseFor = async (label: string) => {
    fireEvent.change(await screen.findByLabelText(chooser(label)), { target: { files: [clip()] } });
  };
  const YOUTUBE = { ...VIDEO, source: 'youtube' };
  const options = (select: HTMLElement) =>
    within(select)
      .getAllByRole('option')
      .map((option) => option.textContent);

  it('una subida cancelada antes de empezar no cambia la clase', async () => {
    const api = withLesson({
      uploadLessonVideo: (input: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          input.signal?.addEventListener('abort', () => {
            resolve({ ok: false, reason: 'aborted', incomplete: false });
          });
        }),
    });
    const user = userEvent.setup();
    const { rereads } = open(api);
    await screen.findByText(text.lesson.videoEmpty);
    expect(screen.queryByRole('button', { name: text.lesson.videoCancel })).toBeNull();
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await user.click(await screen.findByRole('button', { name: text.lesson.videoCancel }));
    expect(await screen.findByText(text.lesson.videoFailed.aborted)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.lesson.videoCancel })).toBeNull();
    expect(rereads()).toBe(0);
  });

  /** Lo que contesta lesson-video-status sobre una parte */
  const swap = (state: string, extra: Record<string, unknown> = {}) => ({
    job: 'J1',
    part: 1,
    state,
    progress: null,
    expectedSeconds: 600,
    measuredSeconds: null,
    canRestore: false,
    canYoutube: false,
    ...extra,
  });
  const status = (...parts: unknown[]) => ({ ok: true, parts, checked: true });
  const swapCopy = text.lesson.videoSwap;
  /** Lo que se dice del primer video mientras la clase no tiene ninguno listo */
  const firstCopy = text.lesson.firstVideo;
  /** Sin ninguno listo no hay a qué regresar ni un segundo que agregar */
  const noSecondVideo = () => {
    expect(screen.queryByText(text.lesson.videoEmpty)).toBeNull();
    expect(screen.queryByRole('button', { name: swapCopy.cancel(1) })).toBeNull();
    expect(screen.queryByText(text.lesson.partNew(2))).toBeNull();
    expect(screen.queryByLabelText(text.lesson.partLabel)).toBeNull();
    expect(screen.queryByLabelText(chooser(addOther))).toBeNull();
    expect(screen.queryByLabelText(chooser(swapThis))).toBeNull();
  };

  it('cancelar a media subida deja la clase como estaba y suelta lo pendiente en el servidor', async () => {
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })),
      uploadLessonVideo: (input: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          input.signal?.addEventListener('abort', () => {
            resolve({ ok: false, reason: 'aborted', incomplete: true, videoId: 'V1' });
          });
        }),
    });
    const user = userEvent.setup();
    const { rereads } = open(api);
    await chooseFor(swapThis);
    await user.click(await screen.findByRole('button', { name: text.lesson.videoUpload }));
    // Mientras sube, el que ya estaba se sigue dando por cargado
    const cancel = await screen.findByRole('button', { name: text.lesson.videoCancel });
    expect(screen.getByText(text.lesson.videoReady)).toBeVisible();
    await user.click(cancel);
    expect(await screen.findByText(text.lesson.videoIncompleteAfter.aborted(1))).toBeVisible();
    expect(api.lessonVideoStatus).toHaveBeenLastCalledWith({
      lessonId: L1,
      action: 'cancel',
      part: 1,
      videoId: 'V1',
    });
    expect(screen.getByText(text.lesson.videoReady)).toBeVisible();
    expect(rereads()).toBe(0);
  });

  it('una subida que se corta conserva el video de antes y sugiere volver a subirlo', async () => {
    let sent = false;
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })),
      uploadLessonVideo: () => {
        sent = true;
        return Promise.resolve({ ok: false, reason: 'failed', incomplete: true, videoId: 'V1' });
      },
      lessonVideoStatus: () => Promise.resolve(sent ? status(swap('waiting')) : status()),
    });
    const user = userEvent.setup();
    open(api);
    await chooseFor(swapThis);
    await user.click(await screen.findByRole('button', { name: text.lesson.videoUpload }));
    expect(await screen.findByText(text.lesson.videoIncompleteAfter.failed(1))).toBeVisible();
    expect(screen.getByText(swapCopy.waiting(1))).toBeVisible();
    expect(screen.getByText(text.lesson.videoReady)).toBeVisible();
    // Con una subida a medias ya hay que decir qué se hace, y se sugiere volver a subir la que se cortó
    const again = screen.getByLabelText(text.lesson.partLabel);
    expect(options(again)).toEqual([text.lesson.partNew(2), text.lesson.partRetry(1)]);
    expect(again).toHaveValue('1');
    // El archivo sigue elegido, así que se puede volver a intentar
    expect(screen.getByRole('button', { name: text.lesson.videoUpload })).toBeEnabled();
  });

  const pick = (file: File) => {
    // Con uno ya elegido el botón dice que se puede elegir otro
    fireEvent.change(
      screen.getByLabelText(
        (name) =>
          name === chooser(text.lesson.videoChoose) || name === chooser(text.lesson.videoChange),
      ),
      { target: { files: [file] } },
    );
  };

  it('dice el tope y los tipos, y rechaza un archivo que no cabe o no es video antes de subirlo', async () => {
    const api = withLesson({
      lessonVideoLimits: () => Promise.resolve({ maxBytes: 1024 ** 3, extensions: ['mp4', 'mov'] }),
    });
    open(api);
    expect(await screen.findByText(text.lesson.videoLimits('1 GB', 'MP4 y MOV'))).toBeVisible();
    expect(screen.getByLabelText(chooser(text.lesson.videoChoose))).toHaveAttribute(
      'accept',
      '.mp4,.mov',
    );
    pick(new File(['x'], 'apuntes.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText(text.lesson.videoWrongType('MP4 y MOV'))).toBeVisible();
    const heavy = new File(['x'], 'clase.mp4', { type: 'video/mp4' });
    Object.defineProperty(heavy, 'size', { value: 1.5 * 1024 ** 3 });
    pick(heavy);
    expect(await screen.findByText(text.lesson.videoTooLarge('1.5 GB', '1 GB'))).toBeVisible();
    // Sin un archivo que se pueda subir no hay botón de subir
    expect(screen.queryByRole('button', { name: text.lesson.videoUpload })).toBeNull();
    // Uno que sí se acepta quita el aviso
    choose();
    expect(screen.queryByText(text.lesson.videoTooLarge('1.5 GB', '1 GB'))).toBeNull();
    expect(screen.getByRole('button', { name: text.lesson.videoUpload })).toBeEnabled();
    expect(api.uploadLessonVideo).not.toHaveBeenCalled();
  });

  it('después de recargar dice en cuánto se quedó, y con el mismo archivo ofrece seguirla', async () => {
    const file = new File(['0123456789'], 'clase.mp4', { type: 'video/mp4', lastModified: 5 });
    const keep = () => {
      localStorage.setItem(
        `studiare.videoUpload.v1.${L1}.1`,
        JSON.stringify({
          job: 'J1',
          uploadUrl: 'https://video.bunnycdn.com/tusupload/abc',
          name: 'clase.mp4',
          size: file.size,
          lastModified: 5,
          sent: 4,
          expiresAt: '2100-01-01T00:00:00.000Z',
        }),
      );
    };
    keep();
    const api = withLesson({
      lessonVideoStatus: () => Promise.resolve(status(swap('waiting'))),
      uploadLessonVideo: () =>
        Promise.resolve({ ok: false, reason: 'cannot_resume', incomplete: false }),
    });
    const user = userEvent.setup();
    open(api);
    // Y hasta cuándo se puede, con la hora que puso el servidor
    const until = resumeUntil('2100-01-01T00:00:00.000Z');
    expect(
      await screen.findByText(`${firstCopy.waitingKept(40, 'clase.mp4')} ${until}`),
    ).toBeVisible();
    noSecondVideo();
    pick(new File(['otro'], 'otro.mp4', { type: 'video/mp4', lastModified: 9 }));
    expect(await screen.findByText(swapCopy.keptOther('clase.mp4'))).toBeVisible();
    expect(screen.getByRole('button', { name: text.lesson.videoUpload })).toBeEnabled();
    pick(file);
    expect(screen.queryByText(swapCopy.keptOther('clase.mp4'))).toBeNull();
    await user.click(screen.getByRole('button', { name: text.lesson.videoContinue }));
    // Si el servidor dice que ya no se puede, lo dice claro y el archivo sigue elegido
    expect(await screen.findByText(text.lesson.videoFailed.cannot_resume)).toBeVisible();
    // Descartarla olvida la subida guardada. Como no había video completo no hace falta preguntar
    keep();
    await user.click(screen.getByRole('button', { name: firstCopy.drop }));
    await waitFor(() => {
      expect(localStorage).toHaveLength(0);
    });
  });

  it('salir de la pantalla a media subida no la corta. Al volver ahí sigue, y termina', async () => {
    let signal: AbortSignal | undefined;
    let finish: ((value: unknown) => void) | undefined;
    const api = withLesson({
      uploadLessonVideo: (input: {
        signal?: AbortSignal;
        onProgress?: (sent: number, total: number) => void;
      }) =>
        new Promise((resolve) => {
          signal = input.signal;
          finish = resolve;
          input.onProgress?.(25, 100);
        }),
    });
    const user = userEvent.setup();
    open(api);
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await screen.findByRole('button', { name: text.lesson.videoCancel });
    // Se va la pantalla entera
    cleanup();
    expect(signal?.aborted).toBe(false);
    expect(api.lessonVideoStatus).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'cancel' }),
    );
    // Al volver se ve la misma subida, con lo que llevaba, sin empezar otra
    const { rereads } = open(api);
    expect(await screen.findByRole('button', { name: text.lesson.videoCancel })).toBeVisible();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
    expect(api.uploadLessonVideo).toHaveBeenCalledTimes(1);
    // Y cuando termina, la clase se entera
    await act(async () => {
      finish?.({ ok: true });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(rereads()).toBeGreaterThan(0);
    });
    expect(screen.queryByRole('button', { name: text.lesson.videoCancel })).toBeNull();
    expect(signal?.aborted).toBe(false);
  });

  it('si la conexión se corta dice que se vuelve a intentar sola, y al avanzar lo quita', async () => {
    let input: Partial<{
      onProgress: (sent: number, total: number) => void;
      onRetry: (waitMs: number) => void;
    }> = {};
    const api = withLesson({
      uploadLessonVideo: (next: typeof input) =>
        new Promise(() => {
          input = next;
        }),
    });
    const user = userEvent.setup();
    open(api);
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await screen.findByRole('button', { name: text.lesson.videoCancel });
    act(() => input.onProgress?.(25, 100));
    expect(screen.getByText(text.lesson.videoKeepsGoing)).toBeVisible();
    act(() => input.onRetry?.(20_000));
    expect(screen.getByText(text.lesson.videoReconnecting(20))).toBeVisible();
    expect(screen.queryByText(text.lesson.videoKeepsGoing)).toBeNull();
    // Sin internet en la computadora se dice eso, que es lo que hay que arreglar
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    expect(screen.getByText(text.lesson.videoOffline)).toBeVisible();
    online.mockRestore();
    act(() => void window.dispatchEvent(new Event('online')));
    act(() => input.onProgress?.(50, 100));
    expect(screen.queryByText(text.lesson.videoReconnecting(20))).toBeNull();
    expect(screen.getByText(text.lesson.videoKeepsGoing)).toBeVisible();
  });

  it('con el original ya subido no lo vuelve a pedir, y si falló sí', async () => {
    for (const [state, asks] of [
      ['processing', false],
      ['review', false],
      ['reverted', false],
      ['waiting', true],
      ['failed', true],
    ] as const) {
      open(
        withLesson({
          getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [YOUTUBE] })),
          lessonVideoStatus: () => Promise.resolve(status(swap(state))),
        }),
      );
      const what = await screen.findByLabelText(text.lesson.partLabel);
      expect(
        await screen.findByText(asks ? text.lesson.videoFallback : text.lesson.videoFallbackPlain),
      ).toBeVisible();
      expect(options(what)).toEqual([
        text.lesson.partNew(2),
        asks ? text.lesson.partRetry(1) : text.lesson.partReplace(1),
      ]);
      cleanup();
    }
  });

  it('cuando el servidor pone el nuevo, la clase se vuelve a leer', async () => {
    let state = swap('processing', { progress: 40 });
    const api = withLesson({
      getLesson: () =>
        Promise.resolve(
          ok({ ...LESSON, assets: [state.state === 'live' ? { ...VIDEO } : { ...YOUTUBE }] }),
        ),
      lessonVideoStatus: () => Promise.resolve(status(state)),
    });
    const user = userEvent.setup();
    const { rereads } = open(api);
    expect(await screen.findByText(swapCopy.processing(1, 40))).toBeVisible();
    // Ya tiene uno en camino, así que no se pide el original otra vez
    expect(screen.getByLabelText(text.lesson.partLabel)).toHaveValue('');
    expect(rereads()).toBe(0);
    state = swap('live', { canRestore: true, measuredSeconds: 601 });
    await user.click(screen.getByRole('button', { name: swapCopy.check }));
    expect(await screen.findByText(swapCopy.live(1))).toBeVisible();
    expect(await screen.findByText(text.lesson.videoReady)).toBeVisible();
    await waitFor(() => {
      expect(rereads()).toBe(1);
    });
  });

  it('una duración que no cuadra pide un sí, y se puede regresar al anterior', async () => {
    let state = swap('review', { measuredSeconds: 300 });
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })),
      lessonVideoStatus: (input: { action?: string }) => {
        if (input.action === 'confirm') state = swap('live', { canRestore: true });
        if (input.action === 'restore') state = swap('reverted');
        return Promise.resolve(status(state));
      },
    });
    const user = userEvent.setup();
    const { rereads } = open(api);
    expect(await screen.findByText(swapCopy.review(1, '5 min 0 s', '10 min 0 s'))).toBeVisible();
    await user.click(screen.getByRole('button', { name: swapCopy.confirm(1) }));
    await user.click(await screen.findByRole('button', { name: swapCopy.restore(1) }));
    expect(await screen.findByText(swapCopy.reverted(1))).toBeVisible();
    expect(api.lessonVideoStatus).toHaveBeenLastCalledWith({
      lessonId: L1,
      action: 'restore',
      part: 1,
      job: 'J1',
    });
    await waitFor(() => {
      expect(rereads()).toBe(2);
    });
  });

  it('sin duración medida no se ofrece ponerlo, solo revisar otra vez o dejarlo', async () => {
    const review = () => Promise.resolve(status(swap('review')));
    open(
      withLesson({
        getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })),
        lessonVideoStatus: review,
      }),
    );
    expect(await screen.findByText(swapCopy.reviewUnknown(1))).toBeVisible();
    expect(screen.queryByRole('button', { name: swapCopy.confirm(1) })).toBeNull();
    expect(screen.getByRole('button', { name: swapCopy.cancel(1) })).toBeVisible();
    expect(screen.getByRole('button', { name: swapCopy.check })).toBeVisible();
    cleanup();
    // Si es el primero no hay un video al que dejar como está. Se quita o se revisa otra vez
    open(withLesson({ lessonVideoStatus: review }));
    expect(await screen.findByText(firstCopy.reviewUnknown)).toBeVisible();
    expect(screen.queryByRole('button', { name: firstCopy.confirm })).toBeNull();
    expect(screen.getByRole('button', { name: firstCopy.remove })).toBeVisible();
    expect(screen.getByRole('button', { name: swapCopy.check })).toBeVisible();
    noSecondVideo();
  });

  it('después de regresar una vez sigue el camino a YouTube, y con otra subida encima también', async () => {
    let state = swap('live', { canRestore: true, canYoutube: true });
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })),
      lessonVideoStatus: (input: { action?: string }) => {
        if (input.action === 'restore') state = swap('reverted', { canYoutube: true });
        if (input.action === 'youtube') state = { ...state, canYoutube: false };
        if (input.action === 'cancel') return Promise.resolve(status());
        return Promise.resolve(status(state));
      },
    });
    const user = userEvent.setup();
    const { rereads } = open(api);
    await user.click(await screen.findByRole('button', { name: swapCopy.restore(1) }));
    expect(await screen.findByText(swapCopy.reverted(1))).toBeVisible();
    expect(screen.queryByRole('button', { name: swapCopy.restore(1) })).toBeNull();
    await user.click(screen.getByRole('button', { name: swapCopy.youtube(1) }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: swapCopy.youtube(1) })).toBeNull();
    });
    // El estado no cambió, pero el video que se ve sí
    await waitFor(() => {
      expect(rereads()).toBe(2);
    });
    cleanup();
    state = swap('processing', { canRestore: true, canYoutube: true });
    open(api);
    expect(await screen.findByRole('button', { name: swapCopy.restore(1) })).toBeVisible();
    expect(screen.getByRole('button', { name: swapCopy.youtube(1) })).toBeVisible();
    await user.click(screen.getByRole('button', { name: swapCopy.cancel(1) }));
    await waitFor(() => {
      expect(screen.queryByText(swapCopy.processing(1, null))).toBeNull();
    });
  });

  it('si otra persona subió uno mientras tanto lo dice y enseña el de ahora', async () => {
    let state = swap('review', { measuredSeconds: 300 });
    const api = withLesson({
      lessonVideoStatus: (input: { action?: string; job?: string }) => {
        if (input.action !== 'confirm') return Promise.resolve(status(state));
        state = swap('processing', { job: 'J2' });
        return Promise.resolve({ ok: false, reason: 'conflict' });
      },
    });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: firstCopy.confirm }));
    expect(await screen.findByText(swapCopy.actionFailed.conflict)).toBeVisible();
    expect(screen.getByText(firstCopy.processing(null))).toBeVisible();
    // Quitar un primer video completo deja la clase sin ninguno, así que pregunta antes
    await user.click(screen.getByRole('button', { name: firstCopy.remove }));
    const ask = within(await screen.findByRole('alertdialog'));
    expect(ask.getByText(firstCopy.removeBody)).toBeVisible();
    const cancelled = expect.objectContaining({ action: 'cancel' }) as unknown;
    expect(api.lessonVideoStatus).not.toHaveBeenCalledWith(cancelled);
    await user.click(ask.getByRole('button', { name: text.cancel }));
    expect(api.lessonVideoStatus).not.toHaveBeenCalledWith(cancelled);
    await user.click(screen.getByRole('button', { name: firstCopy.remove }));
    await user.click(await screen.findByRole('button', { name: firstCopy.removeConfirm }));
    await waitFor(() => {
      expect(api.lessonVideoStatus).toHaveBeenLastCalledWith({
        lessonId: L1,
        action: 'cancel',
        part: 1,
        job: 'J2',
      });
    });
  });

  it('si el video anterior ya no existe lo dice, y YouTube sigue a la mano', async () => {
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })),
      lessonVideoStatus: (input: { action?: string }) =>
        Promise.resolve(
          input.action === 'restore'
            ? { ok: false, reason: 'previous_gone' }
            : status(swap('live', { canRestore: true, canYoutube: true })),
        ),
    });
    const user = userEvent.setup();
    const { rereads } = open(api);
    await user.click(await screen.findByRole('button', { name: swapCopy.restore(1) }));
    expect(await screen.findByText(swapCopy.actionFailed.previous_gone)).toBeVisible();
    expect(screen.getByRole('button', { name: swapCopy.youtube(1) })).toBeEnabled();
    expect(rereads()).toBe(0);
  });

  it('con el primer video procesándose no dice que está vacía ni ofrece dejarlo como está o un segundo', async () => {
    open(
      withLesson({
        lessonVideoStatus: () => Promise.resolve(status(swap('processing', { progress: 40 }))),
      }),
    );
    expect(await screen.findByText(firstCopy.processing(40))).toBeVisible();
    noSecondVideo();
    // Tampoco pide el original otra vez, para no encimarle otro
    expect(screen.queryByLabelText(chooser(text.lesson.videoChoose))).toBeNull();
  });

  /** El curso como queda cuando el primer video ya va en camino, por ejemplo desde otra visita */
  const courseOnWay = (videoPending = true) => {
    const course = courseWith('draft');
    return {
      ...course,
      blocks: course.blocks.map((block) => ({
        ...block,
        lessons: block.lessons.map((lesson) => ({ ...lesson, videoPending })),
      })),
    };
  };
  const noChooser = () => {
    expect(screen.queryByLabelText(chooser(text.lesson.videoChoose))).toBeNull();
  };

  it('con el primero en camino desde otra visita no dice que está vacía mientras el servidor no contesta', async () => {
    let answer: (value: unknown) => void = () => undefined;
    open(
      withLesson({
        getSubject: () => Promise.resolve(ok(courseOnWay())),
        lessonVideoStatus: () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      }),
    );
    // Todavía no se sabe si sigue subiendo o ya se procesa, así que solo dice que va en camino
    expect(await screen.findByText(firstCopy.onWay(true))).toBeVisible();
    noSecondVideo();
    noChooser();
    act(() => {
      answer(status(swap('processing', { progress: 40 })));
    });
    expect(await screen.findByText(firstCopy.processing(40))).toBeVisible();
    expect(screen.queryByText(firstCopy.onWay(true))).toBeNull();
    noSecondVideo();
  });

  it.each([
    ['failed', firstCopy.checkFailed],
    ['unavailable', firstCopy.checkMissing],
  ])(
    'si no se pudo saber en qué va el primero (%s), lo dice sin hablar de una clase vacía ni de alumnos que ya la ven',
    async (reason, message) => {
      let up = false;
      const user = userEvent.setup();
      open(
        withLesson({
          getSubject: () => Promise.resolve(ok(courseOnWay())),
          lessonVideoStatus: () => Promise.resolve(up ? status() : { ok: false, reason }),
        }),
      );
      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.getByText(firstCopy.onWay(false))).toBeVisible();
      noSecondVideo();
      noChooser();
      expect(screen.queryByText(swapCopy.closedUnknown)).toBeNull();
      expect(screen.queryByText(swapCopy.closedMissing)).toBeNull();
      // Lo que conteste el servidor después manda sobre lo que decía el curso. El botón se va y el foco pasa a elegir el video
      up = true;
      await user.click(screen.getByRole('button', { name: swapCopy.check }));
      const input = await screen.findByLabelText(chooser(text.lesson.videoChoose));
      expect(screen.getByText(text.lesson.videoEmpty)).toBeVisible();
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
    },
  );

  it.each([true, false])(
    'mientras el curso se lee no dice que está vacía. Después, con uno en camino en %s, dice lo que es',
    async (videoPending) => {
      let arrive: (value: unknown) => void = () => undefined;
      open(
        withLesson({
          getSubject: () =>
            new Promise((resolve) => {
              arrive = resolve;
            }),
          lessonVideoStatus: () => new Promise(() => undefined),
        }),
      );
      expect(await screen.findByText(text.lesson.videoChecking)).toBeInTheDocument();
      expect(screen.queryByText(text.lesson.videoEmpty)).toBeNull();
      noChooser();
      act(() => {
        arrive(ok(courseOnWay(videoPending)));
      });
      expect(
        await screen.findByText(videoPending ? firstCopy.onWay(true) : text.lesson.videoEmpty),
      ).toBeVisible();
      expect(screen.queryByText(text.lesson.videoChecking)).toBeNull();
    },
  );

  it('quitar el primero que iba en camino vuelve a leer la clase, que otra vez está sin video', async () => {
    let there = true;
    const user = userEvent.setup();
    const { rereads } = open(
      withLesson({
        getSubject: () => Promise.resolve(ok(courseOnWay(there))),
        lessonVideoStatus: (input: { action?: string }) => {
          if (input.action === 'cancel') there = false;
          return Promise.resolve(there ? status(swap('processing')) : status());
        },
      }),
    );
    await user.click(await screen.findByRole('button', { name: firstCopy.remove }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: firstCopy.removeConfirm,
      }),
    );
    expect(await screen.findByText(text.lesson.videoEmpty)).toBeVisible();
    await waitFor(() => {
      expect(rereads()).toBe(1);
    });
  });

  it('mientras el primer video sube tampoco dice que la clase está vacía', async () => {
    let finish: (() => void) | undefined;
    let sent = false;
    const user = userEvent.setup();
    open(
      withLesson({
        uploadLessonVideo: () =>
          new Promise((resolve) => {
            finish = () => {
              sent = true;
              resolve({ ok: true });
            };
          }),
        lessonVideoStatus: () => Promise.resolve(sent ? status(swap('processing')) : status()),
      }),
    );
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    await user.click(await screen.findByRole('button', { name: text.lesson.videoUpload }));
    await screen.findByRole('button', { name: text.lesson.videoCancel });
    noSecondVideo();
    act(() => finish?.());
    expect(await screen.findByText(firstCopy.processing(null))).toBeVisible();
    noSecondVideo();
  });

  it.each([
    ['published', true],
    ['hidden', true],
    ['draft', false],
  ])(
    'en una clase con video y estado %s, decir que el video se puede cambiar es %s',
    async (lessonStatus, said) => {
      open(
        withLesson({
          getSubject: () => Promise.resolve(ok(courseWith(lessonStatus))),
          getLesson: () =>
            Promise.resolve(ok({ ...LESSON, status: lessonStatus, assets: [VIDEO] })),
        }),
      );
      await screen.findByLabelText(chooser(swapThis));
      expect(screen.queryAllByText(text.lesson.videoFix)).toHaveLength(said ? 1 : 0);
    },
  );

  it('una clase publicada sin video no habla de cambiarlo', async () => {
    open(
      withLesson({
        getSubject: () => Promise.resolve(ok(courseWith('published'))),
        getLesson: () => Promise.resolve(ok({ ...LESSON, status: 'published' })),
      }),
    );
    await screen.findByText(text.lesson.videoEmpty);
    expect(screen.queryByText(text.lesson.videoFix)).toBeNull();
  });

  // En la base de antes, empezar una subida le quita a la clase el video que tiene. Sin la función nueva, o si no se pudo
  // saber si está, no hay forma de empezar una
  it.each([
    ['unavailable', swapCopy.closedMissing],
    ['failed', swapCopy.closedUnknown],
    ['provider', swapCopy.closedUnknown],
  ])(
    'con un servidor que contesta %s no se puede subir y la clase se queda igual',
    async (reason, message) => {
      const api = withLesson({
        getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [YOUTUBE] })),
        lessonVideoStatus: () => Promise.resolve({ ok: false, reason }),
      });
      const { rereads } = open(api);
      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.getByText(text.lesson.videoFallbackPlain)).toBeVisible();
      expect(screen.getByRole('button', { name: text.lesson.videoViewFor(1) })).toBeEnabled();
      expect(screen.queryByRole('button', { name: text.lesson.videoUpload })).toBeNull();
      expect(screen.queryByLabelText(text.lesson.partLabel)).toBeNull();
      expect(screen.queryByLabelText(chooser(text.lesson.videoChoose))).toBeNull();
      expect(api.uploadLessonVideo).not.toHaveBeenCalled();
      expect(api.updateLesson).not.toHaveBeenCalled();
      expect(rereads()).toBe(0);
    },
  );

  it('mientras no contesta el servidor el botón de subir espera, y al estar listo se ofrece', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const api = withLesson({
      lessonVideoStatus: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    const user = userEvent.setup();
    open(api);
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    expect(screen.getByRole('button', { name: text.lesson.videoUpload })).toBeDisabled();
    act(() => {
      answer({ ok: false, reason: 'unavailable' });
    });
    await user.click(await screen.findByRole('button', { name: swapCopy.check }));
    act(() => {
      answer(status());
    });
    expect(await screen.findByRole('button', { name: text.lesson.videoUpload })).toBeEnabled();
    expect(screen.queryByText(swapCopy.closedMissing)).toBeNull();
  });

  it('si ya había contestado bien, una revisión que falla lo dice y no quita la subida', async () => {
    let up = true;
    const answers = () =>
      Promise.resolve(up ? status(swap('processing')) : { ok: false, reason: 'failed' });
    const user = userEvent.setup();
    open(
      withLesson({
        getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })),
        lessonVideoStatus: answers,
      }),
    );
    await screen.findByText(swapCopy.processing(1, null));
    up = false;
    await user.click(screen.getByRole('button', { name: swapCopy.check }));
    expect(await screen.findByText(swapCopy.checkFailed)).toBeVisible();
    // Con el cambio ya arriba sigue habiendo un botón por cosa, sin la lista ni la zona para soltar
    expect(screen.queryByLabelText(text.lesson.partLabel)).toBeNull();
    await chooseFor(swapThis);
    expect(screen.getByRole('button', { name: text.lesson.videoUpload })).toBeEnabled();
    cleanup();
    // Con el primero en camino lo dice sin hablar de un video de antes, y lo que se sabía sigue ahí
    up = true;
    open(withLesson({ lessonVideoStatus: answers }));
    await screen.findByText(firstCopy.processing(null));
    up = false;
    await user.click(screen.getByRole('button', { name: swapCopy.check }));
    expect(await screen.findByText(firstCopy.checkFailed)).toBeVisible();
    expect(screen.getByText(firstCopy.processing(null))).toBeVisible();
  });

  it('el primero se sube sin preguntar qué número de video es', async () => {
    const api = withLesson();
    const user = userEvent.setup();
    const { rereads } = open(api);
    await screen.findByText(text.lesson.videoEmpty);
    expect(screen.queryByLabelText(text.lesson.partLabel)).toBeNull();
    // Primero se elige el archivo. El botón de subirlo sale después
    expect(screen.queryByRole('button', { name: text.lesson.videoUpload })).toBeNull();
    choose();
    // El archivo no se pudo leer. Se dice antes de subir y la duración no se toca
    expect(await screen.findByText(text.lesson.videoFileDurationUnknown)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await screen.findByText(text.lesson.videoDone)).toBeVisible();
    // Sin título. Con el nombre de la clase todas las partes se llamaban igual para el alumno
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({
      lessonId: L1,
      part: 1,
      title: '',
    });
    expect(api.updateLesson).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(rereads()).toBe(1);
    });
  });

  it('si la subida no está lista en el servidor lo dice claro y deja de ofrecer subir', async () => {
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [YOUTUBE] })),
      uploadLessonVideo: () =>
        Promise.resolve({ ok: false, reason: 'not_configured', incomplete: false }),
    });
    const user = userEvent.setup();
    const { rereads } = open(api);
    // Antes del primer intento se sugiere subir el original de lo que sigue en YouTube
    expect(await screen.findByLabelText(text.lesson.partLabel)).toHaveValue('1');
    expect(screen.getByText(text.lesson.videoFallback)).toBeVisible();
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await screen.findByText(text.lesson.videoUnavailable)).toBeVisible();
    // Nada de revisar la conexión, y ya no hay a qué picarle
    expect(screen.queryByText(text.lesson.videoFailed.failed)).toBeNull();
    expect(screen.queryByRole('button', { name: text.lesson.videoUpload })).toBeNull();
    expect(screen.queryByLabelText(text.lesson.partLabel)).toBeNull();
    expect(screen.queryByLabelText(chooser(text.lesson.videoChoose))).toBeNull();
    // El video de YouTube se sigue viendo, pero ya no pide su original
    expect(screen.queryByText(text.lesson.videoFallback)).toBeNull();
    expect(screen.getByText(text.lesson.videoFallbackPlain)).toBeVisible();
    expect(rereads()).toBe(0);
  });

  it('otra clase abierta después tampoco invita a subir, sin volver a preguntarle al servidor', async () => {
    const first = withLesson({
      uploadLessonVideo: () =>
        Promise.resolve({ ok: false, reason: 'not_configured', incomplete: false }),
    });
    const user = userEvent.setup();
    open(first);
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await screen.findByText(text.lesson.videoUnavailable)).toBeVisible();
    cleanup();
    const second = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [YOUTUBE] })),
    });
    open(second);
    expect(await screen.findByText(text.lesson.videoUnavailable)).toBeVisible();
    expect(screen.getByText(text.lesson.videoFallbackPlain)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.lesson.videoUpload })).toBeNull();
    expect(second.uploadLessonVideo).not.toHaveBeenCalled();
  });

  it('una falla de red sí deja reintentar', async () => {
    const api = withLesson({
      uploadLessonVideo: () => Promise.resolve({ ok: false, reason: 'failed', incomplete: false }),
    });
    const user = userEvent.setup();
    open(api);
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await screen.findByText(text.lesson.videoFailed.failed)).toBeVisible();
    expect(screen.getByRole('button', { name: text.lesson.videoUpload })).toBeVisible();
    expect(screen.queryByText(text.lesson.videoUnavailable)).toBeNull();
  });

  it('subir no toca la duración de la clase. Llega con el cambio del servidor', async () => {
    let sent = false;
    let live = false;
    const api = withLesson({
      uploadLessonVideo: () => {
        sent = true;
        return Promise.resolve({ ok: true });
      },
      getLesson: () =>
        Promise.resolve(
          ok({ ...LESSON, durationSeconds: live ? 754 : null, assets: live ? [VIDEO] : [] }),
        ),
      lessonVideoStatus: () =>
        Promise.resolve(sent ? status(swap(live ? 'live' : 'processing')) : status()),
    });
    const user = userEvent.setup();
    open(api, { readDuration: () => Promise.resolve(754) });
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    expect(await screen.findByText(text.lesson.videoFileDuration('12 min 34 s'))).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await screen.findByText(text.lesson.videoDone)).toBeVisible();
    await goTo(user, tabs.data);
    expect(await screen.findByLabelText(text.lesson.minutesLabel)).toHaveValue('');
    await goTo(user, tabs.video);
    live = true;
    await user.click(await screen.findByRole('button', { name: swapCopy.check }));
    expect(await screen.findByText(text.lesson.videoReady)).toBeVisible();
    // Ya se procesó, así que no sigue diciendo que falta
    expect(screen.queryByText(text.lesson.videoDone)).toBeNull();
    await goTo(user, tabs.data);
    await waitFor(() => {
      expect(screen.getByLabelText(text.lesson.minutesLabel)).toHaveValue('13');
    });
    expect(api.updateLesson).not.toHaveBeenCalled();
  });

  /** Una subida que no termina hasta que la prueba lo dice */
  const heldUpload = (lessonStatus: string) => {
    let finish: (() => void) | null = null;
    const api = withLesson({
      getSubject: () => Promise.resolve(ok(courseWith(lessonStatus))),
      getLesson: () => Promise.resolve(ok({ ...LESSON, status: lessonStatus })),
      uploadLessonVideo: () =>
        new Promise((resolve) => {
          finish = () => {
            resolve({ ok: true });
          };
        }),
    });
    return {
      api,
      finish: () => {
        act(() => {
          finish?.();
        });
      },
    };
  };
  const removeIn = async (user: UserEvent, label: string) => {
    await user.click(screen.getByRole('button', { name: text.subject.lessonMenuFor('Corazón') }));
    return within(await screen.findByRole('menu')).getByRole('menuitem', {
      name: new RegExp(`^${label}`),
    });
  };
  const KINDS = [
    ['publicada', 'published', text.lesson.remove],
    ['en borrador', 'draft', text.subject.lessonDelete],
  ] as const;

  it.each(KINDS)(
    'una clase %s no se puede eliminar a media subida, dice por qué, y al terminar sí',
    async (_, lessonStatus, label) => {
      // Eliminar la clase cortaría la subida, así que el servidor se quedaría con un video a medias
      const { api, finish } = heldUpload(lessonStatus);
      const user = userEvent.setup();
      open(api);
      await screen.findByText(text.lesson.videoEmpty);
      const waits = text.lessonScreen.removeWaits;
      expect(waits).not.toContain(':');
      const before = await removeIn(user, label);
      expect(before).not.toHaveAttribute('aria-disabled');
      expect(before).not.toHaveTextContent(waits);
      await user.keyboard('{Escape}');
      choose();
      await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
      await screen.findByRole('button', { name: text.lesson.videoCancel });
      const during = await removeIn(user, label);
      expect(during).toHaveAttribute('aria-disabled', 'true');
      expect(during).toHaveTextContent(waits);
      await user.keyboard('{Escape}');
      finish();
      expect(await noteStarting(text.lesson.videoDone)).toBeVisible();
      const after = await removeIn(user, label);
      expect(after).not.toHaveAttribute('aria-disabled');
      expect(after).not.toHaveTextContent(waits);
    },
  );

  it.each(KINDS)(
    'con la pregunta de eliminar abierta no se puede empezar a subir en una clase %s',
    async (_, lessonStatus, label) => {
      // La pregunta tapa la pantalla. Así una subida nunca empieza con el sí de eliminar a la mano
      const { api } = heldUpload(lessonStatus);
      const user = userEvent.setup();
      open(api);
      await screen.findByText(text.lesson.videoEmpty);
      choose();
      const upload = { name: text.lesson.videoUpload };
      expect(await screen.findByRole('button', upload)).toBeEnabled();
      await user.click(await removeIn(user, label));
      const ask = await screen.findByRole('alertdialog');
      expect(screen.queryByRole('button', upload)).toBeNull();
      await user.click(within(ask).getByRole('button', { name: text.cancel }));
      expect(await screen.findByRole('button', upload)).toBeEnabled();
      expect(api.deleteItem).not.toHaveBeenCalled();
      expect(api.uploadLessonVideo).not.toHaveBeenCalled();
    },
  );

  it('con uno cargado deja agregar otro o cambiar el que está', async () => {
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })),
    });
    const user = userEvent.setup();
    open(api, { readDuration: () => Promise.resolve(754) });
    // Lo que ya está cargado no se cambia sin pedirlo
    await screen.findByLabelText(chooser(swapThis));
    expect(screen.queryByText(text.lesson.partReplaceHint)).toBeNull();
    await chooseFor(swapThis);
    expect(await screen.findByText(text.lesson.partReplaceHint)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await noteStarting(text.lesson.videoDone)).toBeVisible();
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({ part: 1 });
    // Ya cambiado, vuelven los dos botones
    await chooseFor(addOther);
    expect(screen.queryByText(text.lesson.partReplaceHint)).toBeNull();
    await user.click(await screen.findByRole('button', { name: text.lesson.videoUpload }));
    await waitFor(() => {
      expect(api.uploadLessonVideo.mock.calls[1]?.[0]).toMatchObject({ part: 2 });
    });
    // Con dos videos el servidor suma sus duraciones, porque el que ya estaba tiene la suya. No hay nada que revisar
    await waitFor(() => {
      expect(api.uploadLessonVideo).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText(text.lesson.videoDone)).toBeVisible();
    expect(screen.queryByText(text.lesson.videoDurationManual, { exact: false })).toBeNull();
    expect(api.updateLesson).not.toHaveBeenCalled();
  });

  it('si otro video de la clase no tiene duración guardada, avisa que el total no se suma solo', async () => {
    const api = withLesson({
      getLesson: () =>
        Promise.resolve(ok({ ...LESSON, assets: [{ ...VIDEO, durationSeconds: null }] })),
    });
    const user = userEvent.setup();
    open(api, { readDuration: () => Promise.resolve(754) });
    await chooseFor(addOther);
    await user.click(await screen.findByRole('button', { name: text.lesson.videoUpload }));
    expect(
      await screen.findByText(`${text.lesson.videoDone} ${text.lesson.videoDurationManual}`),
    ).toBeVisible();
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({ part: 2 });
    expect(api.updateLesson).not.toHaveBeenCalled();
  });

  it('si con el archivo nuevo los videos pasan de 600 minutos, avisa que el total no se pone solo', async () => {
    // sync_lesson_video_seconds no copia una suma de más de 36,000 segundos. 590 minutos más los 11 de este archivo
    const api = withLesson({
      getLesson: () =>
        Promise.resolve(ok({ ...LESSON, assets: [{ ...VIDEO, durationSeconds: 590 * 60 }] })),
    });
    const user = userEvent.setup();
    open(api, { readDuration: () => Promise.resolve(11 * 60) });
    await chooseFor(addOther);
    // Espera a que el navegador lea lo que dura el archivo
    expect(
      await screen.findByText(text.lesson.videoFileDuration(text.lesson.videoLength(11 * 60))),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(
      await screen.findByText(`${text.lesson.videoDone} ${text.lesson.videoDurationOver}`),
    ).toBeVisible();
    expect(screen.queryByText(text.lesson.videoDurationManual, { exact: false })).toBeNull();
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({ part: 2 });
  });

  it('cambiar un video por otro que deja la suma en 600 minutos o menos no avisa', async () => {
    // El video 1 que se cambia ya no cuenta. Quedan los 590 minutos del 2 y los 10 del archivo, justo el máximo
    const api = withLesson({
      getLesson: () =>
        Promise.resolve(
          ok({
            ...LESSON,
            assets: [
              { ...VIDEO, durationSeconds: 300 * 60 },
              { ...VIDEO, id: A1, part: 2, durationSeconds: 590 * 60 },
            ],
          }),
        ),
    });
    const user = userEvent.setup();
    open(api, { readDuration: () => Promise.resolve(10 * 60) });
    await user.selectOptions(
      await screen.findByLabelText(text.lesson.partLabel),
      text.lesson.partReplace(1),
    );
    choose();
    expect(
      await screen.findByText(text.lesson.videoFileDuration(text.lesson.videoLength(10 * 60))),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await screen.findByText(text.lesson.videoDone)).toBeVisible();
    expect(screen.queryByText(text.lesson.videoDurationOver, { exact: false })).toBeNull();
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({ part: 1 });
  });

  it('cambiar el único video sin duración guardada no avisa, porque Bunny mide el nuevo', async () => {
    const api = withLesson({
      getLesson: () =>
        Promise.resolve(ok({ ...LESSON, assets: [{ ...VIDEO, durationSeconds: null }] })),
    });
    const user = userEvent.setup();
    open(api, { readDuration: () => Promise.resolve(754) });
    await chooseFor(swapThis);
    await user.click(await screen.findByRole('button', { name: text.lesson.videoUpload }));
    expect(await screen.findByText(text.lesson.videoDone)).toBeVisible();
    expect(screen.queryByText(text.lesson.videoDurationManual, { exact: false })).toBeNull();
  });

  it('un video que sigue en YouTube lo dice y sugiere subir su original', async () => {
    let source = 'youtube';
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [{ ...YOUTUBE, source }] })),
      uploadLessonVideo: () => {
        source = 'bunny';
        return Promise.resolve({ ok: true });
      },
    });
    const user = userEvent.setup();
    open(api);
    const what = await screen.findByLabelText(text.lesson.partLabel);
    expect(screen.getByText(text.lesson.videoFallback)).toBeVisible();
    expect(screen.queryByText(text.lesson.videoReady)).toBeNull();
    expect(options(what)).toEqual([text.lesson.partNew(2), text.lesson.partOriginal(1)]);
    expect(what).toHaveValue('1');
    expect(screen.getByText(text.lesson.partReplaceHint)).toBeVisible();
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await noteStarting(text.lesson.videoDone)).toBeVisible();
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({ part: 1 });
    // Ya con su original, deja de pedirlo
    expect(await screen.findByText(text.lesson.videoReady)).toBeVisible();
    expect(screen.queryByText(text.lesson.videoFallback)).toBeNull();
    expect(screen.queryByLabelText(text.lesson.partLabel)).toBeNull();
    expect(screen.getByLabelText(chooser(swapThis))).toBeEnabled();
  });

  const PLAYBACK: Playback = {
    mode: 'bunny',
    embedUrl:
      'https://player.mediadelivery.net/embed/123/0b8f6a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b?token=abc&expires=1',
    expiresAt: '2026-12-20T16:05:00.000Z',
    part: 1,
    parts: [
      { part: 1, title: '', durationSeconds: 600 },
      { part: 2, title: '', durationSeconds: null },
    ],
    durationSeconds: 600,
    watermark: { email: 'instructor@ejemplo.mx', code: 'A1B2C3D4' },
    resumeSeconds: 0,
    progressTracking: true,
    fallback: false,
    staff: true,
  };
  const playbackOf = () =>
    vi.fn((_lesson: string, part: number): Promise<PlaybackResult> =>
      Promise.resolve({ ok: true, playback: { ...PLAYBACK, part } }),
    );
  const twoVideos = () =>
    withLesson({
      getLesson: () =>
        Promise.resolve(ok({ ...LESSON, assets: [VIDEO, { ...YOUTUBE, id: A1, part: 2 }] })),
    });
  const frameTitle = t.lanes.content.video.frameTitle;

  it('Ver video abre el reproductor del alumno en esa parte', async () => {
    const loadPlayback = playbackOf();
    const user = userEvent.setup();
    open(twoVideos(), { loadPlayback });
    const view = await screen.findByRole('button', { name: text.lesson.videoViewFor(1) });
    expect(view).toHaveAttribute('aria-expanded', 'false');
    expect(loadPlayback).not.toHaveBeenCalled();
    await user.click(view);
    const region = await screen.findByRole('region', { name: text.lesson.videoViewLabel(1) });
    expect(await within(region).findByTitle(frameTitle)).toHaveAttribute('src', PLAYBACK.embedUrl);
    expect(loadPlayback).toHaveBeenCalledWith(L1, 1);
    expect(within(region).getByText(t.lanes.content.video.staffNotice)).toBeVisible();
    expect(view).toHaveAttribute('aria-expanded', 'true');
    expect(view).toHaveAccessibleName(text.lesson.videoViewCloseFor(1));
    // El otro video se abre en el mismo lugar, y el botón que se tocó conserva el foco
    const second = screen.getByRole('button', { name: text.lesson.videoViewFor(2) });
    await user.click(second);
    expect(
      await screen.findByRole('region', { name: text.lesson.videoViewLabel(2) }),
    ).toBeVisible();
    await waitFor(() => {
      expect(loadPlayback).toHaveBeenLastCalledWith(L1, 2);
    });
    expect(second).toHaveFocus();
    await user.click(screen.getByRole('button', { name: text.lesson.videoViewCloseFor(2) }));
    expect(screen.queryByRole('region', { name: text.lesson.videoViewLabel(2) })).toBeNull();
  });

  it('con un solo video su lugar completo lo abre, y al cerrarlo el foco regresa ahí', async () => {
    const loadPlayback = playbackOf();
    const user = userEvent.setup();
    open(withLesson({ getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })) }), {
      loadPlayback,
    });
    await user.click(await screen.findByRole('button', { name: text.lesson.videoViewFor(1) }));
    expect(
      await screen.findByRole('region', { name: text.lesson.videoViewLabel(1) }),
    ).toBeVisible();
    const close = screen.getByRole('button', { name: text.lesson.videoViewCloseFor(1) });
    expect(close).toHaveFocus();
    await user.click(close);
    expect(screen.queryByRole('region', { name: text.lesson.videoViewLabel(1) })).toBeNull();
    expect(screen.getByRole('button', { name: text.lesson.videoViewFor(1) })).toHaveFocus();
  });

  it('cambiar de video desde el reproductor no lo desmonta', async () => {
    const loadPlayback = playbackOf();
    const user = userEvent.setup();
    open(twoVideos(), { loadPlayback });
    await user.click(await screen.findByRole('button', { name: text.lesson.videoViewFor(1) }));
    const region = await screen.findByRole('region', { name: text.lesson.videoViewLabel(1) });
    await within(region).findByTitle(frameTitle);
    const player = within(region).getByRole('region', {
      name: t.lanes.content.video.regionLabel,
    });
    await user.click(
      within(player).getByRole('button', { name: t.lanes.content.video.parts.part(2) }),
    );
    await screen.findByRole('region', { name: text.lesson.videoViewLabel(2) });
    await waitFor(() => {
      expect(loadPlayback).toHaveBeenLastCalledWith(L1, 2);
    });
    // Es el mismo reproductor, no uno nuevo
    expect(player).toBeInTheDocument();
  });

  it('al pasar a otra pestaña el video abierto se cierra y no vuelve solo', async () => {
    const loadPlayback = playbackOf();
    const user = userEvent.setup();
    open(twoVideos(), { loadPlayback });
    await user.click(await screen.findByRole('button', { name: text.lesson.videoViewFor(1) }));
    await screen.findByTitle(frameTitle);
    await goTo(user, tabs.data);
    expect(screen.queryByTitle(frameTitle)).toBeNull();
    expect(screen.queryByRole('region', { name: text.lesson.videoViewLabel(1) })).toBeNull();
    await goTo(user, tabs.video);
    expect(screen.queryByTitle(frameTitle)).toBeNull();
    expect(screen.getByRole('button', { name: text.lesson.videoViewFor(1) })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('lo que se ve desde el panel no manda avance al servidor', async () => {
    // Con una nube a la mano, el reproductor mandaría el avance por lesson-progress si el panel no se lo quitara
    const invoke = vi.fn(() => Promise.resolve({ data: null, error: null }));
    playerCloud.current = {
      functions: { invoke },
      auth: { getSession: () => Promise.resolve({ data: { session: null } }) },
    };
    const user = userEvent.setup();
    open(twoVideos(), { loadPlayback: playbackOf() });
    await user.click(await screen.findByRole('button', { name: text.lesson.videoViewFor(1) }));
    const frame = await screen.findByTitle<HTMLIFrameElement>(frameTitle);
    // El puente con el reproductor se conecta en un efecto. Se espera a que corra antes de mandar avisos
    await act(() => Promise.resolve());
    const playerSays = (event: string, seconds: number) =>
      new MessageEvent('message', {
        origin: 'https://player.mediadelivery.net',
        source: frame.contentWindow as MessageEventSource,
        data: JSON.stringify({
          context: 'player.js',
          version: '0.0.11',
          event,
          value: { seconds, duration: 600 },
        }),
      });
    // Más de 15 segundos seguidos y una pausa. Con un alumno, eso manda dos avisos
    act(() => {
      for (let second = 0; second <= 20; second += 1) {
        window.dispatchEvent(playerSays('timeupdate', second));
      }
      window.dispatchEvent(playerSays('pause', 20));
    });
    await act(() => Promise.resolve());
    // Cerrar el video también dispararía el último aviso
    await user.click(screen.getByRole('button', { name: text.lesson.videoViewCloseFor(1) }));
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe('los cuestionarios de la clase', () => {
  const quizAt = (id: string) => text.quizScreenPath(S1, id, 'lesson', L1);

  it('cada uno lleva a su pantalla y dice cuántas preguntas tiene y su tiempo límite', async () => {
    const user = userEvent.setup();
    open(
      withQuiz({
        listQuizzes: () =>
          Promise.resolve(ok([{ ...QUIZ, questionCount: 3, timeLimitSeconds: 600 }])),
      }),
      {},
      'cuestionarios',
    );
    const link = await screen.findByRole('link', { name: 'Repaso' });
    expect(link).toHaveAttribute('href', quizAt(Q1));
    const row = link.closest('li') as HTMLElement;
    expect(row).toHaveTextContent(`${text.quizzes.questions(3)} · ${text.quizzes.limit(10)}`);
    expect(within(row).getByText(text.statusesMasculine.draft)).toBeVisible();
    await user.click(link);
    // De qué panel se llegó va junto, para que el menú siga marcado donde estaba
    expect(screen.getByLabelText('dirección')).toHaveTextContent(
      `${quizAt(Q1)} ${JSON.stringify(FROM)}`,
    );
  });

  it('crear uno pide solo el nombre y lleva a escribir sus preguntas', async () => {
    const api = withQuiz({
      listQuizzes: () => Promise.resolve(ok([])),
      createQuiz: () => Promise.resolve(ok(CREATED)),
    });
    const user = userEvent.setup();
    open(api, {}, 'cuestionarios');
    expect(await screen.findByText(text.quizzes.empty)).toBeVisible();
    await user.type(await screen.findByLabelText(text.quizzes.createTitle), 'Repaso');
    await user.click(screen.getByRole('button', { name: text.quizzes.createButton }));
    await waitFor(() => {
      expect(api.createQuiz).toHaveBeenCalledWith('lesson', L1, 'Repaso', null);
    });
    await waitFor(() => {
      expect(screen.getByLabelText('dirección')).toHaveTextContent(
        `${quizAt(CREATED)} ${JSON.stringify(FROM)}`,
      );
    });
  });
});
