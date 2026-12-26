// @vitest-environment jsdom
// Lo de adentro de una clase (D1), con una API falsa. Su video, sus archivos, sus datos y sus cuestionarios con sus
// preguntas. Cada cambio avisa al renglón de afuera, que es el que dice cuánto tiene la clase
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import type * as CloudClient from '@/data/cloud/client';
import type { InstructorApi } from '@/data/instructor/api';
import type { Playback, PlaybackResult } from '@/data/video/lessonVideo';
import { t } from '@/i18n/es-MX';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { LessonEditor } from './LessonEditor';
import { resetVideoUploadAvailability } from './videoUploadAvailability';

// La nube que ve el reproductor. Casi siempre no hay. Una prueba pone una falsa para ver si el reproductor del panel
// manda avance por el camino de siempre (getCloud y la función lesson-progress)
const playerCloud = vi.hoisted((): { current: unknown } => ({ current: null }));
vi.mock('@/data/cloud/client', async (importOriginal) => ({
  ...(await importOriginal<typeof CloudClient>()),
  getCloud: () => playerCloud.current,
}));

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  playerCloud.current = null;
  // Lo que el panel recuerda de las subidas incompletas vive en la pestaña
  sessionStorage.clear();
  localStorage.clear();
  // Y si la subida de video ya contestó que no está lista vive en la página
  resetVideoUploadAvailability();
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
  fakeApi({ getLesson: () => Promise.resolve(ok(LESSON)), ...overrides });
const withQuiz = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
  withLesson({
    listQuizzes: () => Promise.resolve(ok([QUIZ])),
    getQuiz: () =>
      Promise.resolve(ok({ ...QUIZ, scope: 'lesson', hasAttempts: false, questions: [] })),
    ...overrides,
  });

/** Lo que en la página real hace el navegador. Aquí se inyecta, para no depender de un video ni de la nube */
interface Tools {
  readDuration?: (file: Blob) => Promise<number | null>;
  loadPlayback?: (lessonId: string, part: number) => Promise<PlaybackResult>;
}

function open(api: InstructorApi, tools: Tools = {}, status: 'draft' | 'published' = 'draft') {
  const onChanged = vi.fn();
  const editor = (rowOpen: boolean) => (
    <LessonEditor
      api={api}
      lessonId={L1}
      status={status}
      onChanged={onChanged}
      onDelete={() => Promise.resolve(null)}
      open={rowOpen}
      // Sin dato, como un archivo que el navegador no sabe leer
      readDuration={tools.readDuration ?? (() => Promise.resolve(null))}
      loadPlayback={tools.loadPlayback}
    />
  );
  const view = render(editor(true));
  return {
    onChanged,
    /** Pliega o despliega el renglón de la clase. El editor sigue montado, como en la página del curso */
    setRowOpen: (rowOpen: boolean) => {
      view.rerender(editor(rowOpen));
    },
  };
}

/** El aviso de una acción empieza con este texto. Después puede traer lo que pasó con la duración */
const noteStarting = (start: string) => screen.findByText((content) => content.startsWith(start));

/** Abre un apartado plegado por su título, como lo hace quien usa la página */
async function unfold(user: UserEvent, title: string) {
  await user.click(await screen.findByText(title));
}

