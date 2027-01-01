// @vitest-environment jsdom
// Simulador de parcial. Con la bandera apagada lleva a Estudio. Armar, contestar sin ver si va bien, navegar, marcar,
// entregar con confirmación, entrega sola al acabarse el tiempo, resultado del intento con desglose por clase y
// revisión, y fallos claros cuando la base no tiene las funciones
import 'fake-indexeddb/auto';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExamOverview, ExamResult, StartedExam } from '@/data/catalog/partialExam';
import { DataProvider } from '@/data/DataProvider';
import { assessmentText as flow } from '@/i18n/lanes/assessment';
import { examLaneText } from '@/i18n/lanes/exam';
import { ExamIndexScreen } from './ExamIndexScreen';
import { ExamScreen, type ExamScreenProps } from './ExamScreen';
import { ExamBlockLink } from './ExamBlockLink';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.useRealTimers();
});

const text = examLaneText;

/** El botón de enviar del diálogo, que se llama igual que el del resumen */
const confirmSubmit = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: flow.summary.submit }),
  );
const BLOCK = '30000000-0000-4000-8000-000000000001';
const L1 = '40000000-0000-4000-8000-000000000001';
const L2 = '40000000-0000-4000-8000-000000000002';
const Q1 = '50000000-0000-4000-8000-000000000001';
const Q2 = '50000000-0000-4000-8000-000000000002';
const ATTEMPT = '60000000-0000-4000-8000-000000000001';
const block = { id: BLOCK, title: 'Bloque renal', subjectTitle: 'Fisiología' };

const overview = (extra: Partial<ExamOverview> = {}): ExamOverview => ({
  block,
  secondsPerQuestion: 75,
  maxQuestions: 60,
  available: 25,
  open: null,
  history: [],
  ...extra,
});

const started = (extra: Partial<StartedExam> = {}): StartedExam => ({
  attemptId: ATTEMPT,
  resumed: false,
  questionCount: 2,
  secondsPerQuestion: 75,
  timeLimitSeconds: 150,
  secondsLeft: 150,
  block,
  lessons: [
    { id: L1, title: 'Glomérulo', position: 1 },
    { id: L2, title: 'Túbulo', position: 2 },
  ],
  questions: [
    {
      id: Q1,
      lessonId: L1,
      kind: 'single',
      prompt: '¿Qué filtra la sangre?',
      options: [
        { id: 'a', text: 'Glomérulo' },
        { id: 'b', text: 'Asa de Henle' },
      ],
    },
    { id: Q2, lessonId: L2, kind: 'fill_blank', prompt: 'Completa el túbulo', options: [] },
  ],
  ...extra,
});

const RESULT: ExamResult = {
  attemptId: ATTEMPT,
  status: 'submitted',
  submittedAt: '2027-01-05T10:00:00Z',
  questionCount: 2,
  correctCount: 1,
  gradedCount: 2,
  openCount: 0,
  repeated: false,
  byLesson: [
    { lessonId: L1, title: 'Glomérulo', position: 1, correct: 1, graded: 1 },
    { lessonId: L2, title: 'Túbulo', position: 2, correct: 0, graded: 1 },
  ],
  review: [
    {
      questionId: Q1,
      lessonId: L1,
      kind: 'single',
      prompt: '¿Qué filtra la sangre?',
      options: [
        { id: 'a', text: 'Glomérulo' },
        { id: 'b', text: 'Asa de Henle' },
      ],
      status: 'correct',
      answer: 'a',
      correct: ['a'],
      explanation: 'El glomérulo filtra.',
    },
    {
      questionId: Q2,
      lessonId: L2,
      kind: 'fill_blank',
      prompt: 'Completa el túbulo',
      options: [],
      status: 'unanswered',
      answer: null,
      correct: ['proximal'],
      explanation: 'Es el proximal.',
    },
  ],
};

