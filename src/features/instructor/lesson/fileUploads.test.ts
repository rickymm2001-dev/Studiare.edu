// @vitest-environment jsdom
// Las subidas de archivos viven fuera de las pantallas, igual que las de video. Aquí se prueban solas
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fakeApi } from '@/data/instructor/fakeApi';
import {
  dismissFileUpload,
  onFileUploadEnded,
  resetFileUploads,
  startFileUpload,
  useFileUpload,
  watchFileUpload,
} from './fileUploads';

const file = new File(['x'], 'guia.pdf', { type: 'application/pdf' });

/** Una subida que termina cuando la prueba lo dice */
function held() {
  const finish: ((value: unknown) => void)[] = [];
  const api = fakeApi({
    uploadLessonFile: () =>
      new Promise((resolve) => {
        finish.push(resolve);
      }),
  });
  const start = (lessonId = 'uno') => startFileUpload({ api, lessonId, file, name: 'Guía' });
  return {
    api,
    start,
    finish: (at: number, value: unknown) =>
      act(async () => {
        finish[at]?.(value);
        await Promise.resolve();
      }),
  };
}

/** Cerrar o recargar la página. true es que el navegador pregunta antes */
const asksBeforeClosing = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
const later = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

afterEach(() => {
  act(resetFileUploads);
  usePreferences.setState(DEFAULT_PREFERENCES);
});

describe('las subidas de archivos', () => {
  it('siguen aunque nadie las mire, y quien vuelve sabe en qué quedaron', async () => {
    const { start, finish } = held();
    const ended = vi.fn();
    const stop = onFileUploadEnded(ended);
    const first = renderHook(() => useFileUpload('uno'));
    act(() => void start());
    expect(first.result.current).toMatchObject({ file, name: 'Guía', result: null });
    first.unmount();
    await finish(0, { ok: true });
    expect(ended).toHaveBeenCalledWith('uno');
    stop();
    const back = renderHook(() => useFileUpload('uno'));
    expect(back.result.current).toMatchObject({ file, result: { ok: true } });
    expect(renderHook(() => useFileUpload('dos')).result.current).toBeNull();
  });

  it('una que falla sin nadie en la clase guarda por qué y no avisa que algo cambió', async () => {
    const { start, finish } = held();
    const ended = vi.fn();
    const stop = onFileUploadEnded(ended);
    act(() => void start());
    await finish(0, { ok: false, reason: 'rejected' });
    stop();
    expect(ended).not.toHaveBeenCalled();
    const back = renderHook(() => useFileUpload('uno'));
    expect(back.result.current?.result).toEqual({ ok: false, reason: 'rejected' });
  });

  it('una que truena por dentro cuenta como falla', async () => {
    const api = fakeApi({ uploadLessonFile: () => Promise.reject(new Error('sin red')) });
    await act(() => startFileUpload({ api, lessonId: 'uno', file, name: 'Guía' }));
    const { result } = renderHook(() => useFileUpload('uno'));
    expect(result.current?.result).toEqual({ ok: false, reason: 'failed' });
  });

  it('el navegador pregunta antes de cerrar solo mientras algo sube', async () => {
    const { start, finish } = held();
    expect(asksBeforeClosing()).toBe(false);
    act(() => void start('uno'));
    act(() => void start('dos'));
    expect(asksBeforeClosing()).toBe(true);
    await finish(0, { ok: true });
    expect(asksBeforeClosing()).toBe(true);
    await finish(1, { ok: false, reason: 'failed' });
    expect(asksBeforeClosing()).toBe(false);
  });

  it('va una a la vez por clase', () => {
    const { api, start } = held();
    act(() => void start());
    act(() => void start());
    expect(api.uploadLessonFile).toHaveBeenCalledTimes(1);
  });

  it('lo que ya se dijo en la clase no se repite al volver, y lo que sigue subiendo no se quita', async () => {
    const { start, finish } = held();
    const watcher = vi.fn();
    act(() => void start());
    watchFileUpload('uno', watcher)();
    await later();
    const { result } = renderHook(() => useFileUpload('uno'));
    expect(result.current?.result).toBeNull();
    act(() => {
      dismissFileUpload('uno');
    });
    expect(result.current?.result).toBeNull();
    const leave = watchFileUpload('uno', watcher);
    await finish(0, { ok: true });
    expect(watcher).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ lessonId: 'uno', result: { ok: true } }),
    );
    leave();
    await later();
    expect(result.current).toBeNull();
  });

  it('si entra otra persona en este navegador, no se le cuenta a ella', async () => {
    usePreferences.setState({ sessionUserId: 'ana' });
    const { start, finish } = held();
    const ended = vi.fn();
    const stop = onFileUploadEnded(ended);
    act(() => void start());
    act(() => {
      usePreferences.setState({ sessionUserId: 'beto' });
    });
    const { result } = renderHook(() => useFileUpload('uno'));
    expect(result.current).toBeNull();
    await finish(0, { ok: true });
    stop();
    expect(result.current).toBeNull();
    expect(ended).not.toHaveBeenCalled();
  });
});
