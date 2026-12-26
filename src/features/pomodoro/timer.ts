// Estado del Pomodoro (9.2). Cuenta con marcas de tiempo y no con intervalos, así no se desfasa en
// segundo plano. Vive en un almacén de módulo para seguir corriendo al cambiar de pantalla, y se
// guarda en localStorage para sobrevivir a una recarga. La lógica de fases es pura y tiene prueba.
//
// Varias pestañas abiertas comparten lo guardado en localStorage. Cada una sigue lo que escriben las demás con el
// evento storage (followOtherTabs), y antes de cerrar una fase se vuelve a leer lo guardado y se cierra dentro de un
// candado del navegador (withCloseLock). Así dos pestañas no cierran la misma fase ni anotan dos veces sus minutos.
// La que no cerró ve igual el aviso de que terminó, con lo que le avisa adopt (AdoptListener)
import { create } from 'zustand';

export type PomodoroPhase = 'focus' | 'short_break' | 'long_break';

export interface PomodoroConfig {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  cyclesBeforeLong: number;
}

export interface TimerState {
  userId: string | null;
  phase: PomodoroPhase;
  /** Ciclo de enfoque en curso, desde 1 */
  cycle: number;
  status: 'idle' | 'running' | 'paused';
  /** Momento en ms en que termina la fase, si corre */
  endsAt: number | null;
  /** Milisegundos que faltaban al pausar */
  remainingMs: number | null;
  /** Momento en que empezó la fase, para medir los minutos reales */
  startedAt: number | null;
  /** Minutos ya corridos antes de pausar */
  elapsedBeforePauseMs: number;
}

export const IDLE: TimerState = {
  userId: null,
  phase: 'focus',
  cycle: 1,
  status: 'idle',
  endsAt: null,
  remainingMs: null,
  startedAt: null,
  elapsedBeforePauseMs: 0,
};

export function phaseMinutes(phase: PomodoroPhase, config: PomodoroConfig): number {
  return phase === 'focus'
    ? config.focusMinutes
    : phase === 'short_break'
      ? config.shortBreakMinutes
      : config.longBreakMinutes;
}

/** Fase que sigue al terminar la actual. Descanso largo cada N ciclos de enfoque */
export function nextPhase(
  state: Pick<TimerState, 'phase' | 'cycle'>,
  config: PomodoroConfig,
): Pick<TimerState, 'phase' | 'cycle'> {
  if (state.phase === 'focus') {
    return {
      phase: state.cycle % config.cyclesBeforeLong === 0 ? 'long_break' : 'short_break',
      cycle: state.cycle,
    };
  }
  return { phase: 'focus', cycle: state.phase === 'long_break' ? 1 : state.cycle + 1 };
}

export function remainingMs(state: TimerState, now: number): number {
  if (state.status === 'running' && state.endsAt !== null) return Math.max(0, state.endsAt - now);
  if (state.status === 'paused' && state.remainingMs !== null) return state.remainingMs;
  return 0;
}

/** Minutos reales corridos en la fase, sin contar las pausas */
export function elapsedMinutes(state: TimerState, now: number): number {
  const running =
    state.status === 'running' && state.startedAt !== null ? now - state.startedAt : 0;
  return (state.elapsedBeforePauseMs + running) / 60000;
}

export const STORAGE_KEY = 'enarm.pomodoro.v1';

/** Lo guardado en texto, o null si no se puede leer */
function parseStored(raw: string): TimerState | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    return { ...IDLE, ...(value as Partial<TimerState>) };
  } catch {
    return null;
  }
}

/** Lo que tiene guardado este navegador, que es lo que comparten sus pestañas. null si no hay nada o no se lee */
export function readStoredTimer(): TimerState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? parseStored(raw) : null;
  } catch {
    return null;
  }
}

function load(): TimerState {
  return readStoredTimer() ?? IDLE;
}

function persist(state: TimerState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Sin almacenamiento el temporizador sigue en memoria
  }
}

export const usePomodoroTimer = create<
  TimerState & { set: (patch: Partial<TimerState>) => void }
>()((set, get) => ({
  ...(typeof localStorage === 'undefined' ? IDLE : load()),
  set: (patch) => {
    set(patch);
    const { set: _set, ...state } = get();
    persist(state);
  },
}));