function renderExam(props: Partial<ExamScreenProps> = {}) {
  const startExam = vi.fn(() => Promise.resolve({ ok: true as const, exam: started() }));
  const submitExam = vi.fn(() => Promise.resolve({ ok: true as const, result: RESULT }));
  const loadOverview = vi.fn(() => Promise.resolve({ ok: true as const, overview: overview() }));
  render(
    <DataProvider kind="real">
      <MemoryRouter initialEntries={[`/simulador/${BLOCK}`]}>
        <Routes>
          <Route
            path="/simulador/:blockId"
            element={
              <ExamScreen
                enabled={() => true}
                loadOverview={loadOverview}
                startExam={startExam}
                submitExam={submitExam}
                storage={window.localStorage}
                {...props}
              />
            }
          />
          <Route path="/repasar" element={<p>Pantalla de Estudio</p>} />
        </Routes>
      </MemoryRouter>
    </DataProvider>,
  );
  return { startExam, submitExam, loadOverview };
}

describe('ExamScreen', () => {
  it('con la bandera apagada lleva a Estudio sin pedir nada', async () => {
    const { loadOverview } = renderExam({ enabled: () => false });
    expect(await screen.findByText('Pantalla de Estudio')).toBeInTheDocument();
    expect(loadOverview).not.toHaveBeenCalled();
  });

  it('ofrece cuántas preguntas, el tiempo por pregunta y arma el simulador', async () => {
    const user = userEvent.setup();
    const { startExam, loadOverview } = renderExam();
    expect(await screen.findByRole('radio', { name: /10 preguntas/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /20 preguntas/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Todas \(25\)/ })).toBeInTheDocument();
    expect(screen.getByText(text.setup.timeRule(75))).toBeInTheDocument();
    expect(loadOverview).toHaveBeenCalledWith(BLOCK);
    await user.click(screen.getByRole('radio', { name: /Todas/ }));
    await user.click(screen.getByRole('button', { name: text.setup.start }));
    expect(startExam).toHaveBeenCalledWith(BLOCK, null);
    expect(await screen.findByText('¿Qué filtra la sangre?')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('2:30');
  });

  it('contesta sin ver si va bien, navega, marca y envía desde el resumen con confirmación', async () => {
    const user = userEvent.setup();
    const { submitExam } = renderExam();
    await user.click(await screen.findByRole('button', { name: text.setup.start }));
    await user.click(await screen.findByRole('radio', { name: /Glomérulo/ }));
    expect(screen.queryByText(/Correcta/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: flow.question.flag }));
    // Una de dos contestada y la marca puesta
    expect(
      screen.getByRole('button', {
        name: `${flow.navigation.openHint}. ${flow.navigation.open(1, 2)}`,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: flow.question.unflag })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: flow.navigation.next }));
    expect(screen.getByText('Completa el túbulo')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: flow.navigation.finish }));
    expect(screen.getByRole('heading', { name: flow.summary.title })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: flow.summary.submit }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent(flow.confirm.body(1));
    expect(submitExam).not.toHaveBeenCalled();
    await confirmSubmit(user);
    expect(submitExam).toHaveBeenCalledWith(ATTEMPT, { [Q1]: 'a' });
    expect(await screen.findByRole('heading', { name: text.result.title })).toBeInTheDocument();
    expect(document.body).toHaveTextContent(text.result.score(1, 2));
    expect(screen.getByText(text.result.percent(50))).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: text.result.byLessonTitle })).toBeInTheDocument();
    expect(screen.getByText('Es el proximal.')).toBeInTheDocument();
    expect(screen.getByText('proximal')).toBeInTheDocument();
    // La tira lleva a la pregunta y la abre
    await user.click(
      screen.getByRole('button', { name: text.result.stripItem(1, text.result.statusCorrect) }),
    );
    expect(screen.getByText('El glomérulo filtra.').closest('details')).toHaveAttribute('open');
    // Nada de pronósticos
    expect(document.body.textContent).not.toMatch(/estimad|probabilidad|aprobar/i);
  });

  it('recuerda la página y la marca al volver a abrir el mismo intento', async () => {
    const user = userEvent.setup();
    renderExam();
    await user.click(await screen.findByRole('button', { name: text.setup.start }));
    await user.click(await screen.findByRole('button', { name: flow.navigation.next }));
    await user.click(screen.getByRole('button', { name: flow.question.flag }));
    cleanup();
    renderExam();
    await user.click(await screen.findByRole('button', { name: text.setup.start }));
    expect(await screen.findByText('Completa el túbulo')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: flow.question.unflag })).toBeInTheDocument();
  });

  it('lo contestado sobrevive a volver a abrir el mismo intento', async () => {
    const user = userEvent.setup();
    renderExam();
    await user.click(await screen.findByRole('button', { name: text.setup.start }));
    await user.click(await screen.findByRole('radio', { name: /Asa de Henle/ }));
    cleanup();
    renderExam({
      loadOverview: () =>
        Promise.resolve({
          ok: true,
          overview: overview({ open: { attemptId: ATTEMPT, questionCount: 2, secondsLeft: 100 } }),
        }),
    });
    await user.click(await screen.findByRole('button', { name: text.setup.resume }));
    expect(await screen.findByRole('radio', { name: /Asa de Henle/ })).toBeChecked();
  });

  it('al acabarse el tiempo entrega solo', async () => {
    let clock = 1_000_000;
    const now = () => clock;
    const { submitExam } = renderExam({
      now,
      startExam: () => Promise.resolve({ ok: true, exam: started({ secondsLeft: 2 }) }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: text.setup.start }));
    expect(await screen.findByRole('timer')).toHaveTextContent('0:02');
    vi.useFakeTimers();
    clock += 3_000;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_100);
    });
    vi.useRealTimers();
    await waitFor(() => {
      expect(submitExam).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByRole('heading', { name: text.result.title })).toBeInTheDocument();
  });

  it('si la entrega falla, conserva lo contestado y deja reintentar', async () => {
    const user = userEvent.setup();
    const submitExam = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true, result: RESULT });
    renderExam({ submitExam });
    await user.click(await screen.findByRole('button', { name: text.setup.start }));
    await user.click(await screen.findByRole('radio', { name: /Glomérulo/ }));
    await user.click(screen.getByRole('button', { name: flow.navigation.next }));
    await user.click(screen.getByRole('button', { name: flow.navigation.finish }));
    await user.click(screen.getByRole('button', { name: flow.summary.submit }));
    await confirmSubmit(user);
    expect(await screen.findByText(text.player.submitFailed)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: flow.summary.back }));
    await user.click(screen.getByRole('button', { name: flow.navigation.previous }));
    expect(screen.getByRole('radio', { name: /Glomérulo/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: flow.navigation.next }));
    await user.click(screen.getByRole('button', { name: flow.navigation.finish }));
    await user.click(screen.getByRole('button', { name: text.player.retrySubmit }));
    expect(await screen.findByRole('heading', { name: text.result.title })).toBeInTheDocument();
  });

  it('al reintentar desde una pregunta dice que está enviando', async () => {
    const user = userEvent.setup();
    const submitExam = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockReturnValueOnce(new Promise(() => undefined));
    renderExam({ submitExam });
    await user.click(await screen.findByRole('button', { name: text.setup.start }));
    await user.click(await screen.findByRole('button', { name: flow.navigation.next }));
    await user.click(screen.getByRole('button', { name: flow.navigation.finish }));
    await user.click(screen.getByRole('button', { name: flow.summary.submit }));
    await confirmSubmit(user);
    await screen.findByText(text.player.submitFailed);
    await user.click(screen.getByRole('button', { name: flow.summary.back }));
    await user.click(screen.getByRole('button', { name: text.player.retrySubmit }));
    expect(screen.getByText(flow.summary.submitting)).toBeInTheDocument();
  });

  it('si el envío por tiempo falla, ya no dice que está enviando y deja reintentar', async () => {
    let clock = 1_000_000;
    const submitExam = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockReturnValueOnce(new Promise(() => undefined));
    renderExam({
      now: () => clock,
      submitExam,
      startExam: () => Promise.resolve({ ok: true, exam: started({ secondsLeft: 2 }) }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: text.setup.start }));
    await screen.findByRole('timer');
    vi.useFakeTimers();
    clock += 3_000;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_100);
    });
    vi.useRealTimers();
    expect(await screen.findByRole('alert')).toHaveTextContent(text.player.submitFailed);
    expect(screen.queryByText(text.player.timeUp)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: text.player.retrySubmit }));
    expect(screen.getByText(text.player.timeUp)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('muestra el historial y el intento vencido sin pronósticos', async () => {
    renderExam({
      loadOverview: () =>
        Promise.resolve({
          ok: true,
          overview: overview({
            history: [
              {
                attemptId: ATTEMPT,
                status: 'expired',
                startedAt: '2027-01-05T09:00:00Z',
                submittedAt: '2027-01-05T09:20:00Z',
                questionCount: 10,
                correctCount: 0,
                gradedCount: 10,
              },
            ],
          }),
        }),
    });
    expect(await screen.findByText(text.history.row(0, 10))).toBeInTheDocument();
    expect(screen.getByText(text.history.expired)).toBeInTheDocument();
  });

  it('sin preguntas o con el tope del día lo dice claro', async () => {
    const user = userEvent.setup();
    renderExam({ startExam: () => Promise.resolve({ ok: false, reason: 'rate_limited' }) });
    await user.click(await screen.findByRole('button', { name: text.setup.start }));
    expect(await screen.findByText(text.setup.rateLimitedTitle)).toBeInTheDocument();
    cleanup();
    renderExam({
      loadOverview: () => Promise.resolve({ ok: true, overview: overview({ available: 0 }) }),
    });
    expect(await screen.findByText(text.setup.noQuestionsTitle)).toBeInTheDocument();
  });

  it('si la base todavía no tiene las funciones, lo explica sin romperse', async () => {
    renderExam({ loadOverview: () => Promise.resolve({ ok: false, reason: 'missing' }) });
    expect(await screen.findByText(text.errors.missingTitle)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: text.errors.backToStudy })).toHaveAttribute(
      'href',
      '/repasar',
    );
  });

  it('sin acceso o desde otro dispositivo lo dice', async () => {
    renderExam({ loadOverview: () => Promise.resolve({ ok: false, reason: 'no_access' }) });
    expect(await screen.findByText(text.errors.noAccessTitle)).toBeInTheDocument();
    cleanup();
    renderExam({ loadOverview: () => Promise.resolve({ ok: false, reason: 'device' }) });
    expect(await screen.findByText(text.errors.deviceTitle)).toBeInTheDocument();
  });
});

