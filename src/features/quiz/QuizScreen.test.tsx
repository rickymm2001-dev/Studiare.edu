// @vitest-environment jsdom
// Reproductor de cuestionario. Primero la pantalla de inicio, que no abre el intento. Al dar Empezar, cada tipo se
// contesta con teclado y etiquetas, el servidor califica, y el resultado trae la correcta y la explicación. Las
// respuestas a medias se guardan en el dispositivo por cuenta y cuestionario. Estados de carga, error, sin acceso y
// otro dispositivo
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  OpenedQuiz,
  QuizAttemptSummary,
  QuizOverview,
  QuizResult,
} from '@/data/catalog/quizzes';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { assessmentText } from '@/i18n/lanes/assessment';
import { contentLaneText } from '@/i18n/lanes/content';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { readStudyMarks } from '../progress/studyMarks';
import type { LoadQuizOverviewFn, OpenQuizFn, SubmitQuizFn } from './loaders';
import { recordQuizScore } from './localQuizScores';
import { QUIZ_DRAFT_PREFIX } from './quizDraftStore';
import { attemptDate } from './quizHistory';
import { QuizScreen } from './QuizScreen';

// En computadora, con la navegación siempre a la vista. El teléfono se prueba en QuizPagedPlayer.test.tsx
beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

const text = contentLaneText.quiz;
const flow = assessmentText;
const QUIZ = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const Q = {
  single: '10000000-0000-4000-8000-000000000001',
  multiple: '10000000-0000-4000-8000-000000000002',
  tf: '10000000-0000-4000-8000-000000000003',
  fill: '10000000-0000-4000-8000-000000000004',
  open: '10000000-0000-4000-8000-000000000005',
};
const ATTEMPT = '20000000-0000-4000-8000-000000000001';
const ACCOUNT = '30000000-0000-4000-8000-000000000001';
const COURSE = '40000000-0000-4000-8000-000000000001';

/** Un almacenamiento en memoria, para que cada prueba tenga el suyo y se pueda mirar */
function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    key: (index) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
}
const draftKey = (account = ACCOUNT) => `${QUIZ_DRAFT_PREFIX}${account}.${QUIZ}`;
interface SavedDraft {
  attemptId: string | null;
  answers: Record<string, unknown>;
}
const savedDraft = (storage: Storage, account = ACCOUNT): SavedDraft =>
  JSON.parse(storage.getItem(draftKey(account)) ?? '{}') as SavedDraft;

const quiz = (extra: Partial<OpenedQuiz> = {}): OpenedQuiz => ({
  id: QUIZ,
  title: 'Repaso de prueba',
  timeLimitSeconds: null,
  attemptId: null,
  secondsLeft: null,
  questions: [
    {
      id: Q.single,
      kind: 'single',
      prompt: 'Una correcta',
      options: [
        { id: 'a', text: 'Opción uno' },
        { id: 'b', text: 'Opción dos' },
      ],
      graded: true,
    },
    {
      id: Q.multiple,
      kind: 'multiple',
      prompt: 'Varias correctas',
      options: [
        { id: 'a', text: 'Alfa' },
        { id: 'b', text: 'Beta' },
        { id: 'c', text: 'Gamma' },
      ],
      graded: true,
    },
    {
      id: Q.tf,
      kind: 'true_false',
      prompt: 'Verdadero o falso',
      options: [
        { id: 'true', text: 'Verdadero' },
        { id: 'false', text: 'Falso' },
      ],
      graded: true,
    },
    { id: Q.fill, kind: 'fill_blank', prompt: 'Completa', options: [], graded: true },
    {
      id: Q.open,
      kind: 'fill_blank',
      prompt: 'Pregunta sin calificar',
      options: [],
      graded: false,
    },
  ],
  ...extra,
});

const opened =
  (extra: Partial<OpenedQuiz> = {}): OpenQuizFn =>
  () =>
    Promise.resolve({ ok: true as const, quiz: quiz(extra) });

const RESULT: QuizResult = {
  attemptId: ATTEMPT,
  score: 50,
  correctCount: 2,
  gradedCount: 4,
  openCount: 1,
  late: false,
  results: [
    { questionId: Q.single, status: 'correct', correct: ['b'], explanation: 'Porque la dos' },
    { questionId: Q.multiple, status: 'incorrect', correct: ['a', 'c'], explanation: '' },
    { questionId: Q.tf, status: 'correct', correct: ['true'], explanation: '' },
    { questionId: Q.fill, status: 'unanswered', correct: ['Núcleo'], explanation: 'Es el núcleo' },
    { questionId: Q.open, status: 'open', correct: null, explanation: 'Se comenta en clase' },
  ],
};

