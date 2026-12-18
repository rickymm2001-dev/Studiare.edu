import { describe, expect, it, vi } from 'vitest';
import { studyWatchCounter } from './studyWatch';

const play = (counter: ReturnType<typeof studyWatchCounter>, from: number, to: number) => {
  for (let second = from; second <= to; second += 1) counter.time(second, 600);
};

describe('studyWatchCounter', () => {
  it('avisa una sola vez al juntar la reproducción continua que se pide', () => {
    const reached = vi.fn();
    const counter = studyWatchCounter(60, reached);
    play(counter, 0, 59);
    expect(reached).not.toHaveBeenCalled();
    play(counter, 60, 60);
    expect(reached).toHaveBeenCalledTimes(1);
    play(counter, 61, 300);
    expect(reached).toHaveBeenCalledTimes(1);
  });

  it('los saltos no suman, solo lo que se reproduce entre ellos', () => {
    const reached = vi.fn();
    const counter = studyWatchCounter(60, reached);
    // Diez segundos vistos, salto de 10, otros diez vistos, y así. Cada salto es de más de 3 segundos
    for (const start of [0, 20, 40, 60, 80]) play(counter, start, start + 10);
    expect(reached).not.toHaveBeenCalled();
    play(counter, 100, 110);
    expect(reached).toHaveBeenCalledTimes(1);
  });

  it('una pausa corta la continuidad, pero lo ya visto se conserva', () => {
    const reached = vi.fn();
    const counter = studyWatchCounter(30, reached);
    play(counter, 0, 20);
    counter.stop();
    // Vuelve en otro punto. El hueco no cuenta
    play(counter, 400, 409);
    expect(reached).not.toHaveBeenCalled();
    play(counter, 410, 411);
    expect(reached).toHaveBeenCalledTimes(1);
  });

  it('sin duración conocida también cuenta', () => {
    const reached = vi.fn();
    const counter = studyWatchCounter(15, reached);
    for (let second = 0; second <= 15; second += 1) counter.time(second, 0);
    expect(reached).toHaveBeenCalledTimes(1);
  });
});
