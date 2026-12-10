// @vitest-environment jsdom
// Reproductor de cuestionario. Cada tipo se contesta con teclado y etiquetas, el servidor califica, y el
// resultado trae la correcta y la explicación. Estados de carga, error, sin acceso y otro dispositivo
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OpenedQuiz, QuizResult } from '@/data/catalog/quizzes';
import { contentLaneText } from '@/i18n/lanes/content';
import type { OpenQuizFn, SubmitQuizFn } from './loaders';
import { QuizScreen } from './QuizScreen';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const text = contentLaneText.quiz;
const QUIZ = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const Q = {
  single: '10000000-0000-4000-8000-000000000001',
  multiple: '10000000-0000-4000-8000-000000000002',
  tf: '10000000-0000-4000-8000-000000000003',
  fill: '10000000-0000-4000-8000-000000000004',
  open: '10000000-0000-4000-8000-000000000005',
};
const ATTEMPT = '20000000-0000-4000-8000-000000000001';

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
    { id: Q.open, kind: 'fill_blank', prompt: 'Pregunta sin calificar', options: [], graded: false },
  ],
  ...extra,
});

const opened = (extra: Partial<OpenedQuiz> = {}): OpenQuizFn => () =>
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
    { questionId: Q.open, status: 'open', correct: null, explanation: '' },
  ],
};

const renderQuiz = (open: OpenQuizFn, submit: SubmitQuizFn) =>
  render(
    <MemoryRouter>
      <QuizScreen quizId={QUIZ} openQuiz={open} submitQuiz={submit} />
    </MemoryRouter>,
  );

describe('Cuestionario, contestar y enviar', () => {
  it('contesta los cuatro tipos con el teclado y manda solo lo contestado', async () => {
    const user = userEvent.setup();
    const submit = vi.fn<SubmitQuizFn>(() => Promise.resolve({ ok: true as const, result: RESULT }));
    renderQuiz(opened(), submit);
    expect(await screen.findByRole('heading', { level: 1, name: 'Repaso de prueba' })).toBeVisible();

    // Una correcta y verdadero o falso son radios. Varias correctas, casillas
    await user.click(screen.getByRole('radio', { name: /Opción dos/ }));
    await user.click(screen.getByRole('checkbox', { name: /Gamma/ }));
    await user.click(screen.getByRole('checkbox', { name: /Alfa/ }));
    await user.click(screen.getByRole('radio', { name: /Verdadero/ }));
    // La abierta avisa que no cuenta. Sin contestar la de completar
    expect(screen.getByText(text.openNotice)).toBeVisible();
    expect(screen.getByText(text.answered(3, 5))).toBeVisible();
    expect(screen.getByText(text.unansweredNote(2))).toBeVisible();

    await user.click(screen.getByRole('button', { name: text.submit }));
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
    const submit = vi.fn<SubmitQuizFn>(() => Promise.resolve({ ok: true as const, result: RESULT }));
    renderQuiz(opened(), submit);
    await screen.findByRole('heading', { level: 1, name: 'Repaso de prueba' });
    const boxes = screen.getAllByRole('textbox', { name: text.fillLabel });
    await user.type(boxes[0] as HTMLElement, 'Núcleo');
    await user.click(screen.getByRole('button', { name: text.submit }));
    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith(QUIZ, { [Q.fill]: 'Núcleo' }, null);
    });
  });

  it('muestra el resultado con la correcta y la explicación, y deja reintentar', async () => {
    const user = userEvent.setup();
    const open = vi.fn(opened());
    const submit: SubmitQuizFn = () => Promise.resolve({ ok: true as const, result: RESULT });
    renderQuiz(open, submit);
    await screen.findByRole('heading', { level: 1, name: 'Repaso de prueba' });
    await user.click(screen.getByRole('radio', { name: /Opción uno/ }));
    await user.click(screen.getByRole('button', { name: text.submit }));

    const title = await screen.findByRole('heading', { name: text.resultTitle });
    expect(title).toHaveFocus();
    expect(screen.getByText(text.score('50'))).toBeVisible();
    expect(screen.getByText(text.scoreSummary(2, 4))).toBeVisible();
    expect(screen.getByText(text.openCount(1))).toBeVisible();
    // La respuesta correcta de lo que falló y su explicación. Lo que salió bien no repite la correcta
    expect(screen.getByText('C. Gamma', { exact: false })).toBeVisible();
    expect(screen.getByText('Porque la dos')).toBeVisible();
    expect(screen.getByText('Es el núcleo')).toBeVisible();
    expect(screen.getByText('Núcleo')).toBeVisible();
    expect(screen.getAllByText(text.statusCorrect).length).toBe(2);
    expect(screen.getByText(text.statusOpen)).toBeVisible();

    await user.click(screen.getByRole('button', { name: text.retryQuiz }));
    expect(await screen.findByRole('button', { name: text.submit })).toBeVisible();
    expect(open).toHaveBeenCalledTimes(2);
    // Vuelve en blanco
    expect(screen.getByText(text.answered(0, 5))).toBeVisible();
  });

  it('un fallo al enviar avisa y conserva las respuestas', async () => {
    const user = userEvent.setup();
    const submit = vi
      .fn<SubmitQuizFn>()
      .mockResolvedValueOnce({ ok: false as const, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true as const, result: RESULT });
    renderQuiz(opened(), submit);
    await screen.findByRole('heading', { level: 1, name: 'Repaso de prueba' });
    await user.click(screen.getByRole('radio', { name: /Opción dos/ }));
    await user.click(screen.getByRole('button', { name: text.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.submitErrorFailed);
    expect(screen.getByRole('radio', { name: /Opción dos/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: text.submit }));
    expect(await screen.findByRole('heading', { name: text.resultTitle })).toBeVisible();
  });

  it('un cuestionario sin preguntas lo dice', async () => {
    renderQuiz(opened({ questions: [] }), vi.fn());
    expect(await screen.findByText(text.emptyTitle)).toBeVisible();
  });
});

