// @vitest-environment jsdom
// El reloj de la pantalla de inicio baja en vivo. Si el intento con tiempo se vence con la pantalla abierta, ya no se
// ofrece continuar. Se dice qué pasó y solo queda empezar uno nuevo, limpio
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuizOverview } from '@/data/catalog/quizzes';
import { contentLaneText } from '@/i18n/lanes/content';
import { QuizIntro } from './QuizIntro';
import type { QuizResume } from './quizHistory';

const text = contentLaneText.quiz;

const overview: QuizOverview = {
  quiz: { id: 'q1', title: 'Glucólisis', timeLimitSeconds: 600, questionCount: 10 },
  course: null,
  open: { attemptId: 'a1', secondsLeft: 3 },
  attemptCount: 0,
  bestScore: null,
  attempts: [],
  historyLoaded: true,
  accountId: 'u1',
  source: 'server',
};

function renderIntro(resume: QuizResume, onBegin = vi.fn()) {
  render(
    <MemoryRouter>
      <QuizIntro
        overview={overview}
        resume={resume}
        localScore={null}
        opening={false}
        openFailed={false}
        onBegin={onBegin}
        onBack={vi.fn()}
        backLabel="Volver"
        gradesHref={null}
      />
    </MemoryRouter>,
  );
  return onBegin;
}

describe('QuizIntro con un intento con tiempo corriendo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('baja el reloj mientras la pantalla está abierta', () => {
    renderIntro({ kind: 'running', secondsLeft: 80, savedCount: 1, estimated: false });
    expect(screen.getByRole('status')).toHaveTextContent(text.intro.running('1:20'));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole('status')).toHaveTextContent(text.intro.running('1:15'));
    expect(screen.getByRole('button', { name: text.intro.resume })).toBeVisible();
  });

  it('al vencerse deja de ofrecer continuar y empieza uno nuevo sin lo guardado', () => {
    const onBegin = renderIntro({
      kind: 'running',
      secondsLeft: 3,
      savedCount: 2,
      estimated: false,
    });
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByRole('status')).toHaveTextContent(text.intro.runningExpired);
    expect(screen.queryByRole('button', { name: text.intro.resume })).toBeNull();
    expect(screen.queryByRole('button', { name: text.intro.restart })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: text.intro.start }));
    expect(onBegin).toHaveBeenCalledWith(true);
  });

  it('no descuenta dos veces cuando el estimado del dispositivo llega ya descontado', () => {
    const props = (secondsLeft: number) => ({
      overview,
      resume: { kind: 'running', secondsLeft, savedCount: 2, estimated: true } as QuizResume,
      localScore: null,
      opening: false,
      openFailed: false,
      onBegin: vi.fn(),
      onBack: vi.fn(),
      backLabel: 'Volver',
      gradesHref: null,
    });
    const view = render(
      <MemoryRouter>
        <QuizIntro {...props(600)} />
      </MemoryRouter>,
    );
    act(() => {
      vi.advanceTimersByTime(360_000);
    });
    // El padre vuelve a pintar con lo que queda según el dispositivo, que ya trae restados los seis minutos
    view.rerender(
      <MemoryRouter>
        <QuizIntro {...props(240)} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('status')).toHaveTextContent(text.intro.runningEstimated('4:00'));
    expect(screen.getByRole('button', { name: text.intro.resume })).toBeVisible();
  });

  it('con un intento a medias no dice que no lo has contestado, y sin ninguno sí', () => {
    renderIntro({ kind: 'none' });
    expect(screen.getByText(text.intro.neverTaken)).toBeVisible();
    cleanup();
    renderIntro({ kind: 'answers', count: 2, savedAt: 0 });
    expect(screen.queryByText(text.intro.neverTaken)).toBeNull();
    cleanup();
    renderIntro({ kind: 'running', secondsLeft: 600, savedCount: 2, estimated: false });
    expect(screen.queryByText(text.intro.neverTaken)).toBeNull();
  });

  it('sin intento corriendo no arranca ningún reloj', () => {
    const onBegin = renderIntro({ kind: 'none' });
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: text.intro.start }));
    expect(onBegin).toHaveBeenCalledWith(false);
  });
});
