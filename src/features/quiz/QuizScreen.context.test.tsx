// @vitest-environment jsdom
// Las fallas de un cuestionario se vuelven tarjetas de su clase también cuando se contesta desde Mis calificaciones
// o con un enlace directo, donde el contexto de la clase no viene en el estado de la ruta. Aquí se mira qué contexto
// le llega al componente de las tarjetas, que tiene sus propias pruebas en QuizMistakeCards.test.tsx
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OpenedQuiz, QuizGrades, QuizOverview, QuizResult } from '@/data/catalog/quizzes';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import type { LoadCatalog } from '@/features/store/loaders';
import { assessmentText } from '@/i18n/lanes/assessment';
import { contentLaneText } from '@/i18n/lanes/content';
import { CATALOG, IDS } from '../store/testFixtures';
import { lessonContextState } from './lessonContext';
import { QuizGradesScreen } from './QuizGradesScreen';
import { QuizScreen } from './QuizScreen';

vi.mock('./QuizMistakeCards', () => ({
  QuizMistakeCards: ({ context }: { context: LessonContext }) => (
    <p data-testid="tarjetas-de-fallas">{JSON.stringify(context)}</p>
  ),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const text = contentLaneText.quiz;
const QUIZ = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const QUESTION = '10000000-0000-4000-8000-000000000001';

const OPENED: OpenedQuiz = {
  id: QUIZ,
  title: 'Repaso de prueba',
  timeLimitSeconds: null,
  attemptId: null,
  secondsLeft: null,
  questions: [
    {
      id: QUESTION,
      kind: 'single',
      prompt: 'Una correcta',
      options: [
        { id: 'a', text: 'Opción uno' },
        { id: 'b', text: 'Opción dos' },
      ],
      graded: true,
    },
  ],
};
const RESULT: QuizResult = {
  attemptId: '20000000-0000-4000-8000-000000000001',
  score: 0,
  correctCount: 0,
  gradedCount: 1,
  openCount: 0,
  late: false,
  results: [{ questionId: QUESTION, status: 'incorrect', correct: ['b'], explanation: '' }],
};
const OVERVIEW: QuizOverview = {
  quiz: { id: QUIZ, title: 'Repaso de prueba', timeLimitSeconds: null, questionCount: 1 },
  course: { id: IDS.block1, title: 'Bloque uno' },
  open: null,
  attemptCount: 0,
  bestScore: null,
  attempts: [],
  historyLoaded: true,
  accountId: null,
  source: 'server',
};
const GRADES: QuizGrades = {
  course: { id: IDS.block1, title: 'Bloque uno', subjectTitle: 'Materia de prueba' },
  quizzes: [
    {
      id: QUIZ,
      title: 'Repaso de prueba',
      scope: 'lesson',
      lessonId: IDS.lesson2,
      lessonTitle: 'Clase dos',
      questionCount: 1,
      timeLimitSeconds: null,
      canOpen: true,
      attemptCount: 0,
      bestScore: null,
      lastScore: null,
      lastAt: null,
      attempts: [],
    },
  ],
};

/** Lo mismo que arma la página de la clase para la Clase dos */
const FROM_LESSON: LessonContext = {
  lessonId: IDS.lesson2,
  blockId: IDS.block1,
  courseTitle: 'Bloque uno',
  lessonTitle: 'Clase dos',
  subjectName: 'Materia de prueba',
};

const noCatalog: LoadCatalog = () => Promise.resolve({ ok: false, reason: 'failed' });
const catalogOk: LoadCatalog = () => Promise.resolve({ ok: true, catalog: CATALOG });

function renderAt(
  entry: string | { pathname: string; search: string; state: unknown },
  loadCatalog: LoadCatalog,
) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/cuestionario/:quizId"
          element={
            <QuizScreen
              loadOverview={() => Promise.resolve({ ok: true, overview: OVERVIEW })}
              openQuiz={() => Promise.resolve({ ok: true, quiz: OPENED })}
              submitQuiz={() => Promise.resolve({ ok: true, result: RESULT })}
              loadCatalog={loadCatalog}
              storage={null}
            />
          }
        />
        <Route
          path="/calificaciones/:blockId"
          element={
            <QuizGradesScreen loadGrades={() => Promise.resolve({ ok: true, grades: GRADES })} />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

/** Empieza, falla la única pregunta y envía. Regresa el contexto que recibió el componente de las tarjetas */
async function failAndReadContext(): Promise<LessonContext | null> {
  fireEvent.click(await screen.findByRole('button', { name: text.intro.start }));
  fireEvent.click(await screen.findByRole('radio', { name: /Opción uno/ }));
  // Es la única pregunta, así que al pie está Terminar intento. Luego el resumen y la confirmación
  fireEvent.click(screen.getByRole('button', { name: assessmentText.navigation.finish }));
  fireEvent.click(screen.getByRole('button', { name: assessmentText.summary.submit }));
  fireEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: assessmentText.summary.submit,
    }),
  );
  await screen.findByRole('heading', { name: text.resultTitle });
  const cards = screen.queryByTestId('tarjetas-de-fallas');
  return cards ? (JSON.parse(cards.textContent) as LessonContext) : null;
}

describe('Cuestionario, tarjetas de las fallas según de dónde se abre', () => {
  it('desde Mis calificaciones lleva el contexto de la clase, sin tener que buscarlo', async () => {
    const loadCatalog = vi.fn(noCatalog);
    renderAt(`/calificaciones/${IDS.block1}`, loadCatalog);
    fireEvent.click(await screen.findByRole('link', { name: text.startFor('Repaso de prueba') }));
    expect(await failAndReadContext()).toEqual(FROM_LESSON);
    expect(loadCatalog).not.toHaveBeenCalled();
  });

  it('con un enlace directo a /cuestionario/…?clase= arma el contexto con la vitrina', async () => {
    renderAt(`/cuestionario/${QUIZ}?clase=${IDS.lesson2}`, catalogOk);
    expect(await failAndReadContext()).toEqual(FROM_LESSON);
  });

  it('desde la clase usa el contexto que ella manda', async () => {
    const loadCatalog = vi.fn(noCatalog);
    renderAt(
      {
        pathname: `/cuestionario/${QUIZ}`,
        search: `?clase=${IDS.lesson2}`,
        state: lessonContextState(FROM_LESSON),
      },
      loadCatalog,
    );
    expect(await failAndReadContext()).toEqual(FROM_LESSON);
    expect(loadCatalog).not.toHaveBeenCalled();
  });

  it('sin clase en la dirección, o si la vitrina no la trae, no hay tarjetas, como antes', async () => {
    const first = renderAt(`/cuestionario/${QUIZ}`, catalogOk);
    expect(await failAndReadContext()).toBeNull();
    first.unmount();
    renderAt(`/cuestionario/${QUIZ}?clase=${IDS.lesson2}`, noCatalog);
    expect(await failAndReadContext()).toBeNull();
  });
});