describe('Cuestionario con tiempo', () => {
  it('cuenta el tiempo, manda el inicio y envía solo al llegar a cero', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const submit = vi.fn<SubmitQuizFn>(() => Promise.resolve({ ok: true as const, result: RESULT }));
    renderQuiz(opened({ timeLimitSeconds: 60, attemptId: ATTEMPT, secondsLeft: 3 }), submit);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole('button', { name: text.submit })).toBeVisible();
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

  it('si el inicio ya no sirve, ofrece empezar de nuevo', async () => {
    const user = userEvent.setup();
    const submit = vi.fn<SubmitQuizFn>(() => Promise.resolve({ ok: false as const, reason: 'no_start' }));
    const open = vi.fn(opened({ timeLimitSeconds: 600, attemptId: ATTEMPT, secondsLeft: 500 }));
    renderQuiz(open, submit);
    await screen.findByRole('heading', { level: 1, name: 'Repaso de prueba' });
    await user.click(screen.getByRole('button', { name: text.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.submitErrorStart);
    await user.click(screen.getByRole('button', { name: text.restart }));
    await waitFor(() => {
      expect(open).toHaveBeenCalledTimes(2);
    });
  });
});

describe('Cuestionario, envío repetido', () => {
  it('si el inicio ya se envió, lo dice y ofrece empezar de nuevo', async () => {
    const user = userEvent.setup();
    const submit = vi.fn<SubmitQuizFn>(() =>
      Promise.resolve({ ok: false as const, reason: 'already_submitted' }),
    );
    const open = vi.fn(opened({ timeLimitSeconds: 600, attemptId: ATTEMPT, secondsLeft: 500 }));
    renderQuiz(open, submit);
    await screen.findByRole('heading', { level: 1, name: 'Repaso de prueba' });
    await user.click(screen.getByRole('button', { name: text.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.submitErrorAlready);
    await user.click(screen.getByRole('button', { name: text.restart }));
    await waitFor(() => {
      expect(open).toHaveBeenCalledTimes(2);
    });
  });
});

describe('Cuestionario, estados', () => {
  it('muestra la carga y luego el cuestionario', async () => {
    renderQuiz(opened(), vi.fn());
    expect(screen.getByRole('status')).toHaveTextContent(text.loading);
    expect(await screen.findByRole('heading', { level: 1, name: 'Repaso de prueba' })).toBeVisible();
  });

  it('un fallo de carga deja reintentar', async () => {
    const user = userEvent.setup();
    const open = vi
      .fn<OpenQuizFn>()
      .mockResolvedValueOnce({ ok: false as const, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true as const, quiz: quiz() });
    renderQuiz(open, vi.fn());
    expect(await screen.findByText(text.errorTitle)).toBeVisible();
    await user.click(screen.getByRole('button'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Repaso de prueba' })).toBeVisible();
  });

  it('una carga que lanza se trata como fallo', async () => {
    renderQuiz(() => Promise.reject(new Error('red')), vi.fn());
    expect(await screen.findByText(text.errorTitle)).toBeVisible();
  });

  it('sin acceso manda a la tienda', async () => {
    renderQuiz(() => Promise.resolve({ ok: false as const, reason: 'no_access' }), vi.fn());
    expect(await screen.findByText(text.noAccessTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.goToStore })).toHaveAttribute('href', '/tienda');
    expect(screen.queryByRole('button', { name: text.submit })).toBeNull();
  });

  it('en otro dispositivo manda a Dispositivos', async () => {
    renderQuiz(() => Promise.resolve({ ok: false as const, reason: 'device' }), vi.fn());
    expect(await screen.findByText(text.deviceTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.devicesLink })).toBeVisible();
  });

  it('sin sesión manda a entrar', async () => {
    renderQuiz(() => Promise.resolve({ ok: false as const, reason: 'unauthorized' }), vi.fn());
    expect(await screen.findByText(text.unauthorizedTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.signIn })).toBeVisible();
  });
});
