// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POLL_FAST_ROUNDS, POLL_MAX_MS, pollDelay, schedulePoll } from './pollSchedule';

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => {
  setVisibility('visible');
  vi.useRealTimers();
});

describe('preguntar por un pago en camino', () => {
  it('va al ritmo normal al principio y después espera más, hasta un minuto', () => {
    expect(pollDelay(4000, 0)).toBe(4000);
    expect(pollDelay(4000, POLL_FAST_ROUNDS - 1)).toBe(4000);
    expect(pollDelay(4000, POLL_FAST_ROUNDS)).toBe(8000);
    expect(pollDelay(4000, POLL_FAST_ROUNDS + 1)).toBe(16_000);
    expect(pollDelay(4000, 100)).toBe(POLL_MAX_MS);
  });

  it('con la pestaña oculta espera a que vuelva a verse', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    setVisibility('hidden');
    schedulePoll(run, 1000);
    vi.advanceTimersByTime(5000);
    expect(run).not.toHaveBeenCalled();
    setVisibility('visible');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('cancelar evita la siguiente pregunta, también la que esperaba a la pestaña', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const cancel = schedulePoll(run, 1000);
    cancel();
    vi.advanceTimersByTime(2000);
    setVisibility('hidden');
    const cancelHidden = schedulePoll(run, 1000);
    vi.advanceTimersByTime(2000);
    cancelHidden();
    setVisibility('visible');
    expect(run).not.toHaveBeenCalled();
  });
});