const TIMER_KEYS = Object.keys(IDLE) as (keyof TimerState)[];

function sameTimer(a: TimerState, b: TimerState): boolean {
  return TIMER_KEYS.every((key) => a[key] === b[key]);
}

/** El reloj en memoria, sin la función set */
function memoryTimer(): TimerState {
  const { set: _set, ...state } = usePomodoroTimer.getState();
  return state;
}

/**
 * Lo que hace una pestaña al tomar lo que guardó otra. before es lo que tenía en memoria y after lo que tomó. Sirve
 * para mostrar aquí el aviso de una fase que cerró la otra pestaña
 */
export type AdoptListener = (before: TimerState, after: TimerState) => void;

/** Pone en memoria lo que guardó otra pestaña, sin volver a guardarlo. No avisa a nadie si ya era lo mismo */
function adopt(state: TimerState, onAdopt?: AdoptListener): void {
  const before = memoryTimer();
  if (sameTimer(before, state)) return;
  usePomodoroTimer.setState({ ...state });
  onAdopt?.(before, state);
}

/**
 * Lo guardado manda sobre lo que esta pestaña tiene en memoria, porque otra pestaña pudo cerrar la fase, pausarla o
 * arrancar otra. Si no se puede leer nada guardado se queda lo de memoria. Devuelve el reloj que quedó
 */
export function adoptStoredTimer(onAdopt?: AdoptListener): TimerState {
  const stored = readStoredTimer();
  if (stored !== null) adopt(stored, onAdopt);
  return memoryTimer();
}

/**
 * Sigue lo que las otras pestañas guardan. El evento storage solo llega a las demás pestañas, nunca a la que escribió.
 * onAdopt se llama cada vez que lo guardado cambia lo que esta pestaña tenía. Devuelve cómo dejar de seguirlas
 */
export function followOtherTabs(
  onAdopt?: AdoptListener,
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
): () => void {
  const onStorage = (event: StorageEvent) => {
    // key null es que otra pestaña vació todo el almacenamiento
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    if (event.newValue === null) {
      adopt(IDLE, onAdopt);
      return;
    }
    const next = parseStored(event.newValue);
    if (next !== null) adopt(next, onAdopt);
  };
  target.addEventListener('storage', onStorage);
  return () => {
    target.removeEventListener('storage', onStorage);
  };
}

/** Lo que se usa del candado del navegador (Web Locks), que comparten todas las pestañas del sitio */
export type PhaseLocks = Pick<LockManager, 'request'>;

/** El candado del navegador, o null si no lo tiene. Entonces se cierra sin candado, con la relectura de lo guardado */
export function browserLocks(): PhaseLocks | null {
  try {
    // Hay navegadores, y jsdom en las pruebas, que no lo traen
    return typeof navigator !== 'undefined' && 'locks' in navigator ? navigator.locks : null;
  } catch {
    return null;
  }
}

const CLOSE_LOCK = 'studiare.pomodoro.close';

/**
 * Cuánto se queda tomado el candado después de cerrar una fase. Lo que guarda una pestaña tarda unos milisegundos en
 * llegar a las demás, y mientras tanto ninguna otra entra a cerrar
 */
export const CLOSE_LOCK_HOLD_MS = 500;

/**
 * Corre el cierre de una fase con el candado de las pestañas tomado. Si otra pestaña lo tiene, esta no hace nada y
 * vuelve a revisar en su siguiente segundo. close dice si cerró la fase. Sin candado en el navegador corre directo
 */
export function withCloseLock(
  close: () => boolean,
  locks: PhaseLocks | null = browserLocks(),
): void {
  if (locks === null) {
    close();
    return;
  }
  let entered = false;
  locks
    .request(CLOSE_LOCK, { ifAvailable: true }, async (lock) => {
      entered = true;
      if (lock === null) return;
      if (close()) {
        await new Promise((resolve) => setTimeout(resolve, CLOSE_LOCK_HOLD_MS));
      }
    })
    .catch(() => {
      // El candado no se pudo pedir, por ejemplo en un marco sin permiso. Se cierra sin él, con la relectura
      if (!entered) close();
    });
}

export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
