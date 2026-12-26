// Controles del Pomodoro (9.2). Registra cada fase como evento con los minutos reales, que usan la
// racha, el heatmap y la semana de Progreso. Al terminar una fase avisa con sonido, confeti pequeño,
// aviso en la página y, con permiso, notificación, y deja lista la fase siguiente sin arrancarla.
// Cerrar la fase tiene un solo dueño, usePomodoroClock, que el marco de la app monta una vez (PomodoroClock). Así la
// fase se cierra, suena y anota sus minutos en cualquier pantalla, y una sola vez aunque haya varios controles a la
// vista. usePomodoro solo pinta el tiempo y da los botones.
// Con varias pestañas abiertas cada una tiene su dueño del reloj. Siguen lo que guardan las otras (followOtherTabs) y el
// cierre de una fase pasa por el candado de las pestañas y por lo guardado, así solo una la cierra y anota sus minutos.
import { useEffect, useEffectEvent, useState } from 'react';
import { create } from 'zustand';
import { usePreferences } from '@/app/preferences';
import { useDataApi, type DataApi } from '@/data/context';
import { createEvent } from '@/data/events/createEvent';
import { t } from '@/i18n/es-MX';
import { celebrate } from '@/ui/celebrate';
import type { ReadySession } from '../shared/RequireSession';
import {
  adoptStoredTimer,
  elapsedMinutes,
  followOtherTabs,
  IDLE,
  nextPhase,
  phaseMinutes,
  remainingMs,
  usePomodoroTimer,
  withCloseLock,
  type PhaseLocks,
  type PomodoroConfig,
  type PomodoroPhase,
  type TimerState,
} from './timer';

const UI_KEY = 'enarm.pomodoro.ui.v1';

function loadMinimized(): boolean {
  try {
    // Opcional (D-063). Hasta que el alumno lo abra, se ve solo el ícono
    return localStorage.getItem(UI_KEY) !== 'max';
  } catch {
    return true;
  }
}

/** Estado de la vista del Pomodoro. Minimizado se recuerda en este dispositivo */
export const usePomodoroUi = create<{
  minimized: boolean;
  /** Aviso al terminar una fase. Vacío si no hay */
  message: string;
  /** La fase que acaba de terminar, mientras su aviso sigue sin atender. La barra de arriba la dice en cualquier pantalla */
  finished: PomodoroPhase | null;
  setMinimized: (value: boolean) => void;
  /** Pone el aviso, o lo quita con un texto vacío. finished es la fase que terminó */
  setMessage: (value: string, finished?: PomodoroPhase) => void;
}>()((set) => ({
  minimized: typeof localStorage === 'undefined' ? true : loadMinimized(),
  message: '',
  finished: null,
  setMinimized: (minimized) => {
    set({ minimized });
    try {
      localStorage.setItem(UI_KEY, minimized ? 'min' : 'max');
    } catch {
      // Sin almacenamiento se recuerda solo en esta sesión
    }
  },
  setMessage: (message, finished) => {
    set({ message, finished: message === '' ? null : (finished ?? null) });
  },
}));

function beep() {
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.8);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.8);
  } catch {
    // Sin audio disponible, queda el aviso visual
  }
}

function notify(text: string) {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(text);
    }
  } catch {
    // Algunos navegadores solo notifican desde el service worker
  }
}

type Recorder = Pick<DataApi, 'recordEvent'>;
type Owner = Pick<ReadySession['user'], 'id' | 'timeZone'>;
type ClockConfig = ReadySession['settings']['pomodoro'];

function record(
  api: Recorder,
  user: Owner,
  config: PomodoroConfig,
  type: 'pomodoro_started' | 'pomodoro_completed' | 'pomodoro_interrupted',
  at: { phase: PomodoroPhase; cycle: number },
  minutes: number,
) {
  const plannedMinutes = phaseMinutes(at.phase, config);
  const ctx = { userId: user.id, tz: user.timeZone };
  const event =
    type === 'pomodoro_started'
      ? createEvent(type, { phase: at.phase, plannedMinutes, cycle: at.cycle }, ctx)
      : createEvent(
          type,
          {
            phase: at.phase,
            plannedMinutes,
            actualMinutes: Math.min(600, Math.round(minutes * 10) / 10),
          },
          ctx,
        );
  void api.recordEvent(event);
}

/** Si la fase de ese alumno corre y ya llegó su marca de tiempo */
function isDue(timer: TimerState, userId: string, at: number): boolean {
  return (
    timer.userId === userId &&
    timer.status === 'running' &&
    timer.endsAt !== null &&
    at >= timer.endsAt
  );
}

/**
 * Cierra la fase si ya llegó su marca de tiempo, y dice si la cerró. Antes vuelve a leer lo guardado en el navegador,
 * porque otra pestaña pudo cerrarla, pausarla o arrancar otra. Deja el reloj quieto antes de anotar nada, así que una
 * segunda llamada, de otra pestaña o de esta, ya no encuentra fase que cerrar y los minutos se anotan una sola vez
 */