/** La pantalla de inicio como la manda el servidor. Sin intentos y sin nada corriendo, salvo lo que se cambie */
const overview = (extra: Partial<QuizOverview> = {}): QuizOverview => ({
  quiz: { id: QUIZ, title: 'Repaso de prueba', timeLimitSeconds: null, questionCount: 5 },
  course: { id: COURSE, title: 'Tórax' },
  open: null,
  attemptCount: 0,
  bestScore: null,
  attempts: [],
  historyLoaded: true,
  accountId: ACCOUNT,
  source: 'server',
  ...extra,
});
const overviewOf =
  (extra: Partial<QuizOverview> = {}): LoadQuizOverviewFn =>
  () =>
    Promise.resolve({ ok: true as const, overview: overview(extra) });
const TIMED = { id: QUIZ, title: 'Repaso de prueba', timeLimitSeconds: 600, questionCount: 5 };
const timedOverview = (extra: Partial<QuizOverview> = {}) => overviewOf({ quiz: TIMED, ...extra });

const attempt = (
  id: string,
  day: number,
  score: number,
  extra: Partial<QuizAttemptSummary> = {},
): QuizAttemptSummary => ({
  id,
  submittedAt: `2027-01-${String(day).padStart(2, '0')}T16:00:00Z`,
  score,
  correctCount: Math.floor(score / 10),
  gradedCount: 10,
  openCount: 0,
  late: false,
  ...extra,
});

const renderQuiz = (
  open: OpenQuizFn,
  submit: SubmitQuizFn,
  extra: { loadOverview?: LoadQuizOverviewFn; storage?: Storage; now?: () => number } = {},
) =>
  render(
    <MemoryRouter>
      <QuizScreen
        quizId={QUIZ}
        loadOverview={extra.loadOverview ?? overviewOf()}
        openQuiz={open}
        submitQuiz={submit}
        storage={extra.storage ?? memoryStorage()}
        {...(extra.now ? { now: extra.now } : {})}
      />
    </MemoryRouter>,
  );

/** Espera la pantalla de inicio y da Empezar, Continuar o Empezar de nuevo */
const begin = async (name: string = text.intro.start) => {
  fireEvent.click(await screen.findByRole('button', { name }));
  await screen.findByRole('navigation', { name: flow.navigation.title });
};
const navigation = () => within(screen.getByRole('navigation', { name: flow.navigation.title }));
/** Va a una pregunta por su cuadro */
const goTo = (number: number) => {
  fireEvent.click(
    navigation().getByRole('button', { name: new RegExp(`^Pregunta ${String(number)},`) }),
  );
};
/** Terminar intento, Enviar todo y terminar en el resumen, y confirmar */
const submitAll = () => {
  const finish = navigation().queryByRole('button', { name: flow.navigation.finish });
  if (finish) fireEvent.click(finish);
  fireEvent.click(screen.getByRole('button', { name: flow.summary.submit }));
  fireEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: flow.summary.submit }),
  );
};
const expectAnswered = (count: number) => {
  expect(navigation().getByText(flow.navigation.answeredCount(count))).toBeVisible();
};

