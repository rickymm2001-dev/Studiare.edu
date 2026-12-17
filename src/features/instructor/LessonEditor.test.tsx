// @vitest-environment jsdom
// Lo de adentro de una clase (D1), con una API falsa. Su video, sus archivos, sus datos y sus cuestionarios con sus
// preguntas. Cada cambio avisa al renglón de afuera, que es el que dice cuánto tiene la clase
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import type { InstructorApi } from '@/data/instructor/api';
import type { Playback, PlaybackResult } from '@/data/video/lessonVideo';
import { t } from '@/i18n/es-MX';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { LessonEditor } from './LessonEditor';

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => {
  cleanup();
  // Lo que el panel recuerda de las subidas incompletas vive en la pestaña
  sessionStorage.clear();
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

function open(api: InstructorApi, tools: Tools = {}) {
  const onChanged = vi.fn();
  render(
    <LessonEditor
      api={api}
      lessonId={L1}
      status="draft"
      onChanged={onChanged}
      onDelete={() => Promise.resolve(null)}
      // Sin dato, como un archivo que el navegador no sabe leer
      readDuration={tools.readDuration ?? (() => Promise.resolve(null))}
      loadPlayback={tools.loadPlayback}
    />,
  );
  return { onChanged };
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

  it('cancelar a media subida dice que el video quedó incompleto y no lo da por cargado', async () => {
    // El servidor apunta la clase al video nuevo antes de que suba. Después de cancelar, la clase ya lo trae
    let registered = false;
    let stalls = true;
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: registered ? [VIDEO] : [] })),
      uploadLessonVideo: (input: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          registered = true;
          if (!stalls) {
            resolve({ ok: true });
            return;
          }
          input.signal?.addEventListener('abort', () => {
            resolve({ ok: false, reason: 'aborted', incomplete: true });
          });
        }),
    });
    const user = userEvent.setup();
    const { onChanged } = open(api);
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await user.click(await screen.findByRole('button', { name: text.lesson.videoCancel }));
    expect(await screen.findByText(text.lesson.videoIncompleteAfter.aborted(1))).toBeVisible();
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(text.lesson.videoIncomplete)).toBeVisible();
    expect(screen.queryByText(text.lesson.videoReady)).toBeNull();
    // Cerrar la clase y volver a abrirla no lo da por cargado
    cleanup();
    open(api);
    const list = await screen.findByRole('list', { name: text.lesson.videoListLabel });
    expect(within(list).getByText(text.lesson.videoIncomplete)).toBeVisible();
    expect(within(list).queryByText(text.lesson.videoReady)).toBeNull();
    // Lo que sigue es volver a subir ese mismo video, no agregar otro
    const what = screen.getByLabelText(text.lesson.partLabel);
    expect(what).toHaveValue('1');
    expect(options(what)).toEqual([text.lesson.partNew(2), text.lesson.partRetry(1)]);
    // Al subirlo completo deja de estar incompleto
    stalls = false;
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await noteStarting(text.lesson.videoDone)).toBeVisible();
    expect(api.uploadLessonVideo.mock.calls[1]?.[0]).toMatchObject({ part: 1 });
    expect(within(list).getByText(text.lesson.videoReady)).toBeVisible();
    expect(within(list).queryByText(text.lesson.videoIncomplete)).toBeNull();
  });

  it('una subida que se corta también deja el video como incompleto', async () => {
    let cut: (() => void) | null = null;
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })),
      uploadLessonVideo: () =>
        new Promise((resolve) => {
          cut = () => {
            resolve({ ok: false, reason: 'failed', incomplete: true });
          };
        }),
    });
    const user = userEvent.setup();
    open(api);
    await user.selectOptions(
      await screen.findByLabelText(text.lesson.partLabel),
      text.lesson.partReplace(1),
    );
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    // Mientras sube, ese video ya no se da por cargado. El servidor ya apunta al nuevo
    expect(await screen.findByText(text.lesson.videoUploadingNow)).toBeVisible();
    expect(screen.queryByText(text.lesson.videoReady)).toBeNull();
    (cut as (() => void) | null)?.();
    expect(await screen.findByText(text.lesson.videoIncompleteAfter.failed(1))).toBeVisible();
    expect(screen.queryByText(text.lesson.videoUploadingNow)).toBeNull();
    expect(screen.getByText(text.lesson.videoIncomplete)).toBeVisible();
    expect(screen.queryByText(text.lesson.videoReady)).toBeNull();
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
    expect(
      await screen.findByText(`${text.lesson.videoDone} ${text.lesson.videoDurationFailed}`),
    ).toBeVisible();
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({ lessonId: L1, part: 1 });
    expect(api.updateLesson).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('con un solo video, la duración de la clase se toma del archivo al subirlo', async () => {
    let duration: number | null = null;
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, durationSeconds: duration })),
      updateLesson: (_id: string, _title: string, _description: string, seconds: number) => {
        duration = seconds;
        return Promise.resolve(ok(true));
      },
    });
    const user = userEvent.setup();
    open(api, { readDuration: () => Promise.resolve(754) });
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    expect(await screen.findByText(text.lesson.videoFileDuration('12 min 34 s'))).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(
      await screen.findByText(
        `${text.lesson.videoDone} ${text.lesson.videoDurationSaved('12 min 34 s')}`,
      ),
    ).toBeVisible();
    expect(api.updateLesson).toHaveBeenCalledWith(L1, 'Corazón', '', 754);
    // El campo de minutos muestra la nueva, y guardar otra cosa no la redondea ni la regresa a la anterior
    await unfold(user, text.lesson.dataTitle);
    const minutes = screen.getByLabelText(text.lesson.minutesLabel);
    await waitFor(() => {
      expect(minutes).toHaveValue('13');
    });
    await user.click(screen.getByRole('button', { name: text.save }));
    await waitFor(() => {
      expect(api.updateLesson).toHaveBeenLastCalledWith(L1, 'Corazón', '', 754);
    });
  });

  it('si la duración ya es la del archivo no la vuelve a guardar, y si no se puede guardar lo dice', async () => {
    const same = withLesson();
    const user = userEvent.setup();
    open(same, { readDuration: () => Promise.resolve(600) });
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await screen.findByText(text.lesson.videoDone)).toBeVisible();
    expect(same.updateLesson).not.toHaveBeenCalled();
    cleanup();

    const broken = withLesson({ updateLesson: () => Promise.resolve(fail('network')) });
    open(broken, { readDuration: () => Promise.resolve(754) });
    await screen.findByText(text.lesson.videoEmpty);
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(
      await screen.findByText(`${text.lesson.videoDone} ${text.lesson.videoDurationFailed}`),
    ).toBeVisible();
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
    expect(api.updateLesson).toHaveBeenCalledWith(L1, 'Corazón', '', 754);
    // Ya cambiado, lo siguiente vuelve a ser agregar
    expect(what).toHaveValue('');
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await waitFor(() => {
      expect(api.uploadLessonVideo.mock.calls[1]?.[0]).toMatchObject({ part: 2 });
    });
    // Con dos videos la duración de un archivo ya no es la de la clase
    expect(
      await screen.findByText(`${text.lesson.videoDone} ${text.lesson.videoDurationManual}`),
    ).toBeVisible();
    expect(api.updateLesson).toHaveBeenCalledTimes(1);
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

  it('Ver video abre el reproductor del alumno en esa parte y no manda avance', async () => {
    const playback: Playback = {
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
    const loadPlayback = vi.fn((_lesson: string, part: number): Promise<PlaybackResult> =>
      Promise.resolve({ ok: true, playback: { ...playback, part } }),
    );
    const api = withLesson({
      getLesson: () =>
        Promise.resolve(ok({ ...LESSON, assets: [VIDEO, { ...YOUTUBE, id: A1, part: 2 }] })),
    });
    const user = userEvent.setup();
    open(api, { loadPlayback });
    const view = await screen.findByRole('button', { name: text.lesson.videoViewFor(1) });
    expect(view).toHaveAttribute('aria-expanded', 'false');
    expect(loadPlayback).not.toHaveBeenCalled();
    await user.click(view);
    const region = await screen.findByRole('region', { name: text.lesson.videoViewLabel(1) });
    expect(await within(region).findByTitle(t.lanes.content.video.frameTitle)).toHaveAttribute(
      'src',
      playback.embedUrl,
    );
    expect(loadPlayback).toHaveBeenCalledWith(L1, 1);
    expect(within(region).getByText(t.lanes.content.video.staffNotice)).toBeVisible();
    expect(view).toHaveAttribute('aria-expanded', 'true');
    expect(view).toHaveAccessibleName(text.lesson.videoViewCloseFor(1));
    // El otro video se abre en el mismo lugar
    await user.click(screen.getByRole('button', { name: text.lesson.videoViewFor(2) }));
    expect(
      await screen.findByRole('region', { name: text.lesson.videoViewLabel(2) }),
    ).toBeVisible();
    await waitFor(() => {
      expect(loadPlayback).toHaveBeenLastCalledWith(L1, 2);
    });
    await user.click(screen.getByRole('button', { name: text.lesson.videoViewCloseFor(2) }));
    expect(screen.queryByRole('region', { name: text.lesson.videoViewLabel(2) })).toBeNull();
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
});
