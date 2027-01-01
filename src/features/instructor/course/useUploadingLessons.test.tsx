// @vitest-environment jsdom
// Un video que empezó a subir en la pantalla de la clase se sabe también en la página del curso. El renglón lo dice y la clase no
// se puede eliminar mientras tanto
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fakeApi, ok } from '@/data/instructor/fakeApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { resetFileUploads, startFileUpload } from '../lesson/fileUploads';
import { resetVideoUploads, startVideoUpload } from '../lesson/videoUploads';
import { SubjectEditorScreen } from '../SubjectEditorScreen';

vi.setConfig({ testTimeout: 30_000 });
const text = panelsLaneText.instructor;
const S1 = '11111111-1111-4111-8111-111111111111';
const L1 = '33333333-3333-4333-8333-333333333333';
const tree = (arrived: boolean) => ({
  id: S1,
  title: 'Anatomía',
  description: '',
  status: 'draft',
  blocks: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Tórax',
      description: '',
      status: 'draft',
      lessons: [
        {
          id: L1,
          title: 'Corazón',
          status: 'draft',
          durationSeconds: null,
          assetCount: arrived ? 1 : 0,
          quizCount: 0,
          hasVideo: arrived,
          videoPending: false,
          fileCount: 0,
        },
      ],
    },
  ],
});

beforeEach(() => {
  usePreferences.setState({ role: 'instructor' });
});
afterEach(() => {
  cleanup();
  resetVideoUploads();
  resetFileUploads();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

it('el curso sabe de un video que empezó a subir en otra pantalla', async () => {
  const user = userEvent.setup();
  let arrived = false;
  let finish: ((value: unknown) => void) | undefined;
  const api = fakeApi({
    getSubject: () => Promise.resolve(ok(tree(arrived))),
    uploadLessonVideo: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const file = new File(['x'], 'clase.mp4', { type: 'video/mp4' });
  void startVideoUpload({ api, lessonId: L1, part: 1, file, durationNote: null });
  render(
    <MemoryRouter initialEntries={[text.subjectPath(S1)]}>
      <Routes>
        <Route path="/instructor/materias/:subjectId" element={<SubjectEditorScreen api={api} />} />
      </Routes>
    </MemoryRouter>,
  );
  const row = () =>
    screen.getByText('Corazón', { selector: '[data-lesson] *' }).closest('[data-lesson]');
  expect(await screen.findByText(text.subject.videoUploading)).toBeInTheDocument();
  expect(row()).not.toHaveTextContent(text.subject.missingVideo);
  const open = async () => {
    await user.click(screen.getByRole('button', { name: text.subject.lessonMenuFor('Corazón') }));
    return within(await screen.findByRole('menu')).getByRole('menuitem', {
      name: text.subject.lessonDelete,
    });
  };
  expect(await open()).toHaveAttribute('aria-disabled', 'true');
  await user.keyboard('{Escape}');
  // Al llegar, el curso se vuelve a leer solo
  arrived = true;
  act(() => finish?.({ ok: true }));
  await waitFor(() => {
    expect(screen.queryByText(text.subject.videoUploading)).toBeNull();
  });
  expect(row()).not.toHaveTextContent(text.subject.missingVideo);
  expect(await open()).not.toHaveAttribute('aria-disabled', 'true');
});

it('un archivo que termina de subir con el curso a la vista lo vuelve a leer', async () => {
  let finish: ((value: unknown) => void) | undefined;
  const api = fakeApi({
    getSubject: () => Promise.resolve(ok(tree(true))),
    uploadLessonFile: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const file = new File(['x'], 'guia.pdf', { type: 'application/pdf' });
  void startFileUpload({ api, lessonId: L1, file, name: 'Guía' });
  render(
    <MemoryRouter initialEntries={[text.subjectPath(S1)]}>
      <Routes>
        <Route path="/instructor/materias/:subjectId" element={<SubjectEditorScreen api={api} />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByText('Corazón', { selector: '[data-lesson] *' });
  const reads = api.getSubject.mock.calls.length;
  act(() => finish?.({ ok: true }));
  await waitFor(() => {
    expect(api.getSubject.mock.calls.length).toBe(reads + 1);
  });
});