describe('Cuestionario, pantalla de inicio', () => {
  it('dice cuántas preguntas hay y que no tiene tiempo, y no abre el intento hasta dar Empezar', async () => {
    const user = userEvent.setup();
    const open = vi.fn(opened());
    renderQuiz(open, vi.fn());
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Repaso de prueba' }),
    ).toBeVisible();
    expect(screen.getByText(`${text.questions(5)}. ${text.intro.noTimeLimit}`)).toBeVisible();
    expect(screen.getByText(text.intro.untimedRule)).toBeVisible();
    expect(screen.getByText(text.intro.neverTaken)).toBeVisible();
    // Sin intentos no hay tarjeta de intentos que repita lo mismo
    expect(screen.queryByRole('heading', { name: text.history.title })).toBeNull();
    // Ni preguntas ni envío antes de empezar
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('navigation', { name: flow.navigation.title })).toBeNull();
    expect(open).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: text.intro.start }));
    expect(await screen.findByRole('navigation', { name: flow.navigation.title })).toBeVisible();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith(QUIZ);
  });

  it('con tiempo dice los minutos y que el reloj empieza al dar Empezar', async () => {
    renderQuiz(vi.fn(opened()), vi.fn(), { loadOverview: timedOverview() });
    expect(await screen.findByText(`${text.questions(5)}. ${text.timeLimit(10)}`)).toBeVisible();
    expect(screen.getByText(text.intro.timedRule)).toBeVisible();
  });

  it('muestra tu mejor y tu último resultado y cada intento que guarda el servidor', async () => {
    const attempts = [
      attempt('a3', 20, 70),
      attempt('a2', 19, 0, { late: true }),
      attempt('a1', 18, 90.5),
    ];
    renderQuiz(vi.fn(opened()), vi.fn(), {
      loadOverview: overviewOf({ attempts, attemptCount: 3, bestScore: 90.5 }),
    });
    const results = within(await screen.findByLabelText(text.intro.resultsLabel));
    expect(results.getByText(text.intro.bestLabel).nextElementSibling).toHaveTextContent(
      text.score('91'),
    );
    expect(results.getByText(text.intro.lastLabel).nextElementSibling).toHaveTextContent(
      text.score('70'),
    );
    expect(results.getByText(text.intro.attemptsLabel).nextElementSibling).toHaveTextContent('3');
    const history = within(screen.getByRole('region', { name: text.history.title }));
    const rows = history.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent(attemptDate('2027-01-20T16:00:00Z'));
    expect(rows[0]).toHaveTextContent(text.history.row(7, 10));
    expect(rows[0]).toHaveTextContent(text.score('70'));
    expect(rows[1]).toHaveTextContent(text.history.late);
    expect(rows[2]).toHaveTextContent(text.score('91'));
    // De aquí se llega a Mis calificaciones del curso
    expect(screen.getByRole('link', { name: text.history.gradesLink })).toHaveAttribute(
      'href',
      `/calificaciones/${COURSE}`,
    );
  });

  it('guarda los intentos anteriores bajo un desplegable y avisa si el servidor tiene más', async () => {
    const attempts = Array.from({ length: 7 }, (_, index) => attempt(`a${index}`, 20 - index, 50));
    renderQuiz(vi.fn(opened()), vi.fn(), {
      loadOverview: overviewOf({ attempts, attemptCount: 40, bestScore: 50 }),
    });
    expect(await screen.findByText(text.history.older(2))).toBeVisible();
    expect(screen.getByText(text.history.truncated(7, 40))).toBeVisible();
  });

  it('si abrir falla por la red, avisa y deja intentar otra vez sin salir del inicio', async () => {
    const user = userEvent.setup();
    const open = vi
      .fn<OpenQuizFn>()
      .mockResolvedValueOnce({ ok: false as const, reason: 'failed' })
      .mockRejectedValueOnce(new Error('red'))
      .mockResolvedValueOnce({ ok: true as const, quiz: quiz() });
    renderQuiz(open, vi.fn());
    await user.click(await screen.findByRole('button', { name: text.intro.start }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.intro.openFailed);
    await user.click(screen.getByRole('button', { name: text.intro.start }));
    await waitFor(() => {
      expect(open).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(text.intro.openFailed);
    await user.click(screen.getByRole('button', { name: text.intro.start }));
    expect(await screen.findByRole('navigation', { name: flow.navigation.title })).toBeVisible();
  });

  it('si al empezar ya no hay acceso, lo dice', async () => {
    const user = userEvent.setup();
    renderQuiz(() => Promise.resolve({ ok: false as const, reason: 'no_access' }), vi.fn());
    await user.click(await screen.findByRole('button', { name: text.intro.start }));
    expect(await screen.findByText(text.noAccessTitle)).toBeVisible();
  });

  it('pide la pantalla de inicio con la clase de la que viene y la lleva a Mis calificaciones', async () => {
    const loadOverview = vi.fn(overviewOf());
    const lesson = '50000000-0000-4000-8000-000000000001';
    render(
      <MemoryRouter initialEntries={[`/cuestionario/${QUIZ}?clase=${lesson}`]}>
        <QuizScreen
          quizId={QUIZ}
          loadOverview={loadOverview}
          openQuiz={opened()}
          submitQuiz={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('link', { name: text.history.gradesLink })).toHaveAttribute(
      'href',
      `/calificaciones/${COURSE}?clase=${lesson}`,
    );
    expect(loadOverview).toHaveBeenCalledWith(QUIZ, lesson);
  });
});

describe('Cuestionario, contestar y enviar', () => {
  it('contesta los cuatro tipos con el teclado y manda solo lo contestado', async () => {
    const user = userEvent.setup();
    const submit = vi.fn<SubmitQuizFn>(() =>
      Promise.resolve({ ok: true as const, result: RESULT }),
    );
    renderQuiz(opened(), submit);
    await begin();

    // Una correcta y verdadero o falso son radios. Varias correctas, casillas
    await user.click(screen.getByRole('radio', { name: /Opción dos/ }));
    await user.click(screen.getByRole('button', { name: flow.navigation.next }));
    await user.click(screen.getByRole('checkbox', { name: /Gamma/ }));
    await user.click(screen.getByRole('checkbox', { name: /Alfa/ }));
    await user.click(screen.getByRole('button', { name: flow.navigation.next }));
    await user.click(screen.getByRole('radio', { name: /Verdadero/ }));
    // La abierta avisa que no cuenta. Sin contestar la de completar
    goTo(5);
    expect(screen.getByText(flow.question.ungraded)).toBeVisible();
    expectAnswered(3);
    expect(navigation().getByText(flow.navigation.unansweredCount(2))).toBeVisible();

    submitAll();
    await waitFor(() => {
      expect(submit).toHaveBeenCalledTimes(1);
    });
    expect(submit).toHaveBeenCalledWith(
      QUIZ,
      { [Q.single]: 'b', [Q.multiple]: ['a', 'c'], [Q.tf]: 'true' },
      null,
    );
  });

  it('escribe la de completar y la manda tal cual', async () => {
    const user = userEvent.setup();
    const submit = vi.fn<SubmitQuizFn>(() =>
      Promise.resolve({ ok: true as const, result: RESULT }),
    );
    renderQuiz(opened(), submit);
    await begin();
    goTo(4);
    await user.type(screen.getByRole('textbox', { name: text.fillLabel }), 'Núcleo');
    submitAll();
    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith(QUIZ, { [Q.fill]: 'Núcleo' }, null);
    });
  });

  it('muestra el resultado con la correcta y la explicación, y reintentar vuelve al inicio', async () => {
    const user = userEvent.setup();
    const open = vi.fn(opened());
    const loadOverview = vi.fn(overviewOf());
    const submit: SubmitQuizFn = () => Promise.resolve({ ok: true as const, result: RESULT });
    renderQuiz(open, submit, { loadOverview });
    await begin();
    await user.click(screen.getByRole('radio', { name: /Opción uno/ }));
    submitAll();

    const title = await screen.findByRole('heading', { name: text.resultTitle });
    expect(title).toHaveFocus();
    expect(screen.getByText(text.score('50'))).toBeVisible();
    expect(screen.getByText(text.scoreSummary(2, 4))).toBeVisible();
    expect(screen.getByText(text.openCount(1))).toBeVisible();
    // La respuesta correcta de lo que falló y su explicación. Lo que salió bien no repite la correcta
    expect(screen.getByText('C. Gamma', { exact: false })).toBeVisible();
    // Lo que salió bien llega cerrado y se abre para leer la explicación
    expect(screen.getByText('Porque la dos')).not.toBeVisible();
    await user.click(screen.getByText('Una correcta'));
    expect(screen.getByText('Porque la dos')).toBeVisible();
    expect(screen.getByText('Es el núcleo')).toBeVisible();
    expect(screen.getByText('Núcleo')).toBeVisible();
    expect(screen.getAllByText(text.statusCorrect).length).toBe(2);
    expect(screen.getByText(text.statusOpen)).toBeVisible();
    // Una abierta no se califica. Llega a la vista con lo que explica
    expect(screen.getByText('Se comenta en clase')).toBeVisible();
    // El intento ya quedó anotado en Mis calificaciones
    expect(screen.getByRole('link', { name: text.history.gradesLink })).toHaveAttribute(
      'href',
      `/calificaciones/${COURSE}`,
    );

    // Reintentar regresa al inicio, que vuelve a leer el historial. El intento nuevo empieza al dar Empezar
    await user.click(screen.getByRole('button', { name: text.retryQuiz }));
    expect(await screen.findByRole('button', { name: text.intro.start })).toBeVisible();
    expect(loadOverview).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenCalledTimes(1);
    await begin();
    expect(open).toHaveBeenCalledTimes(2);
    // Vuelve en blanco
    expectAnswered(0);
  });

  it('un fallo al enviar avisa y conserva las respuestas', async () => {
    const user = userEvent.setup();
    const submit = vi
      .fn<SubmitQuizFn>()
      .mockResolvedValueOnce({ ok: false as const, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true as const, result: RESULT });
    const storage = memoryStorage();
    renderQuiz(opened(), submit, { storage });
    await begin();
    await user.click(screen.getByRole('radio', { name: /Opción dos/ }));
    submitAll();
    expect(await screen.findByRole('alert')).toHaveTextContent(text.submitErrorFailed);
    // El aviso sale junto al botón de enviar, y al volver la respuesta sigue ahí
    fireEvent.click(screen.getByRole('button', { name: flow.summary.back }));
    expect(screen.getByRole('radio', { name: /Opción dos/ })).toBeChecked();
    // Un fallo de red no borra lo guardado
    expect(savedDraft(storage).answers).toEqual({ [Q.single]: 'b' });
    submitAll();
    expect(await screen.findByRole('heading', { name: text.resultTitle })).toBeVisible();
  });

  it('enviar deja una marca de estudio para la racha de quien tiene la sesión, y un envío que falla no', async () => {
    const user = userEvent.setup();
    usePreferences.setState({ sessionUserId: 'U1' });
    const submit = vi
      .fn<SubmitQuizFn>()
      .mockResolvedValueOnce({ ok: false as const, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true as const, result: RESULT });
    renderQuiz(opened(), submit);
    await begin();
    await user.click(screen.getByRole('radio', { name: /Opción dos/ }));
    submitAll();
    expect(await screen.findByRole('alert')).toHaveTextContent(text.submitErrorFailed);
    expect(readStudyMarks('U1')).toEqual([]);
    submitAll();
    expect(await screen.findByRole('heading', { name: text.resultTitle })).toBeVisible();
    expect(readStudyMarks('U1')).toEqual([{ kind: 'quiz', at: expect.any(Number) as number }]);
  });

  it('sin sesión en el dispositivo enviar no deja marca', async () => {
    const submit: SubmitQuizFn = () => Promise.resolve({ ok: true as const, result: RESULT });
    renderQuiz(opened(), submit);
    await begin();
    submitAll();
    expect(await screen.findByRole('heading', { name: text.resultTitle })).toBeVisible();
    expect(localStorage.getItem('studiare.estudio.marcas.v1')).toBeNull();
  });

  it('un cuestionario sin preguntas lo dice desde el inicio, sin botón de empezar', async () => {
    const open = vi.fn(opened({ questions: [] }));
    renderQuiz(open, vi.fn(), {
      loadOverview: overviewOf({
        quiz: { id: QUIZ, title: 'Repaso de prueba', timeLimitSeconds: null, questionCount: 0 },
      }),
    });
    expect(await screen.findByText(text.emptyTitle)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.intro.start })).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it('si al abrirlo ya no trae preguntas, también lo dice', async () => {
    renderQuiz(opened({ questions: [] }), vi.fn());
    fireEvent.click(await screen.findByRole('button', { name: text.intro.start }));
    expect(await screen.findByText(text.emptyTitle)).toBeVisible();
  });
});

