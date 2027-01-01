// @vitest-environment jsdom
// Los archivos de entrada de las direcciones propias de una clase, un cuestionario y una subida. Por ahora llevan a la página
// del curso, con el estado de la navegación y sin dejar rastro en el historial
import { cleanup, render, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { BulkUploadScreen } from './BulkUploadScreen';
import { LessonEditorScreen } from './lesson/LessonEditorScreen';
import { QuizEditorScreen } from './QuizEditorScreen';

afterEach(cleanup);
const course = '/instructor/materias/curso-uno';

describe('direcciones propias del editor', () => {
  it.each([
    ['clases/clase-dos', '#clase-clase-dos'],
    ['cuestionarios/uno', ''],
    ['unidades/uno/subir', ''],
  ])('%s lleva a la página del curso', async (end, hash) => {
    const router = createMemoryRouter(
      [
        {
          path: '/instructor/materias/:subjectId',
          children: [
            { index: true },
            { path: 'clases/:lessonId', Component: LessonEditorScreen },
            { path: 'cuestionarios/:quizId', Component: QuizEditorScreen },
            { path: 'unidades/:blockId/subir', Component: BulkUploadScreen },
          ],
        },
      ],
      { initialEntries: [{ pathname: `${course}/${end}`, state: { from: 'admin' } }] },
    );
    render(<RouterProvider router={router} />);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(course);
    });
    expect(router.state.location.hash).toBe(hash);
    expect(router.state.location.state).toEqual({ from: 'admin' });
    expect(router.state.historyAction).toBe('REPLACE');
  });
});
