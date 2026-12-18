// @vitest-environment jsdom
// El reloj del Pomodoro tiene un solo dueño (PomodoroClock, que monta el marco de la app). Cierra la fase que termina
// en cualquier pantalla y anota sus minutos una sola vez, aunque haya varios controles del Pomodoro a la vista.
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataContext, type DataApi } from '@/data/context';
import type { AppEvent } from '@/data/schemas/events';
import { makeUser } from '@/data/testing/fixtures';
import { t } from '@/i18n/es-MX';
import type { ReadySession } from '../shared/RequireSession';
import { PomodoroFocusCard, PomodoroNotice } from './Pomodoro';
import { PomodoroClock } from './PomodoroClock';
import { PomodoroPill } from './PomodoroPill';
import { IDLE, usePomodoroTimer } from './timer';
import { closeDuePhase, usePomodoroUi } from './usePomodoro';

vi.mock('@/ui/celebrate', () => ({ celebrate: vi.fn() }));

const START = new Date('2026-12-18T15:00:00.000Z').getTime();
const user = makeUser();
const session: ReadySession = { status: 'ready', user, settings: user.settings, isDemo: false };
const focusMs = user.settings.pomodoro.focusMinutes * 60_000;

let events: AppEvent[];
let api: DataApi;

/** Un enfoque que arrancó en START y corre */
function runFocus(userId: string = user.id) {
  usePomodoroTimer.getState().set({
    ...IDLE,
    userId,
    status: 'running',
    startedAt: START,
    endsAt: START + focusMs,
  });
}

function renderIn(children: React.ReactNode) {
  return render(
    <DataContext value={api}>
      <MemoryRouter>{children}</MemoryRouter>
    </DataContext>,
  );
}

const completed = () => events.filter((event) => event.type === 'pomodoro_completed');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  events = [];
  api = {
    recordEvent: (event: AppEvent) => {
      events.push(event);
      return Promise.resolve(event);
    },
  } as unknown as DataApi;
  usePomodoroTimer.getState().set({ ...IDLE });
  usePomodoroUi.getState().setMessage('');
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('el dueño del reloj del Pomodoro', () => {
  it('cierra la fase en una pantalla sin controles, anota sus minutos y deja lista la siguiente', () => {
    runFocus();
    // Como en el Calendario o en Mis cursos. Solo están el dueño del reloj y la pastilla de la barra
    renderIn(
      <>
        <PomodoroClock session={session} />
        <PomodoroPill userId={user.id} light />
      </>,
    );
    act(() => {
      vi.advanceTimersByTime(focusMs - 2000);
    });
    expect(completed()).toHaveLength(0);
    expect(usePomodoroTimer.getState().status).toBe('running');

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(completed()).toHaveLength(1);
    expect(completed()[0]?.payload).toMatchObject({
      phase: 'focus',
      actualMinutes: user.settings.pomodoro.focusMinutes,
    });
    expect(usePomodoroTimer.getState()).toMatchObject({ status: 'idle', phase: 'short_break' });
    // La barra dice que terminó y lleva al Inicio, donde está el botón de la fase que sigue
    const finished = t.pomodoro.finished(t.pomodoro.phases.focus);
    expect(screen.getByRole('link', { name: finished })).toBeVisible();
    expect(usePomodoroUi.getState().message).toContain(finished);

    // Los segundos siguen pasando y no se vuelve a anotar
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(completed()).toHaveLength(1);
  });

  it('con el Inicio también montado la fase se cierra y se anota una sola vez', () => {
    runFocus();
    renderIn(
      <>
        <PomodoroClock session={session} />
        <PomodoroNotice session={session} />
        <PomodoroFocusCard session={session} title="Pomodoro" lead="Enfoque" settingsHref="/x" />
      </>,
    );
    act(() => {
      vi.advanceTimersByTime(focusMs + 5000);
    });
    expect(completed()).toHaveLength(1);
    // El aviso del Inicio aparece con el botón de la fase que sigue
    expect(screen.getByRole('button', { name: t.pomodoro.startBreak })).toBeVisible();
  });

  it('sin el dueño montado, los controles solos ya no cierran la fase', () => {
    runFocus();
    renderIn(
      <PomodoroFocusCard session={session} title="Pomodoro" lead="Enfoque" settingsHref="/x" />,
    );
    act(() => {
      vi.advanceTimersByTime(focusMs + 5000);
    });
    expect(completed()).toHaveLength(0);
  });

  it('una fase que terminó con la app cerrada se cierra al abrirla, con los minutos de la fase y no los del reloj', () => {
    runFocus();
    vi.setSystemTime(START + focusMs + 3 * 60 * 60_000);
    renderIn(<PomodoroClock session={session} />);
    expect(completed()).toHaveLength(1);
    expect(completed()[0]?.payload).toMatchObject({
      actualMinutes: user.settings.pomodoro.focusMinutes,
    });
  });

  it('dos llamadas en el mismo instante cierran una sola vez, y el reloj de otro perfil no se toca', () => {
    runFocus();
    const owner = { api, user, config: user.settings.pomodoro };
    expect(closeDuePhase(owner, START + focusMs)).toBe(true);
    expect(closeDuePhase(owner, START + focusMs)).toBe(false);
    expect(completed()).toHaveLength(1);

    runFocus('otro-perfil');
    expect(closeDuePhase(owner, START + focusMs)).toBe(false);
    expect(usePomodoroTimer.getState().status).toBe('running');
    expect(completed()).toHaveLength(1);
  });

  it('en pausa no se cierra aunque pase el tiempo', () => {
    usePomodoroTimer.getState().set({
      ...IDLE,
      userId: user.id,
      status: 'paused',
      remainingMs: 60_000,
      elapsedBeforePauseMs: focusMs - 60_000,
    });
    renderIn(<PomodoroClock session={session} />);
    act(() => {
      vi.advanceTimersByTime(focusMs);
    });
    expect(completed()).toHaveLength(0);
    expect(usePomodoroTimer.getState().status).toBe('paused');
  });
});
