// @vitest-environment jsdom
// El reloj del Pomodoro tiene un solo dueño (PomodoroClock, que monta el marco de la app). Cierra la fase que termina
// en cualquier pantalla y anota sus minutos una sola vez, aunque haya varios controles del Pomodoro a la vista.
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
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
import {
  CLOSE_LOCK_HOLD_MS,
  IDLE,
  STORAGE_KEY,
  usePomodoroTimer,
  withCloseLock,
  type PhaseLocks,
  type PomodoroPhase,
  type TimerState,
} from './timer';
import { closeDuePhase, usePomodoroClock, usePomodoroUi } from './usePomodoro';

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
        <PomodoroFocusCard
          session={session}
          title="Pomodoro"
          startLabel="Activar"
          idleLine={() => 'Enfoque'}
          settingsHref="/x"
        />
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
      <PomodoroFocusCard
        session={session}
        title="Pomodoro"
        startLabel="Activar"
        idleLine={() => 'Enfoque'}
        settingsHref="/x"
      />,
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

/** El aviso de una fase que terminó, con la que sigue, como lo muestra el Pomodoro */
const finishedNotice = (finished: PomodoroPhase, next: PomodoroPhase) =>
  `${t.pomodoro.finished(t.pomodoro.phases[finished])}. ${t.pomodoro.next(t.pomodoro.phases[next])}`;

/** Lo que otra pestaña deja guardado. Esta pestaña no se entera en memoria hasta leerlo o hasta el evento storage */
function writtenByOtherTab(state: TimerState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

/** El evento que el navegador manda a esta pestaña cuando otra guarda algo */
function storageEvent(key: string | null, newValue: string | null) {
  window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
}

/** Un candado de pestañas falso. held es que otra pestaña lo tiene tomado */
function fakeLocks(held: boolean) {
  const request = vi.fn(
    (_name: string, _options: LockOptions, callback: (lock: Lock | null) => unknown) =>
      Promise.resolve(callback(held ? null : { name: 'pomodoro', mode: 'exclusive' })),
  );
  return { request } as unknown as PhaseLocks & { request: typeof request };
}

function clockWith(locks: PhaseLocks | null) {
  return renderHook(
    () => {
      usePomodoroClock(session, locks);
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <DataContext value={api}>{children}</DataContext>
      ),
    },
  );
}

