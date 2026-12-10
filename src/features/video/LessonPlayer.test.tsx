// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Playback, PlaybackResult } from '@/data/video/lessonVideo';
import { WATERMARK_INTERVAL_MS } from './WatermarkOverlay';
import { LessonPlayer } from './LessonPlayer';
import { parseBridgeMessage } from './playerBridge';
import { watermarkIntact } from './watermarkGuard';

const PLAYBACK: Playback = {
  mode: 'bunny',
  embedUrl:
    'https://player.mediadelivery.net/embed/123/0b8f6a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b?token=abc&expires=1',
  expiresAt: '2026-12-20T16:05:00.000Z',
  part: 1,
  parts: [{ part: 1, title: '', durationSeconds: 600 }],
  durationSeconds: 600,
  watermark: { email: 'alumno@ejemplo.mx', code: 'A1B2C3D4' },
  resumeSeconds: 0,
  progressTracking: true,
  fallback: false,
  staff: false,
};

const ok = (extra: Partial<Playback> = {}): Promise<PlaybackResult> =>
  Promise.resolve({ ok: true, playback: { ...PLAYBACK, ...extra } });

const points = () => [...document.querySelectorAll<HTMLElement>('[data-watermark-point]')];
const positions = () => points().map((p) => `${p.style.left},${p.style.top}`);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('LessonPlayer', () => {
  it('muestra cargando y luego el marco de Bunny sin permiso de pantalla completa, con la marca encima', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    const frame = await screen.findByTitle('Video de la clase');
    expect(frame).toHaveAttribute('src', PLAYBACK.embedUrl);
    // El marco no recibe permiso de pantalla completa. La pantalla completa es del contenedor
    expect(frame.getAttribute('allow')).not.toMatch(/fullscreen/);
    expect(frame).not.toHaveAttribute('allowfullscreen');
    expect(points()).toHaveLength(4);
    expect(points()[0]).toHaveTextContent('alumno@ejemplo.mx');
    expect(points()[0]).toHaveTextContent('A1B2C3D4');
    // La marca y el marco comparten contenedor, el mismo que se agranda
    const container = frame.parentElement;
    expect(container?.querySelector('[data-watermark]')).not.toBeNull();
  });

  it('los puntos de la marca cambian de lugar cada pocos segundos', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    await screen.findByTitle('Video de la clase');
    const before = positions();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(WATERMARK_INTERVAL_MS + 100);
    });
    const after = positions();
    expect(after).toHaveLength(4);
    after.forEach((place, index) => {
      expect(place).not.toBe(before[index]);
    });
  });

  it('la pantalla completa agranda el contenedor con la marca adentro y la marca sigue visible', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle('Video de la clase');
    const container = frame.parentElement as HTMLElement;
    // jsdom no trae requestFullscreen. Se usa el plan simulado, que pone el contenedor fijo sobre la ventana
    const button = screen.getByRole('button', { name: 'Pantalla completa' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button);
    const exit = screen.getByRole('button', { name: 'Salir de pantalla completa' });
    expect(exit).toHaveAttribute('aria-pressed', 'true');
    expect(container.className).toMatch(/fixed/);
    expect(container.querySelector('[data-watermark]')).not.toBeNull();
    expect(watermarkIntact(container)).toBe(true);
    expect(points()).toHaveLength(4);
    // La marca sigue moviéndose en pantalla completa
    const before = positions();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(WATERMARK_INTERVAL_MS + 100);
    });
    expect(positions()).not.toEqual(before);
    // Esc sale
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Pantalla completa' })).toBeInTheDocument();
    expect(container.className).not.toMatch(/fixed/);
  });

  it('con la API del navegador agranda el contenedor y no el marco', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle('Video de la clase');
    const container = frame.parentElement as HTMLElement;
    const request = vi.fn(() => Promise.resolve());
    container.requestFullscreen = request;
    const frameRequest = vi.fn(() => Promise.resolve());
    frame.requestFullscreen = frameRequest;
    fireEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    expect(request).toHaveBeenCalledTimes(1);
    expect(frameRequest).not.toHaveBeenCalled();
  });

  it('se puede usar con el teclado y su botón tiene nombre', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    await screen.findByTitle('Video de la clase');
    const button = screen.getByRole('button', { name: 'Pantalla completa' });
    button.focus();
    expect(button).toHaveFocus();
    expect(screen.getByRole('region', { name: 'Reproductor de la clase' })).toBeInTheDocument();
  });

  it('si alguien quita la capa de la marca, el video se detiene y queda el aviso', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle('Video de la clase');
    const container = frame.parentElement as HTMLElement;
    container.querySelector('[data-watermark]')?.remove();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(await screen.findByText('La clase se detuvo')).toBeInTheDocument();
    expect(screen.queryByTitle('Video de la clase')).toBeNull();
    expect(screen.getByRole('button', { name: 'Volver a cargar' })).toBeInTheDocument();
  });

  it('si alguien esconde la capa con estilos, también se detiene', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    await screen.findByTitle('Video de la clase');
    const overlay = document.querySelector<HTMLElement>('[data-watermark]');
    overlay?.style.setProperty('display', 'none');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    expect(await screen.findByText('La clase se detuvo')).toBeInTheDocument();
  });

  it.each([
    ['color transparente', 'color', 'rgba(255, 255, 255, 0)'],
    ['achicado a cero', 'transform', 'scale(0)'],
    ['recortado', 'clip-path', 'inset(50%)'],
  ])('si un punto queda %s, el video se detiene', async (_name, property, value) => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    await screen.findByTitle('Video de la clase');
    points()[0]?.style.setProperty(property, value);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    expect(await screen.findByText('La clase se detuvo')).toBeInTheDocument();
  });

  it('si el marco del video queda por encima de la capa, el video se detiene', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle('Video de la clase');
    frame.style.setProperty('z-index', '999');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    expect(await screen.findByText('La clase se detuvo')).toBeInTheDocument();
  });

  it('el marco no pide picture-in-picture', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle('Video de la clase');
    expect(frame.getAttribute('allow')).not.toMatch(/picture-in-picture/);
  });

  it('sin acceso muestra el estado y ni marco, ni dirección, ni id de video', async () => {
    const load = vi.fn(() => Promise.resolve<PlaybackResult>({ ok: false, reason: 'no_access' }));
    const { container } = render(<LessonPlayer lessonId="L1" load={load} />);
    expect(await screen.findByText('Esta clase no está incluida en tu acceso')).toBeInTheDocument();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.innerHTML).not.toMatch(/mediadelivery|0b8f6a2e/);
    expect(screen.queryByRole('button', { name: 'Pantalla completa' })).toBeNull();
  });

  it('el error de red deja volver a intentar', async () => {
    let attempts = 0;
    const load = vi.fn(() => {
      attempts += 1;
      return attempts === 1
        ? Promise.resolve<PlaybackResult>({ ok: false, reason: 'failed' })
        : ok();
    });
    render(<LessonPlayer lessonId="L1" load={load} report={() => Promise.resolve(true)} />);
    expect(await screen.findByText('No pudimos cargar la clase')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /reintentar|intentar/i }));
    expect(await screen.findByTitle('Video de la clase')).toBeInTheDocument();
  });

  it('con varias partes ofrece cambiar de parte', async () => {
    const onPartChange = vi.fn();
    render(
      <LessonPlayer
        lessonId="L1"
        onPartChange={onPartChange}
        load={() =>
          ok({
            parts: [
              { part: 1, title: '', durationSeconds: 600 },
              { part: 2, title: 'Casos', durationSeconds: 400 },
            ],
          })
        }
        report={() => Promise.resolve(true)}
      />,
    );
    await screen.findByTitle('Video de la clase');
    fireEvent.click(screen.getByRole('button', { name: 'Casos' }));
    expect(onPartChange).toHaveBeenCalledWith(2);
    expect(screen.getByRole('button', { name: 'Parte 1' })).toHaveAttribute('aria-current', 'true');
  });

  it('el modo de respaldo avisa que es temporal y no cuenta progreso', async () => {
    const report = vi.fn(() => Promise.resolve(true));
    render(
      <LessonPlayer
        lessonId="L1"
        report={report}
        load={() =>
          ok({
            mode: 'youtube',
            embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
            progressTracking: false,
            fallback: true,
          })
        }
      />,
    );
    await screen.findByTitle('Video de la clase');
    expect(
      screen.getByText('Estás viendo una versión temporal de este video.'),
    ).toBeInTheDocument();
    expect(points()).toHaveLength(4);
    expect(report).not.toHaveBeenCalled();
  });

  it('la demostración se etiqueta como demostración, mueve la marca y no pide nada', async () => {
    const report = vi.fn(() => Promise.resolve(true));
    const { container } = render(
      <LessonPlayer lessonId="demostracion" demo load={() => ok()} report={report} />,
    );
    await screen.findByText('Demostración. Esto no es el video de una clase real.');
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('[data-demo-frame]')).not.toBeNull();
    expect(points()).toHaveLength(4);
  });

  it('los avisos del reproductor de Bunny guardan el progreso, y los de otro origen se ignoran', async () => {
    const report = vi.fn(() => Promise.resolve(true));
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={report} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    // El puente con el reproductor se conecta en un efecto. Se espera a que corra antes de mandar avisos
    await act(() => Promise.resolve());
    const message = (
      seconds: number,
      origin = 'https://player.mediadelivery.net',
      source: unknown = frame.contentWindow,
    ) =>
      new MessageEvent('message', {
        origin,
        source: source as MessageEventSource,
        data: JSON.stringify({
          context: 'player.js',
          version: '0.0.11',
          event: 'timeupdate',
          value: { seconds, duration: 600 },
        }),
      });
    act(() => {
      for (let second = 0; second <= 16; second += 1) window.dispatchEvent(message(second));
      // De otro origen o de otra ventana no cuentan
      for (let second = 100; second <= 130; second += 1) {
        window.dispatchEvent(message(second, 'https://malo.com'));
        window.dispatchEvent(message(second, undefined, window));
      }
    });
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({
      lessonId: 'L1',
      keepalive: false,
      part: 1,
      position: 15,
      delta: 15,
      duration: 600,
    });
  });
});

