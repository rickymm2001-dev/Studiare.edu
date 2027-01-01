// @vitest-environment jsdom
// Las subidas de video viven fuera de las pantallas. Aquí se prueban solas, sin ninguna clase a la vista
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fakeApi } from '@/data/instructor/fakeApi';
import { KEEP_UPLOAD } from '@/data/video/uploadMemory';
import type { VideoStatusResult } from '@/data/video/videoStatus';
import {
  cancelVideoUpload,
  onVideoUploadEnded,
  resetVideoUploads,
  startVideoUpload,
  useArrivedParts,
  useUploadingVideos,
  useVideoUpload,
  watchVideoUpload,
} from './videoUploads';

interface Sending {
  lessonId: string;
  signal: AbortSignal;
  onProgress: (sent: number, total: number) => void;
  onRetry: (waitMs: number) => void;
}

/** Una subida que avanza y termina cuando la prueba lo dice */
function held() {
  const sent: { input: Sending; finish: (value: unknown) => void }[] = [];
  const api = fakeApi({
    uploadLessonVideo: (input: Sending) =>
      new Promise((resolve) => {
        sent.push({ input, finish: resolve });
        input.signal.addEventListener('abort', () => {
          resolve({ ok: false, reason: 'aborted', incomplete: true, videoId: 'V1' });
        });
      }),
  });
  const at = (index: number) => {
    const one = sent[index];
    if (!one) throw new Error('esa subida no ha empezado');
    return one;
  };
  return { api, sent, at };
}

const file = new File(['0123456789'], 'clase.mp4', { type: 'video/mp4' });
const start = (api: ReturnType<typeof held>['api'], lessonId: string, part = 1) =>
  startVideoUpload({ api, lessonId, part, file, durationNote: null });
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

/** Cerrar o recargar la página. true es que el navegador pregunta antes */
const asksBeforeClosing = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

afterEach(() => {
  act(resetVideoUploads);
  usePreferences.setState(DEFAULT_PREFERENCES);
});

