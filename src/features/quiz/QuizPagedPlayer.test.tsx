// @vitest-environment jsdom
// El intento por páginas. Pasar de una pregunta a otra, marcar, volver a donde ibas, el resumen y la confirmación antes
// de enviar. El envío, el reloj y los fallos se prueban desde la pantalla, en QuizScreen.test.tsx
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenedQuiz } from '@/data/catalog/quizzes';
import { assessmentText } from '@/i18n/lanes/assessment';
import { contentLaneText } from '@/i18n/lanes/content';
import { stubViewport } from '@/ui/hooks/stubViewport';
import type { SubmitQuizFn } from './loaders';
import { QuizPagedPlayer } from './QuizPagedPlayer';
import { readQuizDraft } from './quizDraftStore';

beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const text = assessmentText;
const ACCOUNT = 'cuenta';
const quiz: OpenedQuiz = {
  id: 'cuestionario',
  title: 'Repaso de prueba',
  timeLimitSeconds: null,
  attemptId: null,
  secondsLeft: null,
  questions: [
    {
      id: 'q1',
      kind: 'single',
      prompt: 'Primera',
      options: [
        { id: 'a', text: 'Alfa' },
        { id: 'b', text: 'Beta' },
      ],
      graded: true,
    },
    { id: 'q2', kind: 'fill_blank', prompt: 'Segunda', options: [], graded: true },
    {
      id: 'q3',
      kind: 'true_false',
      prompt: 'Tercera',
      options: [
        { id: 'true', text: 'Verdadero' },
        { id: 'false', text: 'Falso' },
      ],
      graded: true,
    },
  ],
};

function mount(props: Partial<Parameters<typeof QuizPagedPlayer>[0]> = {}) {
  const submit = vi.fn<SubmitQuizFn>(() => new Promise(() => undefined));
  render(
    <MemoryRouter>
      <QuizPagedPlayer
        quiz={quiz}
        submit={submit}
        onRestart={() => undefined}
        onBack={() => undefined}
        accountId={ACCOUNT}
        {...props}
      />
    </MemoryRouter>,
  );
  return submit;
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const heading = (number: number) =>
  screen.getByRole('heading', { name: `Pregunta ${String(number)} de 3` });
const navigation = () => within(screen.getByRole('navigation', { name: text.navigation.title }));

describe('QuizPagedPlayer, páginas', () => {
  it('muestra una pregunta por página y lleva el foco a su título', async () => {
    const user = userEvent.setup();
    mount();
    expect(heading(1)).toHaveFocus();
    expect(screen.getByRole('group', { name: /Primera/ })).toBeVisible();
    expect(screen.queryByText('Segunda')).toBeNull();
    expect(screen.queryByRole('button', { name: text.navigation.previous })).toBeNull();
    await user.click(button(text.navigation.next));
    expect(heading(2)).toHaveFocus();
    expect(screen.queryByText('Primera')).toBeNull();
    await user.click(button(text.navigation.previous));
    expect(heading(1)).toHaveFocus();
    await user.click(navigation().getByRole('button', { name: /Pregunta 3/ }));
    expect(heading(3)).toHaveFocus();
    // En la última ya no hay siguiente, solo terminar
    expect(screen.queryByRole('button', { name: text.navigation.next })).toBeNull();
  });

  it('Intro en un texto pasa a la siguiente página y no envía', async () => {
    const user = userEvent.setup();
    const submit = mount({ initialPlace: { flags: [], page: 1 } });
    await user.type(screen.getByRole('textbox'), 'Núcleo{Enter}');
    expect(heading(3)).toHaveFocus();
    expect(submit).not.toHaveBeenCalled();
    expect(navigation().getByRole('button', { name: 'Pregunta 2, respondida' })).toBeVisible();
  });

  it('deja quitar lo elegido en una de una sola respuesta', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('radio', { name: /Beta/ }));
    expect(screen.getByText(text.question.answered)).toBeVisible();
    await user.click(button(text.question.clearChoice));
    expect(screen.getByRole('radio', { name: /Beta/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Alfa/ })).toHaveFocus();
    expect(screen.getByText(text.question.unanswered)).toBeVisible();
    expect(readQuizDraft(ACCOUNT, quiz.id)).toBeNull();
  });
});

describe('QuizPagedPlayer, marcas y lugar', () => {
  it('marca una pregunta, lo enseña en la navegación y guarda la marca y la página', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(button(text.question.flag));
    // Una marca sola no se guarda. Sin respuestas el inicio ofrece empezar y ese intento es nuevo
    expect(readQuizDraft(ACCOUNT, quiz.id)).toBeNull();
    expect(
      navigation().getByRole('button', { name: 'Pregunta 1, sin responder, marcada' }),
    ).toBeVisible();
    await user.click(screen.getByRole('radio', { name: /Alfa/ }));
    await user.click(button(text.navigation.next));
    expect(readQuizDraft(ACCOUNT, quiz.id)).toMatchObject({
      flags: ['q1'],
      page: 1,
      answers: { q1: 'a' },
    });
    await user.click(button(text.navigation.previous));
    await user.click(button(text.question.unflag));
    expect(readQuizDraft(ACCOUNT, quiz.id)?.flags).toBeUndefined();
  });

  it('retoma en la página y con las marcas de antes', () => {
    mount({ initialDraft: { q1: 'a' }, initialPlace: { flags: ['q3'], page: 2 } });
    expect(heading(3)).toHaveFocus();
    expect(button(text.question.unflag)).toBeVisible();
    expect(screen.getByText(contentLaneText.quiz.intro.restoredNotice(1))).toBeVisible();
  });
});