export function closeDuePhase(
  owner: { api: Recorder; user: Owner; config: ClockConfig },
  at: number,
): boolean {
  const { api, user, config } = owner;
  // Primero lo de memoria, que es lo que casi siempre dice que no. Lo guardado se lee solo cuando toca cerrar
  if (!isDue(usePomodoroTimer.getState(), user.id, at)) return false;
  adoptStoredTimer();
  const timer = usePomodoroTimer.getState();
  if (!isDue(timer, user.id, at) || timer.endsAt === null) return false;
  const finished = { phase: timer.phase, cycle: timer.cycle };
  const minutes = elapsedMinutes(timer, timer.endsAt);
  const next = nextPhase(timer, config);
  timer.set({ ...IDLE, userId: user.id, ...next });
  record(api, user, config, 'pomodoro_completed', finished, minutes);
  const text = `${t.pomodoro.finished(t.pomodoro.phases[finished.phase])}. ${t.pomodoro.next(t.pomodoro.phases[next.phase])}`;
  usePomodoroUi.getState().setMessage(text, finished.phase);
  // También respeta el ajuste general de sonidos (D-061)
  if (config.sound && usePreferences.getState().appearance.sounds) beep();
  if (finished.phase === 'focus') celebrate('small');
  if (config.notifications) notify(text);
  return true;
}

/**
 * El dueño del reloj. Revisa cada segundo si la fase ya terminó y la cierra. Se monta una sola vez, en el marco de la
 * app, para que cierre la fase en cualquier pantalla y no solo donde hay controles del Pomodoro a la vista
 */
export function usePomodoroClock(
  session: ReadySession,
  /** El candado de las pestañas. Cambia solo en pruebas. Sin él toma el del navegador, si lo tiene */
  locks?: PhaseLocks | null,
): void {
  const api = useDataApi();
  const { user, settings } = session;
  const close = useEffectEvent((at: number) =>
    closeDuePhase({ api, user, config: settings.pomodoro }, at),
  );
  const tryClose = useEffectEvent(() => {
    // Sin fase por cerrar no se pide el candado
    if (!isDue(usePomodoroTimer.getState(), user.id, Date.now())) return;
    const run = () => close(Date.now());
    if (locks === undefined) withCloseLock(run);
    else withCloseLock(run, locks);
  });
  useEffect(() => {
    // Lo que arranca, pausa o cierra otra pestaña se ve también aquí
    const stop = followOtherTabs();
    // Al abrir la app con una fase que terminó mientras estaba cerrada, se cierra de una vez
    tryClose();
    const tick = window.setInterval(() => {
      tryClose();
    }, 1000);
    return () => {
      window.clearInterval(tick);
      stop();
    };
  }, []);
}

export function usePomodoro(session: ReadySession) {
  const api = useDataApi();
  const { user, settings } = session;
  const config = settings.pomodoro;
  const timer = usePomodoroTimer();
  const setMessage = usePomodoroUi((ui) => ui.setMessage);
  const [now, setNow] = useState(() => Date.now());
  const own = timer.userId === null || timer.userId === user.id;
  const state = own ? timer : { ...IDLE, set: timer.set };

  // Solo vuelve a pintar el tiempo que queda. Cerrar la fase es de usePomodoroClock
  useEffect(() => {
    const tick = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(tick);
    };
  }, []);

  const start = () => {
    const minutes = phaseMinutes(state.phase, config);
    const at = Date.now();
    state.set({
      userId: user.id,
      status: 'running',
      startedAt: at,
      endsAt: at + minutes * 60000,
      remainingMs: null,
      elapsedBeforePauseMs: 0,
    });
    record(api, user, config, 'pomodoro_started', state, 0);
    setMessage('');
  };
  const pause = () => {
    const at = Date.now();
    state.set({
      status: 'paused',
      remainingMs: remainingMs(state, at),
      elapsedBeforePauseMs:
        state.elapsedBeforePauseMs + (state.startedAt ? at - state.startedAt : 0),
      endsAt: null,
      startedAt: null,
    });
  };
  const resume = () => {
    const at = Date.now();
    state.set({
      status: 'running',
      startedAt: at,
      endsAt: at + (state.remainingMs ?? 0),
      remainingMs: null,
    });
  };
  const stop = (skip: boolean) => {
    if (state.status !== 'idle')
      record(api, user, config, 'pomodoro_interrupted', state, elapsedMinutes(state, Date.now()));
    const next = skip ? nextPhase(state, config) : { phase: state.phase, cycle: state.cycle };
    state.set({ ...IDLE, userId: user.id, ...next });
  };

  const total = phaseMinutes(state.phase, config) * 60000;
  const left = state.status === 'idle' ? total : remainingMs(state, now);
  return { state, config, left, total, start, pause, resume, stop };
}