describe('las subidas de video', () => {
  it('siguen aunque nadie las mire, y quien vuelve las encuentra donde van', async () => {
    const { api, at } = held();
    const first = renderHook(() => useVideoUpload('uno'));
    void start(api, 'uno');
    act(() => {
      at(0).input.onProgress(3, 10);
    });
    expect(first.result.current).toMatchObject({ phase: 'sending', sent: 3, total: 10 });
    first.unmount();
    act(() => {
      at(0).input.onProgress(7, 10);
    });
    expect(at(0).input.signal.aborted).toBe(false);
    const back = renderHook(() => useVideoUpload('uno'));
    expect(back.result.current).toMatchObject({ phase: 'sending', sent: 7, file });
    act(() => {
      at(0).finish({ ok: true });
    });
    await settle();
    // Terminó sin la clase a la vista, así que se dice al volver
    expect(back.result.current).toMatchObject({
      phase: 'ended',
      outcome: { kind: 'done' },
      unattended: true,
    });
    expect(renderHook(() => useArrivedParts('uno')).result.current).toEqual([1]);
  });

  it('dos clases suben a la vez y cada una termina por su lado. Una misma clase no empieza dos', async () => {
    const { api, sent, at } = held();
    const running = renderHook(() => useUploadingVideos());
    void start(api, 'uno');
    void start(api, 'dos');
    void start(api, 'uno', 2);
    await settle();
    expect(sent).toHaveLength(2);
    expect([...running.result.current]).toEqual(['uno', 'dos']);
    // Avanzar no cambia el conjunto, para no volver a pintar el índice con cada pedazo
    const before = running.result.current;
    act(() => {
      at(0).input.onProgress(5, 10);
    });
    expect(running.result.current).toBe(before);
    act(() => {
      at(0).finish({ ok: true });
    });
    await settle();
    expect([...running.result.current]).toEqual(['dos']);
    expect(at(1).input.signal.aborted).toBe(false);
  });

  it('si se corta guarda en cuánto se vuelve a intentar, y al avanzar se olvida', async () => {
    const { api, at } = held();
    const { result } = renderHook(() => useVideoUpload('uno'));
    void start(api, 'uno');
    act(() => {
      at(0).input.onProgress(3, 10);
    });
    expect(result.current).toMatchObject({ retryIn: null });
    act(() => {
      at(0).input.onRetry(20_000);
    });
    expect(result.current).toMatchObject({ phase: 'sending', sent: 3, retryIn: 20 });
    act(() => {
      at(0).input.onProgress(5, 10);
    });
    expect(result.current).toMatchObject({ sent: 5, retryIn: null });
    act(() => {
      at(0).input.onRetry(0);
      at(0).finish({ ok: true });
    });
    await settle();
    expect(result.current).toMatchObject({ phase: 'ended', retryIn: null });
  });

  it('mientras hay una, cerrar la página pregunta antes. Después ya no', async () => {
    const { api, at } = held();
    expect(asksBeforeClosing()).toBe(false);
    void start(api, 'uno');
    await settle();
    expect(asksBeforeClosing()).toBe(true);
    act(() => {
      at(0).finish({ ok: true });
    });
    await settle();
    expect(asksBeforeClosing()).toBe(false);
  });

  it('al terminar avisa a quien pinta el índice, y una que no dejó nada no avisa', async () => {
    const { api, at } = held();
    const heard = vi.fn();
    const stop = onVideoUploadEnded(heard);
    void start(api, 'uno');
    void start(api, 'dos');
    void start(api, 'tres');
    await settle();
    act(() => {
      at(0).finish({ ok: true });
      at(1).finish({ ok: false, reason: 'too_large', incomplete: false });
      at(2).finish({ ok: false, reason: 'failed', incomplete: true, videoId: 'V3' });
    });
    await settle();
    // La que se cortó quedó anotada para seguirla, así que también hay algo que volver a leer
    expect(heard.mock.calls).toEqual([
      ['uno', true],
      ['tres', false],
    ]);
    stop();
  });

  it('cancelar la suelta en el servidor, también sin la clase a la vista', async () => {
    const { api } = held();
    void start(api, 'uno', 2);
    await settle();
    act(() => {
      cancelVideoUpload('uno');
    });
    await settle();
    expect(api.lessonVideoStatus).toHaveBeenCalledExactlyOnceWith({
      lessonId: 'uno',
      action: 'cancel',
      part: 2,
      videoId: 'V1',
    });
    expect(renderHook(() => useVideoUpload('uno')).result.current?.outcome).toMatchObject({
      kind: 'failed',
      reason: 'aborted',
      cancelled: true,
    });
  });

  it('con la clase a la vista, su panel es quien pregunta en qué va', async () => {
    const { api, at } = held();
    const ask = vi.fn(() =>
      Promise.resolve<VideoStatusResult>({ ok: true, parts: [], checked: true }),
    );
    const changed = vi.fn();
    const ended = vi.fn();
    const stop = watchVideoUpload('uno', { ask, changed, ended });
    void start(api, 'uno');
    act(() => {
      at(0).input.onProgress(1, 10);
      at(0).input.onProgress(2, 10);
    });
    // Desde el primer pedazo el servidor ya la anotó. Solo se vuelve a leer una vez
    expect(changed).toHaveBeenCalledTimes(1);
    act(() => {
      at(0).finish({ ok: true });
    });
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(api.lessonVideoStatus).not.toHaveBeenCalled();
    expect(ended).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
  });

  it('si entra otra persona en este navegador se corta, y queda guardada para seguirla', async () => {
    usePreferences.setState({ sessionUserId: 'ana' });
    const { api, at } = held();
    void start(api, 'uno');
    await settle();
    // Algo más que cambia en las preferencias no la toca
    act(() => {
      usePreferences.setState({ role: 'instructor' });
    });
    expect(at(0).input.signal.aborted).toBe(false);
    act(() => {
      usePreferences.setState({ sessionUserId: 'beto' });
    });
    await settle();
    // Con este motivo el que sube no borra lo que ya se mandó
    expect(at(0).input.signal.reason).toBe(KEEP_UPLOAD);
    expect(api.lessonVideoStatus).not.toHaveBeenCalled();
    expect(renderHook(() => useVideoUpload('uno')).result.current).toBeNull();
  });
});