describe('aviso final', () => {
  it('al cerrar la pestaña lo que falta por guardar sale con keepalive', async () => {
    const report = vi.fn(() => Promise.resolve(true));
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={report} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    // El puente con el reproductor se conecta en un efecto. Se espera a que corra antes de mandar avisos
    await act(() => Promise.resolve());
    act(() => {
      for (let second = 0; second <= 6; second += 1) {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: 'https://player.mediadelivery.net',
            source: frame.contentWindow as MessageEventSource,
            data: JSON.stringify({
              context: 'player.js',
              event: 'timeupdate',
              value: { seconds: second, duration: 600 },
            }),
          }),
        );
      }
    });
    expect(report).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ keepalive: true, delta: 6 }));
  });
});

describe('parseBridgeMessage', () => {
  it('solo entiende el protocolo de Player.js', () => {
    expect(parseBridgeMessage('{"context":"player.js","event":"ready"}')).toEqual({
      type: 'ready',
    });
    expect(
      parseBridgeMessage({
        context: 'player.js',
        event: 'timeupdate',
        value: { seconds: 3.5, duration: 60 },
      }),
    ).toEqual({ type: 'timeupdate', seconds: 3.5, duration: 60 });
    for (const raw of [
      'no es json',
      '{"event":"ready"}',
      { context: 'otro', event: 'ready' },
      { context: 'player.js', event: 'desconocido' },
      { context: 'player.js', event: 'timeupdate', value: { seconds: 'x' } },
      null,
      42,
    ]) {
      expect(parseBridgeMessage(raw)).toBeNull();
    }
  });
});