describe('ExamIndexScreen', () => {
  const renderIndex = (enabled: boolean, loadBlocks = vi.fn()) => {
    render(
      <MemoryRouter initialEntries={['/simulador']}>
        <Routes>
          <Route
            path="/simulador"
            element={<ExamIndexScreen enabled={() => enabled} loadBlocks={loadBlocks} />}
          />
          <Route path="/repasar" element={<p>Pantalla de Estudio</p>} />
        </Routes>
      </MemoryRouter>,
    );
    return loadBlocks;
  };

  it('con la bandera apagada lleva a Estudio', async () => {
    const load = renderIndex(false);
    expect(await screen.findByText('Pantalla de Estudio')).toBeInTheDocument();
    expect(load).not.toHaveBeenCalled();
  });

  it('lista los cursos con sus preguntas y enlaza al simulador', async () => {
    renderIndex(
      true,
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          items: [
            { blockId: BLOCK, title: 'Bloque renal', subjectTitle: 'Fisiología', available: 12 },
            { blockId: 'otro', title: 'Bloque vacío', subjectTitle: 'Fisiología', available: 0 },
          ],
        }),
      ),
    );
    expect(await screen.findByText(text.index.available(12))).toBeInTheDocument();
    expect(screen.getByText(text.index.noQuestions)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: text.index.open })).toHaveAttribute(
      'href',
      `/simulador/${BLOCK}`,
    );
  });

  it('sin la función en la base lo explica', async () => {
    renderIndex(
      true,
      vi.fn(() => Promise.resolve({ ok: false, reason: 'missing' })),
    );
    expect(await screen.findByText(text.errors.missingTitle)).toBeInTheDocument();
  });
});

describe('ExamBlockLink', () => {
  it('solo aparece con la bandera', () => {
    const { rerender } = render(
      <MemoryRouter>
        <ExamBlockLink blockId={BLOCK} enabled={() => false} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <ExamBlockLink blockId={BLOCK} enabled={() => true} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: text.blockLink })).toHaveAttribute(
      'href',
      `/simulador/${BLOCK}`,
    );
  });
});
