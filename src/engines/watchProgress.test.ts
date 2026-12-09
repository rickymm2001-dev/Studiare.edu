import { describe, expect, it } from 'vitest';
import {
  FLUSH_EVERY_SECONDS,
  breakContinuity,
  flush,
  initialWatchState,
  onTimeUpdate,
  type ProgressReport,
  type WatchState,
} from './watchProgress';

/** Reproduce de t0 a t1 con un aviso por segundo y junta lo que se manda */
function play(state: WatchState, from: number, to: number, duration: number | null = 600) {
  const reports: ProgressReport[] = [];
  let current = state;
  for (let second = from; second <= to; second += 1) {
    const result = onTimeUpdate(current, second, duration);
    current = result.state;
    if (result.report) reports.push(result.report);
  }
  return { state: current, reports };
}

describe('watchProgress', () => {
  it('suma la reproducción continua y manda cada 15 segundos', () => {
    const { reports } = play(initialWatchState(), 0, 31);
    expect(reports).toHaveLength(2);
    expect(reports[0]).toEqual({ delta: FLUSH_EVERY_SECONDS, position: 15 });
    expect(reports.reduce((sum, r) => sum + r.delta, 0)).toBe(30);
  });

  it('un salto en la barra no suma segundos pero sí mueve la posición máxima', () => {
    let { state } = play(initialWatchState(), 0, 5);
    state = onTimeUpdate(state, 300, 600).state;
    expect(state.pending).toBeCloseTo(5);
    expect(state.maxPosition).toBe(300);
    // Hacia atrás tampoco suma ni baja el máximo
    state = onTimeUpdate(state, 10, 600).state;
    expect(state.pending).toBeCloseTo(5);
    expect(state.maxPosition).toBe(300);
  });

  it('la posición no pasa de la duración', () => {
    const { state } = onTimeUpdate(initialWatchState(), 9999, 600);
    expect(state.maxPosition).toBe(600);
  });

  it('pausar manda lo pendiente y el siguiente salto después de pausar no suma', () => {
    let { state } = play(initialWatchState(), 0, 7);
    const flushed = flush(state);
    expect(flushed.report).toEqual({ delta: 7, position: 7 });
    state = breakContinuity(flushed.state);
    expect(onTimeUpdate(state, 200, 600).state.pending).toBeCloseTo(0);
  });

  it('sin nada nuevo no manda, y los valores raros se ignoran', () => {
    expect(flush(initialWatchState()).report).toBeNull();
    const state = initialWatchState();
    expect(onTimeUpdate(state, Number.NaN, 600).state).toBe(state);
    expect(onTimeUpdate(state, -3, 600).report).toBeNull();
  });

  it('retomar desde un punto guardado empieza con ese máximo', () => {
    expect(initialWatchState(120).maxPosition).toBe(120);
    expect(initialWatchState(-5).maxPosition).toBe(0);
  });
});
