// @vitest-environment jsdom
// Las direcciones propias de una clase y de un cuestionario. Cada una pinta su pantalla y se queda en su dirección. Lo que hace
// cada pantalla está en lesson/LessonEditorScreen.test.tsx y en QuizEditorScreen.test.tsx
import { cleanup, render, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { fail, fakeApi } from '@/data/instructor/fakeApi';
import { LessonEditorScreen } from './lesson/LessonEditorScreen';
import { QuizEditorScreen } from './QuizEditorScreen';

afterEach(cleanup);
const course = '/instructor/materias/curso-uno';

describe('direcciones propias del editor', () => {
  it.each([['clases/clase-dos'], ['cuestionarios/uno']])(
    '%s se queda en su dirección, con lo de dónde se llegó',
    async (end) => {
      const api = fakeApi({
        getSubject: () => Promise.resolve(fail('not_found')),
        getLesson: () => Promise.resolve(fail('not_found')),
        getQuiz: () => Promise.resolve(fail('not_found')),
      });
      const router = createMemoryRouter(
        [
          {
            path: '/instructor/materias/:subjectId',
            children: [
              { index: true },
              { path: 'clases/:lessonId', element: <LessonEditorScreen api={api} /> },
              { path: 'cuestionarios/:quizId', element: <QuizEditorScreen api={api} /> },
            ],
          },
        ],
        { initialEntries: [{ pathname: `${course}/${end}`, state: { from: 'admin' } }] },
      );
      render(<RouterProvider router={router} />);
      await waitFor(() => {
        expect((end.startsWith('clases') ? api.getLesson : api.getQuiz).mock.calls).toHaveLength(1);
      });
      expect(router.state.location).toMatchObject({
        pathname: `${course}/${end}`,
        hash: '',
        state: { from: 'admin' },
      });
    },
  );
});
