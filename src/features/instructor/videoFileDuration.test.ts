// @vitest-environment jsdom
// La duración de un archivo de video leída en el navegador. jsdom no reproduce video, así que el elemento es falso
// y la prueba dispara lo que dispararía el navegador
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readVideoDuration } from './videoFileDuration';

interface FakeVideo {
  preload: string;
  muted: boolean;
  src: string;
  duration: number;
  onloadedmetadata: (() => void) | null;
  onerror: (() => void) | null;
  removeAttribute: ReturnType<typeof vi.fn>;
  load: ReturnType<typeof vi.fn>;
}

const fakeVideo = (duration: number): FakeVideo => ({
  preload: '',
  muted: false,
  src: '',
  duration,
  onloadedmetadata: null,
  onerror: null,
  removeAttribute: vi.fn(),
  load: vi.fn(),
});

const asElement = (video: FakeVideo) => () => video as unknown as HTMLVideoElement;
const file = new Blob(['x'], { type: 'video/mp4' });

const createObjectURL = vi.fn(() => 'blob:prueba');
const revokeObjectURL = vi.fn();
// jsdom no trae estas dos. Se ponen para cada prueba y se regresa lo que había
const urls = URL as unknown as Record<'createObjectURL' | 'revokeObjectURL', unknown>;
const original = { create: urls.createObjectURL, revoke: urls.revokeObjectURL };

beforeEach(() => {
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  urls.createObjectURL = createObjectURL;
  urls.revokeObjectURL = revokeObjectURL;
});
afterEach(() => {
  vi.useRealTimers();
  urls.createObjectURL = original.create;
  urls.revokeObjectURL = original.revoke;
});

describe('readVideoDuration', () => {
  it('da los segundos enteros del video y suelta el archivo', async () => {
    const video = fakeVideo(754.4);
    const reading = readVideoDuration(file, { createVideo: asElement(video) });
    expect(video.preload).toBe('metadata');
    expect(video.src).toBe('blob:prueba');
    expect(createObjectURL).toHaveBeenCalledWith(file);
    video.onloadedmetadata?.();
    expect(await reading).toBe(754);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:prueba');
    expect(video.removeAttribute).toHaveBeenCalledWith('src');
  });

  it('una duración que no es un número útil no cuenta', async () => {
    for (const duration of [Number.POSITIVE_INFINITY, Number.NaN, 0]) {
      const video = fakeVideo(duration);
      const reading = readVideoDuration(file, { createVideo: asElement(video) });
      video.onloadedmetadata?.();
      expect(await reading).toBeNull();
    }
    expect(revokeObjectURL).toHaveBeenCalledTimes(3);
  });

  it('un archivo que el navegador no sabe leer contesta null, sin lanzar', async () => {
    const video = fakeVideo(10);
    const reading = readVideoDuration(file, { createVideo: asElement(video) });
    video.onerror?.();
    expect(await reading).toBeNull();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:prueba');
    // Lo que llegue después ya no cambia la respuesta
    expect(video.onloadedmetadata).toBeNull();
  });

  it('si el navegador nunca contesta, deja de esperar', async () => {
    vi.useFakeTimers();
    const video = fakeVideo(10);
    const reading = readVideoDuration(file, { createVideo: asElement(video), timeoutMs: 1000 });
    await vi.advanceTimersByTimeAsync(1001);
    expect(await reading).toBeNull();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:prueba');
  });

  it('si no se puede abrir el archivo contesta null', async () => {
    createObjectURL.mockImplementationOnce(() => {
      throw new Error('sin memoria');
    });
    expect(await readVideoDuration(file, { createVideo: asElement(fakeVideo(10)) })).toBeNull();
    expect(revokeObjectURL).not.toHaveBeenCalled();
  });
});