describe('Cuestionario, respuestas a medias', () => {
  it('guarda lo contestado por cuenta y cuestionario, y al recargar ofrece continuar', async () => {
    const user = userEvent.setup();
    const storage = memoryStorage();
    const first = renderQuiz(opened(), vi.fn(), { storage });
    await begin();
    await user.click(screen.getByRole('radio', { name: /Opción dos/ }));
    goTo(2);
    await user.click(screen.getByRole('checkbox', { name: /Gamma/ }));
    expect(savedDraft(storage).answers).toEqual({ [Q.single]: 'b', [Q.multiple]: ['c'] });
    expect(savedDraft(storage).attemptId).toBeNull();
    first.unmount();

    // La recarga. La pantalla de inicio dice lo guardado y ofrece continuar o empezar de nuevo
    const open = vi.fn(opened());
    renderQuiz(open, vi.fn(), { storage });
    expect(await screen.findByRole('button', { name: text.intro.resume })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(/Tienes 2 respuestas guardadas/);
    expect(screen.getByRole('button', { name: text.intro.restart })).toBeVisible();
    expect(open).not.toHaveBeenCalled();
    await begin(text.intro.resume);
    // Abre en la página donde iba
    expect(screen.getByRole('checkbox', { name: /Gamma/ })).toBeChecked();
    expect(screen.getByText(text.intro.restoredNotice(2))).toBeVisible();
    expectAnswered(2);
    goTo(1);
    expect(screen.getByRole('radio', { name: /Opción dos/ })).toBeChecked();
  });

  it('empezar de nuevo borra lo guardado y abre en blanco', async () => {
    const user = userEvent.setup();
    const storage = memoryStorage();
    const first = renderQuiz(opened(), vi.fn(), { storage });
    await begin();
    await user.click(screen.getByRole('radio', { name: /Opción dos/ }));
    first.unmount();

    renderQuiz(opened(), vi.fn(), { storage });
    await begin(text.intro.restart);
    expect(screen.getByRole('radio', { name: /Opción dos/ })).not.toBeChecked();
    expectAnswered(0);
    expect(screen.queryByText(text.intro.restoredNotice(1))).toBeNull();
    expect(storage.getItem(draftKey())).toBeNull();
  });

  it('otra cuenta en el mismo dispositivo no ve esas respuestas', async () => {
    const user = userEvent.setup();
    const storage = memoryStorage();
    const first = renderQuiz(opened(), vi.fn(), { storage });
    await begin();
    await user.click(screen.getByRole('radio', { name: /Opción dos/ }));
    first.unmount();

    const other = '30000000-0000-4000-8000-000000000002';
    renderQuiz(opened(), vi.fn(), { storage, loadOverview: overviewOf({ accountId: other }) });
    expect(await screen.findByRole('button', { name: text.intro.start })).toBeVisible();
    expect(screen.queryByRole('button', { name: text.intro.restart })).toBeNull();
    await begin();
    expect(screen.getByRole('radio', { name: /Opción dos/ })).not.toBeChecked();
    // La primera cuenta conserva lo suyo
    expect(savedDraft(storage).answers).toEqual({ [Q.single]: 'b' });
    expect(storage.getItem(draftKey(other))).toBeNull();
  });

  it('sin cuenta conocida no guarda nada en el dispositivo', async () => {
    const user = userEvent.setup();
    const storage = memoryStorage();
    renderQuiz(opened(), vi.fn(), { storage, loadOverview: overviewOf({ accountId: null }) });
    await begin();
    await user.click(screen.getByRole('radio', { name: /Opción dos/ }));
    expect(storage.length).toBe(0);
  });

  it('enviar borra lo guardado, y quitar todas las respuestas también', async () => {
    const user = userEvent.setup();
    const storage = memoryStorage();
    const submit: SubmitQuizFn = () => Promise.resolve({ ok: true as const, result: RESULT });
    renderQuiz(opened(), submit, { storage });
    await begin();
    goTo(2);
    await user.click(screen.getByRole('checkbox', { name: /Gamma/ }));
    expect(storage.getItem(draftKey())).not.toBeNull();
    await user.click(screen.getByRole('checkbox', { name: /Gamma/ }));
    expect(storage.getItem(draftKey())).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: /Gamma/ }));
    submitAll();
    await screen.findByRole('heading', { name: text.resultTitle });
    expect(storage.getItem(draftKey())).toBeNull();
  });

  it('una respuesta guardada de una opción que ya no existe no se recupera', async () => {
    const storage = memoryStorage();
    storage.setItem(
      draftKey(),
      JSON.stringify({
        attemptId: null,
        deadline: null,
        savedAt: 1,
        answers: {
          [Q.single]: 'zz',
          [Q.tf]: 'true',
          'no-es-pregunta': 'x',
          [Q.multiple]: ['c', 'zz'],
        },
      }),
    );
    renderQuiz(opened(), vi.fn(), { storage });
    await begin(text.intro.resume);
    expect(screen.getByRole('radio', { name: /Opción dos/ })).not.toBeChecked();
    goTo(3);
    expect(screen.getByRole('radio', { name: /Verdadero/ })).toBeChecked();
    goTo(2);
    expect(screen.getByRole('checkbox', { name: /Gamma/ })).toBeChecked();
    expectAnswered(2);
  });
});