describe('los datos de la clase', () => {
  it('van plegados y guardan la duración en segundos', async () => {
    const api = withLesson();
    const user = userEvent.setup();
    const { onChanged } = open(api);
    const minutes = await screen.findByLabelText(text.lesson.minutesLabel);
    expect(minutes).not.toBeVisible();
    await unfold(user, text.lesson.dataTitle);
    expect(minutes).toBeVisible();
    await user.clear(minutes);
    await user.type(minutes, '12');
    await user.click(screen.getByRole('button', { name: text.save }));
    await waitFor(() => {
      expect(api.updateLesson).toHaveBeenCalledWith(L1, 'Corazón', '', 720);
    });
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('rechaza una duración que no es número', async () => {
    const api = withLesson();
    const user = userEvent.setup();
    open(api);
    await unfold(user, text.lesson.dataTitle);
    const minutes = screen.getByLabelText(text.lesson.minutesLabel);
    await user.clear(minutes);
    await user.type(minutes, 'abc');
    await user.click(screen.getByRole('button', { name: text.save }));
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
    const { onChanged } = open(api);
    await screen.findByText('Apuntes');
    const input = screen.getByLabelText(`${text.lesson.fileChooseLabel} ${text.lesson.fileChoose}`);
    fireEvent.change(input, { target: { files: [new File(['x'], 'raro.bin')] } });
    await user.click(screen.getByRole('button', { name: text.lesson.fileUpload }));
    expect(await screen.findByText(text.lesson.fileFailed.type)).toBeVisible();
    expect(onChanged).not.toHaveBeenCalled();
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
    await user.type(screen.getByLabelText(text.lesson.fileNameLabel), 'Esquema del corazón');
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
    await user.click(screen.getByRole('button', { name: text.lesson.fileUpload }));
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
    const user = userEvent.setup();
    open(api);
    await screen.findByText('Apuntes');
    fireEvent.change(fileInput(), {
      target: { files: [sized('enorme.pdf', 'application/pdf', 26)] },
    });
    await user.click(screen.getByRole('button', { name: text.lesson.fileUpload }));
    expect(await screen.findByText(text.lesson.fileFailed.too_large)).toBeVisible();
    expect(api.uploadLessonFile).not.toHaveBeenCalled();
  });

  it('quitar un archivo pide confirmación', async () => {
    const api = withLesson();
    const user = userEvent.setup();
    const { onChanged } = open(api);
    await user.click(
      await screen.findByRole('button', { name: text.lesson.fileRemoveFor('Apuntes') }),
    );
    expect(api.removeLessonFile).not.toHaveBeenCalled();
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: text.lesson.fileRemoveConfirm,
      }),
    );
    await waitFor(() => {
      expect(api.removeLessonFile).toHaveBeenCalledWith(A1);
    });
    expect(await screen.findByText(text.lesson.fileRemoved)).toBeVisible();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});

describe('el video de la clase', () => {
  const choose = () => {
    fireEvent.change(
      screen.getByLabelText(`${text.lesson.videoFileLabel} ${text.lesson.videoChoose}`),
      { target: { files: [new File(['x'], 'clase.mp4', { type: 'video/mp4' })] } },
    );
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
    const { onChanged } = open(api);
    await screen.findByText(text.lesson.videoEmpty);
    expect(screen.queryByRole('button', { name: text.lesson.videoCancel })).toBeNull();
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await user.click(await screen.findByRole('button', { name: text.lesson.videoCancel }));
    expect(await screen.findByText(text.lesson.videoFailed.aborted)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.lesson.videoCancel })).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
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
    const { onChanged } = open(api);
    await user.selectOptions(
      await screen.findByLabelText(text.lesson.partLabel),
      text.lesson.partReplace(1),
    );
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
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
    expect(onChanged).not.toHaveBeenCalled();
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
    const what = await screen.findByLabelText(text.lesson.partLabel);
    await user.selectOptions(what, text.lesson.partReplace(1));
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await screen.findByText(text.lesson.videoIncompleteAfter.failed(1))).toBeVisible();
    expect(screen.getByText(swapCopy.waiting(1))).toBeVisible();
    expect(screen.getByText(text.lesson.videoReady)).toBeVisible();
    expect(options(what)).toEqual([text.lesson.partNew(2), text.lesson.partRetry(1)]);
    expect(what).toHaveValue('1');
    // El archivo sigue elegido, así que se puede volver a intentar
    expect(screen.getByRole('button', { name: text.lesson.videoUpload })).toBeEnabled();
  });

  const pick = (file: File) => {
    fireEvent.change(
      screen.getByLabelText(`${text.lesson.videoFileLabel} ${text.lesson.videoChoose}`),
      { target: { files: [file] } },
    );
  };

  it('dice el tope y los tipos, y rechaza un archivo que no cabe o no es video antes de subirlo', async () => {
    const api = withLesson({
      lessonVideoLimits: () => Promise.resolve({ maxBytes: 1024 ** 3, extensions: ['mp4', 'mov'] }),
    });
    open(api);
    expect(await screen.findByText(text.lesson.videoLimits('1 GB', 'MP4 y MOV'))).toBeVisible();
    const chooser = screen.getByLabelText(
      `${text.lesson.videoFileLabel} ${text.lesson.videoChoose}`,
    );
    expect(chooser).toHaveAttribute('accept', '.mp4,.mov');
    pick(new File(['x'], 'apuntes.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText(text.lesson.videoWrongType('MP4 y MOV'))).toBeVisible();
    const heavy = new File(['x'], 'clase.mp4', { type: 'video/mp4' });
    Object.defineProperty(heavy, 'size', { value: 1.5 * 1024 ** 3 });
    pick(heavy);
    expect(await screen.findByText(text.lesson.videoTooLarge('1.5 GB', '1 GB'))).toBeVisible();
    expect(screen.getByRole('button', { name: text.lesson.videoUpload })).toBeDisabled();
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
    expect(await screen.findByText(swapCopy.waitingKept(1, 40, 'clase.mp4'))).toBeVisible();
    pick(new File(['otro'], 'otro.mp4', { type: 'video/mp4', lastModified: 9 }));
    expect(await screen.findByText(swapCopy.keptOther('clase.mp4'))).toBeVisible();
    expect(screen.getByRole('button', { name: text.lesson.videoUpload })).toBeEnabled();
    pick(file);
    expect(screen.queryByText(swapCopy.keptOther('clase.mp4'))).toBeNull();
    await user.click(screen.getByRole('button', { name: text.lesson.videoContinue }));
    // Si el servidor dice que ya no se puede, lo dice claro y el archivo sigue elegido
    expect(await screen.findByText(text.lesson.videoFailed.cannot_resume)).toBeVisible();
    // Dejar el video como está olvida la subida guardada
    keep();
    await user.click(screen.getByRole('button', { name: swapCopy.cancel(1) }));
    await waitFor(() => {
      expect(localStorage).toHaveLength(0);
    });
  });

  it('salir de la pantalla a media subida no la cancela en el servidor', async () => {
    let reason: unknown = null;
    const api = withLesson({
      uploadLessonVideo: (input: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          input.signal?.addEventListener('abort', () => {
            reason = input.signal?.reason;
            resolve({ ok: false, reason: 'aborted', incomplete: true, videoId: 'V1' });
          });
        }),
    });
    const user = userEvent.setup();
    open(api);
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await screen.findByRole('button', { name: text.lesson.videoCancel });
    cleanup();
    await waitFor(() => {
      expect(reason).toBe('keep-upload');
    });
    expect(api.lessonVideoStatus).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'cancel' }),
    );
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
    const { onChanged } = open(api);
    expect(await screen.findByText(swapCopy.processing(1, 40))).toBeVisible();
    // Ya tiene uno en camino, así que no se pide el original otra vez
    expect(screen.getByLabelText(text.lesson.partLabel)).toHaveValue('');
    expect(onChanged).not.toHaveBeenCalled();
    state = swap('live', { canRestore: true, measuredSeconds: 601 });
    await user.click(screen.getByRole('button', { name: swapCopy.check }));
    expect(await screen.findByText(swapCopy.live(1))).toBeVisible();
    expect(await screen.findByText(text.lesson.videoReady)).toBeVisible();
    expect(onChanged).toHaveBeenCalledTimes(1);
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
    const { onChanged } = open(api);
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
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('sin duración medida no se ofrece ponerlo, solo revisar otra vez o dejarlo', async () => {
    open(withLesson({ lessonVideoStatus: () => Promise.resolve(status(swap('review'))) }));
    expect(await screen.findByText(swapCopy.reviewUnknown(1))).toBeVisible();
    expect(screen.queryByRole('button', { name: swapCopy.confirm(1) })).toBeNull();
    expect(screen.getByRole('button', { name: swapCopy.cancel(1) })).toBeVisible();
    expect(screen.getByRole('button', { name: swapCopy.check })).toBeVisible();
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
    const { onChanged } = open(api);
    await user.click(await screen.findByRole('button', { name: swapCopy.restore(1) }));
    expect(await screen.findByText(swapCopy.reverted(1))).toBeVisible();
    expect(screen.queryByRole('button', { name: swapCopy.restore(1) })).toBeNull();
    await user.click(screen.getByRole('button', { name: swapCopy.youtube(1) }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: swapCopy.youtube(1) })).toBeNull();
    });
    // El estado no cambió, pero el video que se ve sí
    expect(onChanged).toHaveBeenCalledTimes(2);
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
    await user.click(await screen.findByRole('button', { name: swapCopy.confirm(1) }));
    expect(await screen.findByText(swapCopy.actionFailed.conflict)).toBeVisible();
    expect(screen.getByText(swapCopy.processing(1, null))).toBeVisible();
    await user.click(screen.getByRole('button', { name: swapCopy.cancel(1) }));
    expect(api.lessonVideoStatus).toHaveBeenLastCalledWith({
      lessonId: L1,
      action: 'cancel',
      part: 1,
      job: 'J2',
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
    const { onChanged } = open(api);
    await user.click(await screen.findByRole('button', { name: swapCopy.restore(1) }));
    expect(await screen.findByText(swapCopy.actionFailed.previous_gone)).toBeVisible();
    expect(screen.getByRole('button', { name: swapCopy.youtube(1) })).toBeEnabled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('un primer video en camino ya ocupa su número, para no encimarle el segundo', async () => {
    const api = withLesson({
      lessonVideoStatus: () => Promise.resolve(status(swap('processing'))),
    });
    open(api);
    await screen.findByText(swapCopy.processing(1, null));
    expect(options(screen.getByLabelText(text.lesson.partLabel))).toEqual([
      text.lesson.partNew(2),
      text.lesson.partReplace(1),
    ]);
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
      const { onChanged } = open(api);
      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.getByText(text.lesson.videoFallbackPlain)).toBeVisible();
      expect(screen.getByRole('button', { name: text.lesson.videoViewFor(1) })).toBeEnabled();
      expect(screen.queryByRole('button', { name: text.lesson.videoUpload })).toBeNull();
      expect(screen.queryByLabelText(text.lesson.partLabel)).toBeNull();
      expect(
        screen.queryByLabelText(`${text.lesson.videoFileLabel} ${text.lesson.videoChoose}`),
      ).toBeNull();
      expect(api.uploadLessonVideo).not.toHaveBeenCalled();
      expect(api.updateLesson).not.toHaveBeenCalled();
      expect(onChanged).not.toHaveBeenCalled();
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
    const api = withLesson({
      lessonVideoStatus: () =>
        Promise.resolve(up ? status(swap('processing')) : { ok: false, reason: 'failed' }),
    });
    const user = userEvent.setup();
    open(api);
    await screen.findByText(swapCopy.processing(1, null));
    up = false;
    await user.click(screen.getByRole('button', { name: swapCopy.check }));
    expect(await screen.findByText(swapCopy.checkFailed)).toBeVisible();
    expect(screen.getByRole('button', { name: text.lesson.videoUpload })).toBeVisible();
  });

  it('el primero se sube sin preguntar qué número de video es', async () => {
    const api = withLesson();
    const user = userEvent.setup();
    const { onChanged } = open(api);
    await screen.findByText(text.lesson.videoEmpty);
    expect(screen.queryByLabelText(text.lesson.partLabel)).toBeNull();
    const upload = screen.getByRole('button', { name: text.lesson.videoUpload });
    expect(upload).toBeDisabled();
    choose();
    // El archivo no se pudo leer. Se dice antes de subir y la duración no se toca
    expect(await screen.findByText(text.lesson.videoFileDurationUnknown)).toBeVisible();
    await user.click(upload);
    expect(await screen.findByText(text.lesson.videoDone)).toBeVisible();
    // Sin título. Con el nombre de la clase todas las partes se llamaban igual para el alumno
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({
      lessonId: L1,
      part: 1,
      title: '',
    });
    expect(api.updateLesson).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('si la subida no está lista en el servidor lo dice claro y deja de ofrecer subir', async () => {
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [YOUTUBE] })),
      uploadLessonVideo: () =>
        Promise.resolve({ ok: false, reason: 'not_configured', incomplete: false }),
    });
    const user = userEvent.setup();
    const { onChanged } = open(api);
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
    expect(
      screen.queryByLabelText(`${text.lesson.videoFileLabel} ${text.lesson.videoChoose}`),
    ).toBeNull();
    // El video de YouTube se sigue viendo, pero ya no pide su original
    expect(screen.queryByText(text.lesson.videoFallback)).toBeNull();
    expect(screen.getByText(text.lesson.videoFallbackPlain)).toBeVisible();
    expect(onChanged).not.toHaveBeenCalled();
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
    await unfold(user, text.lesson.dataTitle);
    expect(screen.getByLabelText(text.lesson.minutesLabel)).toHaveValue('');
    live = true;
    await user.click(screen.getByRole('button', { name: swapCopy.check }));
    await waitFor(() => {
      expect(screen.getByLabelText(text.lesson.minutesLabel)).toHaveValue('13');
    });
    expect(api.updateLesson).not.toHaveBeenCalled();
  });

  /** Una subida que no termina hasta que la prueba lo dice */
  const heldUpload = () => {
    let finish: (() => void) | null = null;
    const api = withLesson({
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

  it('mientras un video sube, Eliminar clase se apaga y dice por qué, y vuelve al terminar', async () => {
    // Eliminar la clase desmonta el editor y corta la subida, así que el servidor se queda con un video a medias
    const { api, finish } = heldUpload();
    const user = userEvent.setup();
    open(api, {}, 'published');
    await unfold(user, text.lesson.dataTitle);
    const remove = screen.getByRole('button', { name: text.lesson.removeFor('Corazón') });
    expect(remove).toBeEnabled();
    expect(screen.queryByText(text.lesson.removeUploading)).toBeNull();
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await screen.findByRole('button', { name: text.lesson.videoCancel });
    expect(remove).toBeDisabled();
    expect(screen.getByText(text.lesson.removeUploading)).toBeVisible();
    expect(text.lesson.removeUploading).not.toContain(':');
    finish();
    expect(await noteStarting(text.lesson.videoDone)).toBeVisible();
    expect(remove).toBeEnabled();
    expect(screen.queryByText(text.lesson.removeUploading)).toBeNull();
  });

  it('si la subida empieza con la pregunta de eliminar abierta, la pregunta se quita', async () => {
    const { api, finish } = heldUpload();
    const user = userEvent.setup();
    open(api, {}, 'published');
    await unfold(user, text.lesson.dataTitle);
    await user.click(screen.getByRole('button', { name: text.lesson.removeFor('Corazón') }));
    expect(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: text.lesson.removeConfirm,
      }),
    ).toBeVisible();
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await screen.findByRole('button', { name: text.lesson.videoCancel });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('button', { name: text.lesson.removeConfirm })).toBeNull();
    finish();
    expect(await noteStarting(text.lesson.videoDone)).toBeVisible();
    // Al terminar no vuelve sola, con un conteo de alumnos ya viejo. Se pide otra vez con el botón
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('button', { name: text.lesson.removeFor('Corazón') })).toBeEnabled();
  });

  it('un borrador con la pregunta de borrar ya abierta no se puede confirmar a media subida', async () => {
    const { api, finish } = heldUpload();
    const user = userEvent.setup();
    open(api);
    await unfold(user, text.lesson.dataTitle);
    await user.click(screen.getByRole('button', { name: text.deleteFor('Corazón') }));
    const confirm = within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: text.deleteConfirm,
    });
    expect(confirm).toBeEnabled();
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await screen.findByRole('button', { name: text.lesson.videoCancel });
    expect(confirm).toBeDisabled();
    finish();
    expect(await noteStarting(text.lesson.videoDone)).toBeVisible();
    expect(confirm).toBeEnabled();
  });

  it('un borrador tampoco se borra a media subida', async () => {
    const { api, finish } = heldUpload();
    const user = userEvent.setup();
    open(api);
    await unfold(user, text.lesson.dataTitle);
    const remove = screen.getByRole('button', { name: text.deleteFor('Corazón') });
    expect(remove).toBeEnabled();
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await screen.findByRole('button', { name: text.lesson.videoCancel });
    expect(remove).toBeDisabled();
    expect(screen.getByText(text.lesson.removeUploading)).toBeVisible();
    finish();
    expect(await noteStarting(text.lesson.videoDone)).toBeVisible();
    expect(remove).toBeEnabled();
  });

  it('con uno cargado deja agregar otro o cambiar el que está', async () => {
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })),
    });
    const user = userEvent.setup();
    open(api, { readDuration: () => Promise.resolve(754) });
    const what = await screen.findByLabelText(text.lesson.partLabel);
    expect(options(what)).toEqual([text.lesson.partNew(2), text.lesson.partReplace(1)]);
    // Lo que ya está cargado no se cambia sin pedirlo
    expect(what).toHaveValue('');
    expect(screen.queryByText(text.lesson.partReplaceHint)).toBeNull();
    await user.selectOptions(what, text.lesson.partReplace(1));
    expect(screen.getByText(text.lesson.partReplaceHint)).toBeVisible();
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await noteStarting(text.lesson.videoDone)).toBeVisible();
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({ part: 1 });
    // Ya cambiado, lo siguiente vuelve a ser agregar
    expect(what).toHaveValue('');
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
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
    const what = await screen.findByLabelText(text.lesson.partLabel);
    expect(what).toHaveValue('');
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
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
    expect(await screen.findByLabelText(text.lesson.partLabel)).toHaveValue('');
    choose();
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
    const what = await screen.findByLabelText(text.lesson.partLabel);
    await user.selectOptions(what, text.lesson.partReplace(1));
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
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
    expect(what).toHaveValue('');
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

  it('al plegar la clase el video abierto se cierra y no vuelve solo', async () => {
    const loadPlayback = playbackOf();
    const user = userEvent.setup();
    const { setRowOpen } = open(twoVideos(), { loadPlayback });
    await user.click(await screen.findByRole('button', { name: text.lesson.videoViewFor(1) }));
    await screen.findByTitle(frameTitle);
    setRowOpen(false);
    expect(screen.queryByTitle(frameTitle)).toBeNull();
    expect(screen.queryByRole('region', { name: text.lesson.videoViewLabel(1) })).toBeNull();
    setRowOpen(true);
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
  it('el botón de un cuestionario dice si lo abre o lo cierra', async () => {
    const user = userEvent.setup();
    open(withQuiz());
    const button = await screen.findByRole('button', { name: text.quizzes.open('Repaso') });
    expect(button).toHaveTextContent(text.edit);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    expect(button).toHaveAccessibleName(text.quizzes.closeFor('Repaso'));
    expect(button).toHaveTextContent(text.quizzes.close);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText(text.quizzes.questionsEmpty)).toBeVisible();
    await user.click(button);
    expect(button).toHaveAccessibleName(text.quizzes.open('Repaso'));
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(text.quizzes.questionsEmpty)).toBeNull();
  });

  it('crear uno pide solo el nombre, lo deja abierto y avisa al renglón', async () => {
    let created = false;
    const api = withQuiz({
      listQuizzes: () => Promise.resolve(ok(created ? [{ ...QUIZ, id: CREATED }] : [])),
      createQuiz: () => {
        created = true;
        return Promise.resolve(ok(CREATED));
      },
    });
    const user = userEvent.setup();
    const { onChanged } = open(api);
    await user.type(await screen.findByLabelText(text.quizzes.createTitle), 'Repaso');
    await user.click(screen.getByRole('button', { name: text.quizzes.createButton }));
    await waitFor(() => {
      expect(api.createQuiz).toHaveBeenCalledWith('lesson', L1, 'Repaso', null);
    });
    expect(await screen.findByText(text.quizzes.created)).toBeVisible();
    expect(
      await screen.findByRole('button', { name: text.quizzes.closeFor('Repaso') }),
    ).toBeVisible();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('crea una pregunta de una correcta', async () => {
    const api = withQuiz();
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: text.quizzes.open('Repaso') }));
    await user.click(await screen.findByRole('button', { name: text.quizzes.newQuestion }));
    await user.type(
      screen.getByLabelText(text.quizzes.promptLabel),
      '¿Cuántas cámaras tiene el corazón?',
    );
    await user.type(screen.getByLabelText(text.quizzes.optionLabel(1)), 'Cuatro');
    await user.type(screen.getByLabelText(text.quizzes.optionLabel(2)), 'Dos');
    await user.click(screen.getByRole('button', { name: text.quizzes.saveQuestion }));
    expect(await screen.findByText(text.quizzes.needCorrect)).toBeVisible();
    await user.click(screen.getByLabelText(text.quizzes.optionCorrect(1)));
    await user.click(screen.getByRole('button', { name: text.quizzes.saveQuestion }));
    await waitFor(() => {
      expect(api.saveQuestion).toHaveBeenCalled();
    });
    const [quizId, input] = api.saveQuestion.mock.calls[0] as [string, Record<string, unknown>];
    expect(quizId).toBe(Q1);
    expect(input).toMatchObject({
      kind: 'single',
      correct: ['o1'],
      options: [
        { id: 'o1', text: 'Cuatro' },
        { id: 'o2', text: 'Dos' },
      ],
    });
  });

  it('el tiempo límite va con los datos del cuestionario y se revisa antes de mandarlo', async () => {
    const api = withQuiz();
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: text.quizzes.open('Repaso') }));
    await unfold(user, text.quizzes.dataTitle);
    const limit = screen.getByLabelText(text.quizzes.timeLabel);
    const form = within(limit.closest('form') as HTMLElement);
    await user.type(limit, '999');
    await user.click(form.getByRole('button', { name: text.save }));
    expect(await screen.findByText(text.hints.invalid_time as string)).toBeVisible();
    expect(api.updateQuiz).not.toHaveBeenCalled();
    await user.clear(limit);
    await user.type(limit, '20');
    await user.click(form.getByRole('button', { name: text.save }));
    await waitFor(() => {
      expect(api.updateQuiz).toHaveBeenCalledWith(Q1, 'Repaso', 1200);
    });
  });

  it('publicar uno sin preguntas explica qué falta', async () => {
    const api = withQuiz({
      setQuizStatus: () => Promise.resolve(fail('invalid', 'needs_questions')),
    });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: text.quizzes.open('Repaso') }));
    const publish = await screen.findByRole('button', { name: text.publishFor('Repaso') });
    expect(publish).toHaveTextContent(`${text.publish} ${text.quizzes.noun}`);
    await user.click(publish);
    expect(await screen.findByText(text.hints.needs_questions as string)).toBeVisible();
  });

  const PUBLISHED_QUIZ = { ...QUIZ, status: 'published', questionCount: 1 };
  const withPublishedQuiz = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
    withLesson({
      listQuizzes: () => Promise.resolve(ok([PUBLISHED_QUIZ])),
      getQuiz: () =>
        Promise.resolve(
          ok({ ...PUBLISHED_QUIZ, scope: 'lesson', hasAttempts: false, questions: [] }),
        ),
      ...overrides,
    });

  it('esconder un cuestionario dice que los alumnos ya no lo pueden empezar, no que lo siguen viendo', async () => {
    const api = withPublishedQuiz();
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: text.quizzes.open('Repaso') }));
    // Antes de tocar nada ya dice qué pasa al esconderlo
    expect(await screen.findByText(text.quizzes.publishNote)).toBeVisible();
    await user.click(await screen.findByRole('button', { name: text.hideFor('Repaso') }));
    await waitFor(() => {
      expect(api.setQuizStatus).toHaveBeenCalledWith(Q1, 'hidden');
    });
    expect(await screen.findByText(text.quizzes.hidden)).toBeVisible();
    expect(text.quizzes.hidden).not.toBe(text.hidden);
    expect(screen.queryByText(text.hidden)).toBeNull();
    // Este no tiene tiempo límite. Con 20270209000002 quien ya lo había abierto lo envía hasta 24 horas después, así que
    // el aviso no dice que solo termina quien iba en un intento con tiempo
    expect(PUBLISHED_QUIZ.timeLimitSeconds).toBeNull();
    expect(text.quizzes.hidden).not.toMatch(/intento con tiempo/);
    expect(text.quizzes.hidden).toMatch(/24 horas/);
  });

  it('si es lo único que tiene la clase, la base no deja esconderlo y el aviso dice por qué', async () => {
    const api = withPublishedQuiz({
      setQuizStatus: () => Promise.resolve(fail('invalid', 'last_content')),
    });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: text.quizzes.open('Repaso') }));
    await user.click(await screen.findByRole('button', { name: text.hideFor('Repaso') }));
    // Con su propio texto, no con el genérico de «Revisa los datos»
    const hint = text.hints.last_content;
    expect(hint).toBeTruthy();
    expect(await screen.findByText(hint as string)).toBeVisible();
    expect(screen.queryByText(text.failed.invalid)).toBeNull();
  });
});