describe('QuizPagedPlayer, terminar', () => {
  it('pasa por el resumen y pide confirmar antes de enviar', async () => {
    const user = userEvent.setup();
    const submit = mount();
    await user.click(screen.getByRole('radio', { name: /Alfa/ }));
    await user.click(navigation().getByRole('button', { name: text.navigation.finish }));
    expect(screen.getByRole('heading', { name: text.summary.title })).toHaveFocus();
    expect(screen.getByText(text.summary.missing(2))).toBeVisible();
    expect(navigation().queryByRole('button', { current: 'page' })).toBeNull();
    // Volver al intento deja en la página donde iba
    await user.click(button(text.summary.back));
    expect(heading(1)).toHaveFocus();
    await user.click(navigation().getByRole('button', { name: text.navigation.finish }));

    await user.click(button(text.summary.submit));
    const dialog = within(screen.getByRole('alertdialog'));
    expect(dialog.getByText(text.confirm.body(2))).toBeVisible();
    await user.click(dialog.getByRole('button', { name: text.confirm.cancel }));
    expect(submit).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(button(text.summary.submit)).toHaveFocus();
    });
    await user.click(button(text.summary.submit));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: text.summary.submit }),
    );
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(quiz.id, { q1: 'a' }, null);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(button(text.summary.submitting)).toHaveAttribute('aria-disabled', 'true');
  });

  it('si el tiempo se acaba con la confirmación abierta, la cierra y envía una sola vez', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const submit = mount({
      quiz: { ...quiz, timeLimitSeconds: 60, attemptId: 'inicio', secondsLeft: 20 },
    });
    await user.click(navigation().getByRole('button', { name: text.navigation.finish }));
    await user.click(button(text.summary.submit));
    expect(screen.getByRole('alertdialog')).toBeVisible();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(21_000);
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('QuizPagedPlayer, con tiempo', () => {
  const timedQuiz = { ...quiz, timeLimitSeconds: 600, attemptId: 'inicio', secondsLeft: 500 };

  it('en computadora el reloj vive en el panel de la navegación, que se queda a la vista', () => {
    mount({ quiz: timedQuiz });
    const panel = screen.getByRole('complementary');
    expect(panel).toHaveClass('sticky');
    expect(within(panel).getByRole('timer', { name: text.timer.label })).toBeVisible();
    expect(screen.getAllByRole('timer')).toHaveLength(1);
  });

  it('en el teléfono el botón y el reloj usan su versión corta, con el nombre completo', () => {
    stubViewport('narrow');
    mount({ quiz: timedQuiz, initialDraft: { q1: 'a' } });
    const opener = button(`${text.navigation.openHint}. ${text.navigation.open(1, 3)}`);
    // jsdom no aplica los anchos, así que se fija qué texto se ve en cada uno
    expect(within(opener).getByText(text.navigation.openShort(1, 3))).toHaveClass(
      'min-[22.5rem]:hidden',
    );
    expect(within(opener).getByText(text.navigation.open(1, 3))).toHaveClass(
      'max-[22.5rem]:hidden',
    );
    expect(screen.getByRole('timer', { name: text.timer.label })).toBeVisible();
    expect(screen.getByText(text.timer.label)).toHaveClass('max-sm:hidden');
  });

  it('al acabarse el tiempo en una pregunta dice que está enviando y ya no cambia de página', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const submit = mount({
      quiz: { ...timedQuiz, secondsLeft: 5 },
      initialPlace: { flags: [], page: 1 },
    });
    expect(screen.queryByText(text.timer.sending)).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.getByText(text.timer.sending).closest('[role="status"]')).not.toBeNull();
    for (const name of [text.navigation.next, text.navigation.previous]) {
      expect(button(name)).toHaveAttribute('aria-disabled', 'true');
      await user.click(button(name));
      expect(heading(2)).toBeVisible();
    }
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('al enviar a mano no dice que se acabó el tiempo y no se puede volver a una pregunta', async () => {
    const user = userEvent.setup();
    const submit = mount({
      quiz: { ...timedQuiz, secondsLeft: 600 },
      initialPlace: { flags: [], page: 2 },
    });
    await user.click(screen.getAllByRole('button', { name: text.navigation.finish })[0] as Element);
    await user.click(button(text.summary.submit));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: text.summary.submit }),
    );
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(text.timer.sending)).toBeNull();
    await user.click(within(screen.getByRole('table')).getAllByRole('button')[0] as Element);
    expect(screen.getByRole('heading', { name: text.summary.title })).toBeVisible();
  });
});

describe('QuizPagedPlayer, en el teléfono', () => {
  it('la navegación vive en un cajón que lleva a la pregunta y se cierra', async () => {
    stubViewport('narrow');
    const user = userEvent.setup();
    mount();
    expect(screen.queryByRole('navigation')).toBeNull();
    const opener = new RegExp(text.navigation.openHint);
    await user.click(button(opener));
    await user.click(navigation().getByRole('button', { name: /Pregunta 2/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(heading(2)).toHaveFocus();
    });
    // Cerrar sin elegir regresa al botón que lo abrió
    await user.click(button(opener));
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(button(opener)).toHaveFocus();
    });
  });
});