describe('Cuestionario con tiempo', () => {
  it('el reloj no corre en el inicio. Al dar Empezar cuenta, manda el inicio y envía solo al llegar a cero', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const submit = vi.fn<SubmitQuizFn>(() =>
      Promise.resolve({ ok: true as const, result: RESULT }),
    );
    const open = vi.fn(opened({ timeLimitSeconds: 60, attemptId: ATTEMPT, secondsLeft: 3 }));
    renderQuiz(open, submit, { loadOverview: timedOverview() });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    // En la pantalla de inicio pasa el tiempo y no se abre ni se envía nada
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(open).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: text.intro.start }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(open).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('navigation', { name: flow.navigation.title })).toBeVisible();
    expect(screen.getAllByText('0:03').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('radio', { name: /Opción uno/ }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(submit).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(QUIZ, { [Q.single]: 'a' }, ATTEMPT);
    expect(screen.getByRole('heading', { name: text.resultTitle })).toBeVisible();
  });

  it('sin conexión al acabarse el tiempo, reintenta con esperas cada vez más largas y sin decir que ya envió', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const submit = vi.fn<SubmitQuizFn>(() =>
      Promise.resolve({ ok: false as const, reason: 'failed' as const }),
    );
    const open = vi.fn(opened({ timeLimitSeconds: 60, attemptId: ATTEMPT, secondsLeft: 1 }));
    renderQuiz(open, submit, { loadOverview: timedOverview() });
    const advance = (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    await advance(0);
    fireEvent.click(screen.getByRole('button', { name: text.intro.start }));
    await advance(0);
    await advance(1000);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent(text.timeUpRetrying);
    await advance(4000);
    expect(submit).toHaveBeenCalledTimes(1);
    await advance(1000);
    expect(submit).toHaveBeenCalledTimes(2);
    await advance(14_000);
    expect(submit).toHaveBeenCalledTimes(2);
    // Vuelve la conexión y llega el resultado
    submit.mockResolvedValue({ ok: true, result: RESULT });
    await advance(1000);
    expect(submit).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('heading', { name: text.resultTitle })).toBeVisible();
  });

  it('si el inicio ya no sirve, deja de guardar y vuelve al inicio sin abrir otro intento', async () => {
    const user = userEvent.setup();
    const submit = vi.fn<SubmitQuizFn>(() =>
      Promise.resolve({ ok: false as const, reason: 'no_start' }),
    );
    const open = vi.fn(opened({ timeLimitSeconds: 600, attemptId: ATTEMPT, secondsLeft: 500 }));
    const loadOverview = vi.fn(timedOverview());
    const storage = memoryStorage();
    renderQuiz(open, submit, { loadOverview, storage });
    await begin();
    await user.click(screen.getByRole('radio', { name: /Opción uno/ }));
    expect(savedDraft(storage).attemptId).toBe(ATTEMPT);
    submitAll();
    expect(await screen.findByRole('alert')).toHaveTextContent(text.submitErrorStart);
    // Ese inicio ya cerró. Lo contestado sigue en pantalla, pero no se guarda para otro intento
    goTo(1);
    expect(screen.getByRole('radio', { name: /Opción uno/ })).toBeChecked();
    expect(storage.getItem(draftKey())).toBeNull();
    await user.click(screen.getByRole('button', { name: text.restart }));
    expect(await screen.findByRole('button', { name: text.intro.start })).toBeVisible();
    expect(loadOverview).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe('Cuestionario, envío repetido', () => {
  it('si el inicio ya se envió, lo dice y vuelve al inicio', async () => {
    const user = userEvent.setup();
    const submit = vi.fn<SubmitQuizFn>(() =>
      Promise.resolve({ ok: false as const, reason: 'already_submitted' }),
    );
    const open = vi.fn(opened({ timeLimitSeconds: 600, attemptId: ATTEMPT, secondsLeft: 500 }));
    renderQuiz(open, submit, { loadOverview: timedOverview() });
    await begin();
    submitAll();
    expect(await screen.findByRole('alert')).toHaveTextContent(text.submitErrorAlready);
    await user.click(screen.getByRole('button', { name: text.restart }));
    expect(await screen.findByRole('button', { name: text.intro.start })).toBeVisible();
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe('Cuestionario con tiempo, intento en curso', () => {
  const timedQuiz = { timeLimitSeconds: 600, attemptId: ATTEMPT, secondsLeft: 80 };
  const stored = (attemptId: string) =>
    JSON.stringify({ attemptId, deadline: 5_000_000, savedAt: 1, answers: { [Q.single]: 'b' } });

  it('avisa que el tiempo sigue corriendo y recupera las respuestas de ese mismo inicio', async () => {
    const storage = memoryStorage();
    storage.setItem(draftKey(), stored(ATTEMPT));
    const open = vi.fn(opened(timedQuiz));
    renderQuiz(open, vi.fn(), {
      storage,
      loadOverview: timedOverview({ open: { attemptId: ATTEMPT, secondsLeft: 80 } }),
    });
    expect(await screen.findByRole('button', { name: text.intro.resume })).toBeVisible();
    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent(text.intro.running('1:20'));
    expect(notice).toHaveTextContent(text.intro.runningSaved(1));
    expect(notice).toHaveTextContent(text.intro.restartTimedNote);
    expect(open).not.toHaveBeenCalled();
    await begin(text.intro.resume);
    expect(screen.getByRole('radio', { name: /Opción dos/ })).toBeChecked();
    // El reloj es el del servidor, no uno nuevo
    expect(screen.getAllByText('1:20').length).toBeGreaterThan(0);
  });

  it('las respuestas de un inicio que ya cerró no se reviven en el intento nuevo', async () => {
    const storage = memoryStorage();
    storage.setItem(draftKey(), stored('20000000-0000-4000-8000-000000000009'));
    renderQuiz(opened(timedQuiz), vi.fn(), { storage, loadOverview: timedOverview() });
    // El servidor dice que no hay nada corriendo, así que solo se ofrece empezar
    expect(await screen.findByRole('button', { name: text.intro.start })).toBeVisible();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('button', { name: text.intro.restart })).toBeNull();
    await begin();
    expect(screen.getByRole('radio', { name: /Opción dos/ })).not.toBeChecked();
    // Lo guardado ya es del intento nuevo
    await waitFor(() => {
      expect(savedDraft(storage).attemptId).toBe(ATTEMPT);
    });
    await waitFor(() => {
      expect(savedDraft(storage).answers).toEqual({});
    });
  });

  it('con un intento corriendo y sin nada guardado solo ofrece continuar', async () => {
    renderQuiz(opened(timedQuiz), vi.fn(), {
      loadOverview: timedOverview({ open: { attemptId: ATTEMPT, secondsLeft: 80 } }),
    });
    expect(await screen.findByRole('button', { name: text.intro.resume })).toBeVisible();
    expect(screen.queryByRole('button', { name: text.intro.restart })).toBeNull();
    expect(screen.getByRole('status')).not.toHaveTextContent(text.intro.restartTimedNote);
  });
});

describe('Cuestionario, con la base sin la migración', () => {
  const direct = (extra: Partial<QuizOverview> = {}) =>
    overviewOf({ course: null, source: 'direct', ...extra });

  it('pinta el inicio con la vitrina y los intentos, sin el enlace a Mis calificaciones', async () => {
    renderQuiz(vi.fn(opened()), vi.fn(), {
      loadOverview: direct({ attempts: [attempt('a1', 18, 80)], attemptCount: 1, bestScore: 80 }),
    });
    expect(
      await screen.findByText(`${text.questions(5)}. ${text.intro.noTimeLimit}`),
    ).toBeVisible();
    expect(screen.getByText(text.history.row(8, 10))).toBeVisible();
    expect(screen.queryByRole('link', { name: text.history.gradesLink })).toBeNull();
  });

  it('un cuestionario que la vitrina no muestra igual se puede empezar', async () => {
    renderQuiz(vi.fn(opened()), vi.fn(), { loadOverview: direct({ quiz: null }) });
    expect(await screen.findByRole('heading', { level: 1, name: text.sectionTitle })).toBeVisible();
    await begin();
    expect(screen.getByRole('heading', { level: 1, name: 'Repaso de prueba' })).toBeVisible();
  });

  it('sin historial del servidor usa el último resultado de este dispositivo', async () => {
    recordQuizScore(QUIZ, 64);
    renderQuiz(vi.fn(opened()), vi.fn(), { loadOverview: direct({ historyLoaded: false }) });
    const results = within(await screen.findByLabelText(text.intro.resultsLabel));
    expect(results.getByText(text.intro.localLastLabel).nextElementSibling).toHaveTextContent(
      text.score('64'),
    );
    expect(screen.getByText(text.intro.localLastNote)).toBeVisible();
    expect(screen.getByText(text.history.unavailable)).toBeVisible();
  });

  it('con un intento con tiempo guardado aquí y todavía vigente, avisa con el reloj de este dispositivo', async () => {
    const storage = memoryStorage();
    storage.setItem(
      draftKey(),
      JSON.stringify({
        attemptId: ATTEMPT,
        deadline: 1_090_000,
        savedAt: 1,
        answers: { [Q.single]: 'b' },
      }),
    );
    renderQuiz(vi.fn(opened()), vi.fn(), {
      storage,
      now: () => 1_000_000,
      loadOverview: direct({ quiz: TIMED }),
    });
    expect(await screen.findByRole('button', { name: text.intro.resume })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(text.intro.runningEstimated('1:30'));
  });
});

describe('Cuestionario, estados', () => {
  it('muestra la carga y luego la pantalla de inicio', async () => {
    renderQuiz(opened(), vi.fn());
    expect(screen.getByRole('status')).toHaveTextContent(text.loading);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Repaso de prueba' }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: text.intro.start })).toBeVisible();
  });

  it('un fallo de carga deja reintentar', async () => {
    const user = userEvent.setup();
    const loadOverview = vi
      .fn<LoadQuizOverviewFn>()
      .mockResolvedValueOnce({ ok: false as const, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true as const, overview: overview() });
    renderQuiz(opened(), vi.fn(), { loadOverview });
    expect(await screen.findByText(text.errorTitle)).toBeVisible();
    await user.click(screen.getByRole('button'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Repaso de prueba' }),
    ).toBeVisible();
  });

  it('una carga que lanza se trata como fallo', async () => {
    renderQuiz(opened(), vi.fn(), { loadOverview: () => Promise.reject(new Error('red')) });
    expect(await screen.findByText(text.errorTitle)).toBeVisible();
  });

  it('sin conexión sigue diciendo el último resultado guardado en este dispositivo', async () => {
    recordQuizScore(QUIZ, 72);
    renderQuiz(opened(), vi.fn(), { loadOverview: () => Promise.reject(new Error('red')) });
    expect(await screen.findByText(text.errorTitle)).toBeVisible();
    expect(screen.getByText(text.lastScore(72))).toBeVisible();
  });

  it('sin acceso manda a la tienda y no abre nada', async () => {
    const open = vi.fn(opened());
    renderQuiz(open, vi.fn(), {
      loadOverview: () => Promise.resolve({ ok: false as const, reason: 'no_access' }),
    });
    expect(await screen.findByText(text.noAccessTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.goToStore })).toHaveAttribute('href', '/cursos');
    expect(screen.queryByRole('button', { name: text.intro.start })).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it('en otro dispositivo manda a Dispositivos', async () => {
    renderQuiz(opened(), vi.fn(), {
      loadOverview: () => Promise.resolve({ ok: false as const, reason: 'device' }),
    });
    expect(await screen.findByText(text.deviceTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.devicesLink })).toBeVisible();
  });

  it('sin sesión manda a entrar', async () => {
    renderQuiz(opened(), vi.fn(), {
      loadOverview: () => Promise.resolve({ ok: false as const, reason: 'unauthorized' }),
    });
    expect(await screen.findByText(text.unauthorizedTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.signIn })).toBeVisible();
  });
});