describe('el Pomodoro con dos pestañas abiertas', () => {
  it('una fase que ya cerró la otra pestaña no se vuelve a cerrar ni se anota dos veces', () => {
    runFocus();
    const owner = { api, user, config: user.settings.pomodoro };
    // La otra pestaña cerró el enfoque y dejó listo el descanso. Esta todavía lo tiene corriendo en memoria
    writtenByOtherTab({ ...IDLE, userId: user.id, phase: 'short_break', cycle: 1 });
    expect(usePomodoroTimer.getState().status).toBe('running');
    expect(closeDuePhase(owner, START + focusMs)).toBe(false);
    expect(completed()).toHaveLength(0);
    // Y se queda con lo que guardó la otra, con el aviso de que terminó, aunque no la cerró aquí
    expect(usePomodoroTimer.getState()).toMatchObject({ status: 'idle', phase: 'short_break' });
    expect(usePomodoroUi.getState()).toMatchObject({
      message: finishedNotice('focus', 'short_break'),
      finished: 'focus',
    });
  });

  it('si la otra pestaña arrancó otra fase, esta no cierra la de antes', () => {
    runFocus();
    const owner = { api, user, config: user.settings.pomodoro };
    // La otra pestaña la detuvo y arrancó un enfoque nuevo que todavía no termina
    writtenByOtherTab({
      ...IDLE,
      userId: user.id,
      status: 'running',
      startedAt: START + focusMs - 1000,
      endsAt: START + 2 * focusMs,
    });
    expect(closeDuePhase(owner, START + focusMs)).toBe(false);
    expect(completed()).toHaveLength(0);
    expect(usePomodoroTimer.getState().endsAt).toBe(START + 2 * focusMs);
  });

  it('lo que guarda la otra pestaña llega por el evento storage, y ya no hay fase que cerrar aquí', () => {
    runFocus();
    renderIn(<PomodoroClock session={session} />);
    act(() => {
      storageEvent(STORAGE_KEY, JSON.stringify({ ...IDLE, userId: user.id, phase: 'short_break' }));
    });
    expect(usePomodoroTimer.getState()).toMatchObject({ status: 'idle', phase: 'short_break' });
    // El enfoque no había terminado, así que la otra pestaña lo saltó o lo detuvo. No hay aviso de que terminó
    expect(usePomodoroUi.getState().message).toBe('');
    act(() => {
      vi.advanceTimersByTime(focusMs + 5000);
    });
    expect(completed()).toHaveLength(0);
    expect(usePomodoroUi.getState().message).toBe('');

    // Si la fase ya había terminado y la otra pestaña la cerró, esta muestra el mismo aviso, sin anotar ni sonar
    const beeps = vi.fn();
    vi.stubGlobal('AudioContext', beeps);
    usePomodoroTimer.setState({
      ...IDLE,
      userId: user.id,
      phase: 'short_break',
      status: 'running',
      startedAt: Date.now() - 1000,
      endsAt: Date.now() - 10,
    });
    act(() => {
      storageEvent(
        STORAGE_KEY,
        JSON.stringify({ ...IDLE, userId: user.id, phase: 'focus', cycle: 2 }),
      );
    });
    expect(usePomodoroTimer.getState()).toMatchObject({ status: 'idle', phase: 'focus', cycle: 2 });
    expect(usePomodoroUi.getState()).toMatchObject({
      message: finishedNotice('short_break', 'focus'),
      finished: 'short_break',
    });
    expect(completed()).toHaveLength(0);
    expect(beeps).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    // Lo que guarda otro perfil no es de este alumno, y tampoco avisa
    usePomodoroUi.getState().setMessage('');
    usePomodoroTimer.setState({
      ...IDLE,
      userId: user.id,
      status: 'running',
      startedAt: Date.now() - 1000,
      endsAt: Date.now() - 10,
    });
    act(() => {
      storageEvent(
        STORAGE_KEY,
        JSON.stringify({ ...IDLE, userId: 'otro-perfil', phase: 'short_break' }),
      );
    });
    expect(usePomodoroUi.getState().message).toBe('');

    // Otra clave no le importa, y si la otra pestaña borró el reloj aquí también queda en cero
    usePomodoroTimer.setState({ ...IDLE, userId: user.id, status: 'paused', remainingMs: 1000 });
    act(() => {
      storageEvent('otra.clave', '{}');
    });
    expect(usePomodoroTimer.getState().status).toBe('paused');
    act(() => {
      storageEvent(null, null);
    });
    expect(usePomodoroTimer.getState()).toMatchObject({ ...IDLE });
  });

  it('al desmontarse deja de seguir a las otras pestañas', () => {
    const { unmount } = renderIn(<PomodoroClock session={session} />);
    unmount();
    storageEvent(STORAGE_KEY, JSON.stringify({ ...IDLE, userId: user.id, phase: 'long_break' }));
    expect(usePomodoroTimer.getState().phase).toBe('focus');
  });

  it('si otra pestaña tiene el candado esta no cierra la fase, y con el candado libre la cierra una vez', () => {
    runFocus();
    vi.setSystemTime(START + focusMs + 1000);
    const held = fakeLocks(true);
    const busy = clockWith(held);
    expect(held.request).toHaveBeenCalledWith(
      expect.any(String),
      { ifAvailable: true },
      expect.any(Function),
    );
    expect(completed()).toHaveLength(0);
    expect(usePomodoroTimer.getState().status).toBe('running');
    busy.unmount();

    const free = fakeLocks(false);
    clockWith(free);
    expect(completed()).toHaveLength(1);
    // Sin fase por cerrar ya no pide el candado
    const calls = free.request.mock.calls.length;
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(free.request).toHaveBeenCalledTimes(calls);
    expect(completed()).toHaveLength(1);
  });
});

describe('withCloseLock', () => {
  it('sin candado en el navegador cierra de una vez', () => {
    const close = vi.fn(() => true);
    withCloseLock(close, null);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('tras cerrar se queda el candado un momento, para que lo guardado llegue a las otras pestañas', async () => {
    let released = false;
    const locks = {
      request: (_name: string, _options: LockOptions, callback: (lock: Lock | null) => unknown) =>
        Promise.resolve(callback({ name: 'pomodoro', mode: 'exclusive' })).then(() => {
          released = true;
        }),
    } as unknown as PhaseLocks;
    withCloseLock(() => true, locks);
    await vi.advanceTimersByTimeAsync(CLOSE_LOCK_HOLD_MS - 50);
    expect(released).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(released).toBe(true);
  });

  it('si el candado no se pudo pedir cierra sin él, y si ya había entrado no repite', async () => {
    const close = vi.fn(() => true);
    const failing = {
      request: () => Promise.reject(new Error('sin permiso')),
    } as unknown as PhaseLocks;
    withCloseLock(close, failing);
    await vi.advanceTimersByTimeAsync(0);
    expect(close).toHaveBeenCalledTimes(1);

    const throwing = vi.fn(() => {
      throw new Error('falla al anotar');
    });
    const entering = {
      request: (_name: string, _options: LockOptions, callback: (lock: Lock | null) => unknown) =>
        Promise.resolve().then(() => callback({ name: 'pomodoro', mode: 'exclusive' })),
    } as unknown as PhaseLocks;
    withCloseLock(throwing, entering);
    await vi.advanceTimersByTimeAsync(0);
    expect(throwing).toHaveBeenCalledTimes(1);
  });
});
