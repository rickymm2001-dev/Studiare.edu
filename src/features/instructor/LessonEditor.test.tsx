// @vitest-environment jsdom
// Lo de adentro de una clase (D1), con una API falsa. Su video, sus archivos, sus datos y sus cuestionarios con sus
// preguntas. Cada cambio avisa al renglón de afuera, que es el que dice cuánto tiene la clase
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import type { InstructorApi } from '@/data/instructor/api';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { LessonEditor } from './LessonEditor';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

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

function open(api: InstructorApi) {
  const onChanged = vi.fn();
  render(
    <LessonEditor
      api={api}
      lessonId={L1}
      status="draft"
      onChanged={onChanged}
      onDelete={() => Promise.resolve(null)}
    />,
  );
  return { onChanged };
}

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

  it('una subida en curso se puede cancelar', async () => {
    const api = withLesson({
      uploadLessonVideo: (input: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          input.signal?.addEventListener('abort', () => {
            resolve({ ok: false, reason: 'aborted' });
          });
        }),
    });
    const user = userEvent.setup();
    open(api);
    await screen.findByText(text.lesson.videoEmpty);
    expect(screen.queryByRole('button', { name: text.lesson.videoCancel })).toBeNull();
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await user.click(await screen.findByRole('button', { name: text.lesson.videoCancel }));
    expect(await screen.findByText(text.lesson.videoFailed.aborted)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.lesson.videoCancel })).toBeNull();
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
    await user.click(upload);
    expect(await screen.findByText(text.lesson.videoDone)).toBeVisible();
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({ lessonId: L1, part: 1 });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('con uno cargado deja agregar otro o cambiar el que está', async () => {
    const api = withLesson({
      getLesson: () => Promise.resolve(ok({ ...LESSON, assets: [VIDEO] })),
    });
    const user = userEvent.setup();
    open(api);
    const what = await screen.findByLabelText(text.lesson.partLabel);
    expect(
      within(what)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([text.lesson.partNew(2), text.lesson.partReplace(1)]);
    await user.selectOptions(what, text.lesson.partReplace(1));
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    expect(await screen.findByText(text.lesson.videoDone)).toBeVisible();
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({ part: 1 });
    // Ya cambiado, lo siguiente vuelve a ser agregar
    expect(what).toHaveValue('');
    choose();
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await waitFor(() => {
      expect(api.uploadLessonVideo.mock.calls[1]?.[0]).toMatchObject({ part: 2 });
    });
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
