// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type { Playback, PlaybackResult } from '@/data/video/lessonVideo';
import { contentLaneText } from '@/i18n/lanes/content';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { WATERMARK_INTERVAL_MS } from './WatermarkOverlay';
import { LessonPlayer } from './LessonPlayer';
import { parseBridgeMessage } from './playerBridge';
import { PLAYER_SILENT_MS } from './playerSilence';
import { SHIELD_CONFIRM_MS, SHIELD_HOLD_MS } from './useCaptureShield';
import { LessonClockProvider, useLessonClock, type LessonClock } from './useLessonClock';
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
const playerBox = () =>
  document.querySelector<HTMLElement>('[data-watermark]')?.parentElement as HTMLElement;
const shield = () => document.querySelector<HTMLElement>('[data-capture-shield]');

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  // La velocidad elegida se recuerda en el dispositivo. Una prueba no se la hereda a la siguiente
  localStorage.removeItem('studiare.clase.velocidad.v1');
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
    // La marca lleva solo el correo. El código que manda el servidor ya no se muestra
    for (const point of points()) expect(point.textContent).toBe('alumno@ejemplo.mx');
    expect(playerBox().textContent).not.toContain('A1B2C3D4');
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

  it('el marco tiene negada la ventana flotante y sigue sin permiso de pantalla completa', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle('Video de la clase');
    // Sin la negativa expresa el navegador permite picture-in-picture a cualquier marco
    expect(frame.getAttribute('allow')).toBe(
      "autoplay; encrypted-media; picture-in-picture 'none'",
    );
    expect(frame.getAttribute('allow')).not.toMatch(/fullscreen/);
    expect(frame).not.toHaveAttribute('allowfullscreen');
  });

  it('con YouTube el marco también tiene negada la ventana flotante', async () => {
    render(
      <LessonPlayer lessonId="L1" load={() => ok(YOUTUBE)} report={() => Promise.resolve(true)} />,
    );
    const frame = await screen.findByTitle('Video de la clase');
    expect(frame.getAttribute('allow')).toMatch(/picture-in-picture 'none'/);
    expect(frame.getAttribute('allow')).not.toMatch(/fullscreen/);
  });

  it('si el correo llega vacío, la marca usa el código de respaldo y el video no se detiene', async () => {
    render(
      <LessonPlayer
        lessonId="L1"
        load={() => ok({ watermark: { email: '', code: 'A1B2C3D4' } })}
        report={() => Promise.resolve(true)}
      />,
    );
    await screen.findByTitle('Video de la clase');
    for (const point of points()) expect(point.textContent).toBe('A1B2C3D4');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    expect(screen.queryByText('La clase se detuvo')).toBeNull();
    expect(screen.getByTitle('Video de la clase')).toBeInTheDocument();
  });

  it('sin acceso muestra el estado y ni marco, ni dirección, ni id de video', async () => {
    const load = vi.fn(() => Promise.resolve<PlaybackResult>({ ok: false, reason: 'no_access' }));
    const { container } = render(<LessonPlayer lessonId="L1" load={load} />);
    expect(await screen.findByText('Esta clase no está incluida en tu acceso')).toBeInTheDocument();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.innerHTML).not.toMatch(/mediadelivery|0b8f6a2e/);
    expect(screen.queryByRole('button', { name: 'Pantalla completa' })).toBeNull();
  });

  it('una cuenta suspendida lee que está suspendida, sin video y sin botón de reintentar', async () => {
    const load = vi.fn(() => Promise.resolve<PlaybackResult>({ ok: false, reason: 'suspended' }));
    const { container } = render(<LessonPlayer lessonId="L1" load={load} />);
    expect(await screen.findByText('Tu cuenta está suspendida')).toBeInTheDocument();
    expect(
      screen.getByText(/Mientras dure la suspensión no puedes ver las clases/),
    ).toBeInTheDocument();
    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.queryByRole('button', { name: /intentar/i })).toBeNull();
  });

  it('sin sesión lo dice y ofrece Entrar, que regresa a la misma clase', async () => {
    const load = vi.fn(() =>
      Promise.resolve<PlaybackResult>({ ok: false, reason: 'unauthorized' }),
    );
    function Arrived() {
      const state = useLocation().state as { from?: string } | null;
      return <p>Regresa a {state?.from}</p>;
    }
    render(
      <MemoryRouter initialEntries={['/clase/L1?t=90']}>
        <Routes>
          <Route path="/clase/:id" element={<LessonPlayer lessonId="L1" load={load} />} />
          <Route path="/acceso/entrar" element={<Arrived />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Tu sesión terminó')).toBeInTheDocument();
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.queryByRole('button', { name: /intentar/i })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Entrar' }));
    expect(await screen.findByText('Regresa a /clase/L1?t=90')).toBeInTheDocument();
  });

  it('los demás estados sin video no ofrecen Entrar', async () => {
    const load = vi.fn(() => Promise.resolve<PlaybackResult>({ ok: false, reason: 'no_access' }));
    render(<LessonPlayer lessonId="L1" load={load} />);
    expect(await screen.findByText('Esta clase no está incluida en tu acceso')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Entrar' })).toBeNull();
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
    // Un nombre de parte largo baja de renglón en vez de salirse del teléfono, y ahí el botón mide 44 px
    const casos = screen.getByRole('button', { name: 'Casos' });
    expect(casos).toHaveClass(
      'max-w-full',
      'whitespace-normal',
      'wrap-anywhere',
      'max-lg:min-h-11',
    );
    expect(casos).not.toHaveClass('whitespace-nowrap');
  });

  it('el modo de respaldo no cuenta progreso y ya no avisa que el video es temporal', async () => {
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
    // El aviso fijo restaba confianza, porque hoy todos los videos van en este modo
    expect(screen.queryByText(/versión temporal/)).toBeNull();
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

describe('el acceso termina a media clase', () => {
  const play = (frame: HTMLIFrameElement) => {
    act(() => {
      for (let second = 0; second <= 16; second += 1) {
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
  };

  it.each([
    ['no_access', 'Ya no puedes ver esta clase'],
    ['device', 'Tu cuenta se abrió en otro dispositivo'],
  ] as const)('con %s quita el video y dice qué pasó', async (reason, title) => {
    const load = vi.fn(() => ok());
    const report = vi.fn(() => Promise.resolve(reason));
    render(<LessonPlayer lessonId="L1" load={load} report={report} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    play(frame);
    expect(await screen.findByText(title)).toBeVisible();
    // El marco se desmonta, así que el video deja de sonar y su dirección ya no está en la página
    expect(screen.queryByTitle('Video de la clase')).toBeNull();
    expect(document.body.innerHTML).not.toContain('mediadelivery.net');
    // Comprobar de nuevo le vuelve a preguntar al servidor. Si ya se renovó, la clase regresa
    fireEvent.click(screen.getByRole('button', { name: 'Comprobar de nuevo' }));
    expect(await screen.findByTitle('Video de la clase')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('a una cuenta suspendida no le pide renovar, y al comprobar le dice qué pasó', async () => {
    const load = vi
      .fn<() => Promise<PlaybackResult>>()
      .mockImplementationOnce(() => ok())
      .mockResolvedValue({ ok: false, reason: 'suspended' });
    render(
      <LessonPlayer
        lessonId="L1"
        load={load}
        report={vi.fn(() => Promise.resolve('no_access' as const))}
      />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    play(frame);
    expect(await screen.findByText(/tu cuenta tiene una suspensión/)).toBeVisible();
    expect(screen.queryByText(/renueva/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Comprobar de nuevo' }));
    expect(await screen.findByText('Tu cuenta está suspendida')).toBeVisible();
  });

  it('un aviso que no se pudo guardar no detiene la clase', async () => {
    const report = vi.fn(() => Promise.resolve(false));
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={report} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    play(frame);
    await act(() => Promise.resolve());
    expect(report).toHaveBeenCalled();
    expect(screen.getByTitle('Video de la clase')).toBeInTheDocument();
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

// Reloj de la clase
const BUNNY = 'https://player.mediadelivery.net';
const TWO_PARTS = [
  { part: 1, title: '', durationSeconds: 600 },
  { part: 2, title: 'Casos', durationSeconds: 400 },
];

function post(frame: HTMLIFrameElement, event: string, value?: unknown) {
  window.dispatchEvent(
    new MessageEvent('message', {
      origin: BUNNY,
      source: frame.contentWindow as MessageEventSource,
      data: JSON.stringify({ context: 'player.js', version: '0.0.11', event, value }),
    }),
  );
}
const YOUTUBE: Partial<Playback> = {
  mode: 'youtube',
  embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
  progressTracking: false,
  fallback: true,
};
function youtube(frame: HTMLIFrameElement, data: unknown) {
  window.dispatchEvent(
    new MessageEvent('message', {
      origin: 'https://www.youtube-nocookie.com',
      source: frame.contentWindow as MessageEventSource,
      data: JSON.stringify(data),
    }),
  );
}
const tick = (frame: HTMLIFrameElement, seconds: number) => {
  post(frame, 'timeupdate', { seconds, duration: 600 });
};

/** Consumidor que avisa cada vez que se dibuja */
function Probe({ onRender }: { onRender: (clock: LessonClock) => void }) {
  const clock = useLessonClock();
  onRender(clock);
  return <span data-testid="available">{String(clock.available)}</span>;
}

function setup(player: React.ReactElement) {
  const clockOut: { current: LessonClock | null } = { current: null };
  const renders = { n: 0 };
  const onRender = (clock: LessonClock) => {
    clockOut.current = clock;
    renders.n += 1;
  };
  const view = render(
    <LessonClockProvider>
      <Probe onRender={onRender} />
      {player}
    </LessonClockProvider>,
  );
  return { clockOut, renders, ...view };
}

const clockOf = (out: { current: LessonClock | null }) => out.current as LessonClock;

describe('reloj de la clase', () => {
  it('sin proveedor el reproductor se comporta igual y el reloj está apagado', async () => {
    const outside: { current: LessonClock | null } = { current: null };
    const onRender = (clock: LessonClock) => {
      outside.current = clock;
    };
    render(
      <>
        <Probe onRender={onRender} />
        <LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />
      </>,
    );
    await screen.findByTitle('Video de la clase');
    expect(clockOf(outside).available).toBe(false);
    expect(clockOf(outside).now()).toBeNull();
    expect(() => {
      clockOf(outside).seek({ part: 1, seconds: 5 });
    }).not.toThrow();
  });

  it('now() refleja el último timeupdate y available se enciende con el primero', async () => {
    const { clockOut } = setup(
      <LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    expect(clockOf(clockOut).available).toBe(false);
    expect(clockOf(clockOut).now()).toBeNull();
    act(() => {
      tick(frame, 12.5);
    });
    expect(clockOf(clockOut).available).toBe(true);
    expect(clockOf(clockOut).now()).toEqual({ part: 1, seconds: 12.5 });
    act(() => {
      tick(frame, 13.5);
    });
    expect(clockOf(clockOut).now()).toEqual({ part: 1, seconds: 13.5 });
  });

  it('un timeupdate de otro origen no enciende el reloj', async () => {
    const { clockOut } = setup(
      <LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://malo.com',
          source: frame.contentWindow as MessageEventSource,
          data: JSON.stringify({
            context: 'player.js',
            event: 'timeupdate',
            value: { seconds: 5, duration: 60 },
          }),
        }),
      );
    });
    expect(clockOf(clockOut).available).toBe(false);
  });

  it('los consumidores no se redibujan con cada timeupdate', async () => {
    const { clockOut, renders } = setup(
      <LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      tick(frame, 1);
    });
    expect(clockOf(clockOut).available).toBe(true);
    const before = renders.n;
    act(() => {
      for (let second = 2; second <= 40; second += 1) tick(frame, second);
    });
    expect(renders.n).toBe(before);
    expect(clockOf(clockOut).now()?.seconds).toBe(40);
  });

  it('seek en la misma parte salta con el puente', async () => {
    const { clockOut } = setup(
      <LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    const spy = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    act(() => {
      clockOf(clockOut).seek({ part: 1, seconds: 90 });
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(spy.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(sent).toMatchObject({ method: 'setCurrentTime', value: 90 });
  });

  it('seek a otra parte pide el cambio y salta al ready de esa parte', async () => {
    function Host() {
      const [part, setPart] = useState(1);
      return (
        <LessonPlayer
          lessonId="L1"
          part={part}
          onPartChange={setPart}
          load={(_id, p) =>
            ok({
              part: p,
              parts: TWO_PARTS,
              embedUrl: `${PLAYBACK.embedUrl}&p=${String(p)}`,
            })
          }
          report={() => Promise.resolve(true)}
        />
      );
    }
    const { clockOut } = setup(<Host />);
    const first = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      tick(first, 30);
    });
    act(() => {
      clockOf(clockOut).seek({ part: 2, seconds: 45 });
    });
    // Nada de saltos todavía: se espera al ready de la parte 2
    await vi.waitFor(() => {
      expect(screen.getByTitle<HTMLIFrameElement>('Video de la clase').src).toContain('p=2');
    });
    const second = screen.getByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    const spy = vi.spyOn(second.contentWindow as Window, 'postMessage');
    act(() => {
      post(second, 'ready');
    });
    const calls = spy.mock.calls.map(
      (call) => JSON.parse(String(call[0])) as Record<string, unknown>,
    );
    expect(calls).toContainEqual(expect.objectContaining({ method: 'setCurrentTime', value: 45 }));
    // El reloj vuelve con la parte nueva
    act(() => {
      tick(second, 46);
    });
    expect(clockOf(clockOut).now()).toEqual({ part: 2, seconds: 46 });
  });

  it('con el respaldo de YouTube el reloj se enciende con los avisos de YouTube y salta con su comando', async () => {
    localStorage.clear();
    const { clockOut } = setup(
      <LessonPlayer
        lessonId="L1"
        viewerId="U1"
        report={() => Promise.resolve(true)}
        load={() => ok(YOUTUBE)}
      />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    // La dirección pide la API del marco
    expect(new URL(frame.src).searchParams.get('enablejsapi')).toBe('1');
    const sent = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    await act(() => Promise.resolve());
    // Los avisos de Bunny no cuentan en un video de YouTube
    act(() => {
      tick(frame, 5);
    });
    expect(clockOf(clockOut).available).toBe(false);
    act(() => {
      youtube(frame, { event: 'infoDelivery', info: { currentTime: 42.5, duration: 600 } });
    });
    expect(clockOf(clockOut).available).toBe(true);
    expect(clockOf(clockOut).now()).toEqual({ part: 1, seconds: 42.5 });
    act(() => {
      clockOf(clockOut).seek({ part: 1, seconds: 90 });
    });
    const commands = sent.mock.calls.map(
      (call) => JSON.parse(String(call[0])) as { func?: string; args?: unknown[] },
    );
    expect(commands).toContainEqual(expect.objectContaining({ func: 'seekTo', args: [90, true] }));
  });

  it('con YouTube recuerda dónde ibas en este dispositivo y al darle play te regresa ahí', async () => {
    localStorage.clear();
    const first = setup(
      <LessonPlayer
        lessonId="L1"
        viewerId="U1"
        report={() => Promise.resolve(true)}
        load={() => ok(YOUTUBE)}
      />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      youtube(frame, {
        event: 'infoDelivery',
        info: { currentTime: 125, duration: 600, playerState: 2 },
      });
    });
    first.unmount();
    const { readLocalWatch } = await import('./localWatch');
    expect(readLocalWatch('U1', 'L1', 1)?.position).toBe(125);
    setup(
      <LessonPlayer
        lessonId="L1"
        viewerId="U1"
        report={() => Promise.resolve(true)}
        load={() => ok(YOUTUBE)}
      />,
    );
    const again = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    const sent = vi.spyOn(again.contentWindow as Window, 'postMessage');
    await act(() => Promise.resolve());
    act(() => {
      youtube(again, { event: 'onStateChange', info: 1 });
    });
    const commands = sent.mock.calls.map(
      (call) => JSON.parse(String(call[0])) as { func?: string; args?: unknown[] },
    );
    expect(commands).toContainEqual(expect.objectContaining({ func: 'seekTo', args: [125, true] }));
  });

  it('en demostración el reloj queda apagado', async () => {
    const { clockOut } = setup(
      <LessonPlayer
        lessonId="demostracion"
        demo
        load={() => ok()}
        report={() => Promise.resolve(true)}
      />,
    );
    await screen.findByText('Demostración. Esto no es el video de una clase real.');
    expect(clockOf(clockOut).available).toBe(false);
  });

  it('sin progressTracking hay reloj pero no se envía progreso', async () => {
    const report = vi.fn(() => Promise.resolve(true));
    const { clockOut } = setup(
      <LessonPlayer lessonId="L1" report={report} load={() => ok({ progressTracking: false })} />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      for (let second = 0; second <= 40; second += 1) tick(frame, second);
      post(frame, 'pause');
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(clockOf(clockOut).available).toBe(true);
    expect(clockOf(clockOut).now()?.seconds).toBe(40);
    expect(report).not.toHaveBeenCalled();
  });

  it('al desmontar el reloj se apaga', async () => {
    const { clockOut, renders, rerender } = setup(
      <LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      tick(frame, 3);
    });
    expect(clockOf(clockOut).available).toBe(true);
    rerender(
      <LessonClockProvider>
        <Probe
          onRender={(clock) => {
            clockOut.current = clock;
            renders.n += 1;
          }}
        />
      </LessonClockProvider>,
    );
    expect(clockOf(clockOut).available).toBe(false);
    expect(clockOf(clockOut).now()).toBeNull();
  });
});

describe('botón de play de Studiare', () => {
  it('tapa el marco con el logo, pide play a Bunny y vuelve en pausa', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    const cover = screen.getByRole('button', { name: 'Reproducir la clase' });
    expect(cover).toHaveAttribute('data-play-cover', 'start');
    expect(cover.querySelector('[data-play-mark]')).not.toBeNull();
    // La marca de agua sigue intacta con el botón encima
    expect(watermarkIntact(frame.parentElement as HTMLElement)).toBe(true);
    const spy = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    fireEvent.click(cover);
    expect(screen.queryByRole('button', { name: 'Reproducir la clase' })).toBeNull();
    const sent = JSON.parse(String(spy.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(sent).toMatchObject({ context: 'player.js', method: 'play' });
    act(() => {
      post(frame, 'pause');
    });
    expect(screen.getByRole('button', { name: 'Reproducir la clase' })).toHaveAttribute(
      'data-play-cover',
      'paused',
    );
    act(() => {
      post(frame, 'play');
    });
    expect(screen.queryByRole('button', { name: 'Reproducir la clase' })).toBeNull();
  });

  it('con YouTube pide playVideo', async () => {
    render(
      <LessonPlayer lessonId="L1" load={() => ok(YOUTUBE)} report={() => Promise.resolve(true)} />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    const spy = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    fireEvent.click(screen.getByRole('button', { name: 'Reproducir la clase' }));
    const calls = spy.mock.calls.map(
      (call) => JSON.parse(String(call[0])) as Record<string, unknown>,
    );
    expect(calls).toContainEqual(expect.objectContaining({ func: 'playVideo' }));
  });

  it('con YouTube tapa todo antes de empezar y al terminar, y en pausa tapa el título y los botones', async () => {
    render(
      <LessonPlayer lessonId="L1" load={() => ok(YOUTUBE)} report={() => Promise.resolve(true)} />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    const cover = () => screen.getByRole('button', { name: 'Reproducir la clase' });
    expect(cover()).toHaveClass('bg-[#011a3d]');
    act(() => {
      youtube(frame, { event: 'onStateChange', info: 1 });
    });
    expect(screen.queryByRole('button', { name: 'Reproducir la clase' })).toBeNull();
    act(() => {
      youtube(frame, { event: 'onStateChange', info: 2 });
    });
    expect(cover()).toHaveAttribute('data-play-cover', 'paused');
    expect(cover().querySelector('[data-cover-band="top"]')).not.toBeNull();
    expect(cover().querySelector('[data-cover-band="bottom"]')).not.toBeNull();
    act(() => {
      youtube(frame, { event: 'onStateChange', info: 0 });
    });
    expect(cover()).toHaveAttribute('data-play-cover', 'start');
    expect(cover()).toHaveClass('bg-[#011a3d]');
  });

  it('con YouTube el marco no recibe el mouse y los controles de Studiare mandan pausa, avance y velocidad', async () => {
    render(
      <LessonPlayer lessonId="L1" load={() => ok(YOUTUBE)} report={() => Promise.resolve(true)} />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    expect(frame).toHaveClass('pointer-events-none');
    expect(frame).toHaveAttribute('tabindex', '-1');
    // El clic derecho no abre el menú con la dirección del video
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    frame.parentElement?.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    // Antes de empezar solo está el botón grande
    expect(screen.queryByRole('group', { name: 'Controles del video' })).toBeNull();
    act(() => {
      youtube(frame, { event: 'onStateChange', info: 1 });
      youtube(frame, { event: 'infoDelivery', info: { currentTime: 30, duration: 600 } });
    });
    const controls = screen.getByRole('group', { name: 'Controles del video' });
    expect(controls).toHaveTextContent('0:30 / 10:00');
    const spy = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    const sent = () =>
      spy.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>);
    fireEvent.change(screen.getByRole('slider', { name: 'Avance del video' }), {
      target: { value: '120' },
    });
    expect(sent()).toContainEqual(expect.objectContaining({ func: 'seekTo', args: [120, true] }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Velocidad' }), {
      target: { value: '1.5' },
    });
    expect(sent()).toContainEqual(
      expect.objectContaining({ func: 'setPlaybackRate', args: [1.5] }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar' }));
    expect(sent()).toContainEqual(expect.objectContaining({ func: 'mute' }));
    // El escudo tapa el marco mientras corre y al tocarlo pausa
    fireEvent.click(screen.getByRole('button', { name: 'Pausar la clase' }));
    expect(sent()).toContainEqual(expect.objectContaining({ func: 'pauseVideo' }));
  });

  it('con Bunny la pausa deja ver el video completo, sin franjas', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      post(frame, 'pause');
    });
    expect(
      screen
        .getByRole('button', { name: 'Reproducir la clase' })
        .querySelector('[data-cover-band]'),
    ).toBeNull();
  });
});

describe('bloqueos contra la captura casual', () => {
  it('con Bunny el clic derecho no abre el menú, y el contenedor no se arrastra ni se selecciona', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle('Video de la clase');
    const container = frame.parentElement as HTMLElement;
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    container.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    // También desde lo que va adentro, por ejemplo la marca o el botón de play
    const inner = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    screen.getByRole('button', { name: 'Reproducir la clase' }).dispatchEvent(inner);
    expect(inner.defaultPrevented).toBe(true);
    const drag = new Event('dragstart', { bubbles: true, cancelable: true });
    container.dispatchEvent(drag);
    expect(drag.defaultPrevented).toBe(true);
    expect(container).toHaveClass('select-none');
  });

  it('en la demostración el clic derecho tampoco abre el menú', async () => {
    const { container } = render(<LessonPlayer lessonId="demostracion" demo load={() => ok()} />);
    await screen.findByText('Demostración. Esto no es el video de una clase real.');
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    container.querySelector('[data-demo-frame]')?.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
  });

  it('el reproductor no se imprime, y la regla va fuera del contenedor que vigila la marca', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle('Video de la clase');
    const region = screen.getByRole('region', { name: 'Reproductor de la clase' });
    expect(region).toHaveClass('print:hidden');
    expect(region).toContainElement(frame);
    expect(frame.parentElement).not.toHaveClass('print:hidden');
  });
});

describe('escudo contra atajos de captura', () => {
  const press = (init: KeyboardEventInit) => {
    fireEvent.keyDown(window, init);
  };
  const release = (init: KeyboardEventInit) => {
    fireEvent.keyUp(window, init);
  };

  it('con Cmd+Shift tapa el video con una capa negra encima de todo, lo pausa tras la espera y se quita sola', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    const container = frame.parentElement as HTMLElement;
    const spy = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    const sent = () =>
      spy.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>);
    expect(shield()).toBeNull();

    press({ key: 'Meta', metaKey: true });
    expect(shield()).toBeNull();
    expect(sent()).toEqual([]);
    press({ key: 'Shift', metaKey: true, shiftKey: true });

    const layer = shield() as HTMLElement;
    expect(layer).not.toBeNull();
    expect(container).toContainElement(layer);
    expect(layer).toHaveAttribute('role', 'status');
    expect(layer).toHaveTextContent('El video se oculta mientras usas atajos de captura');
    expect(layer).toHaveClass('absolute', 'inset-0', 'bg-black', 'z-30');
    // No atrapa el foco
    expect(layer).not.toHaveAttribute('tabindex');
    expect(layer.querySelector('button, a, input, [tabindex]')).toBeNull();
    // Va después de la marca, del marco y de los controles, y con un orden de apilado mayor
    expect(container.lastElementChild).toBe(layer);
    // La pausa espera un momento, por si llega una tercera tecla que no es de captura
    expect(sent()).toEqual([]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHIELD_CONFIRM_MS);
    });
    expect(sent()).toContainEqual(
      expect.objectContaining({ context: 'player.js', method: 'pause' }),
    );
    // La marca sigue completa debajo y la vigilancia no detiene el video
    expect(watermarkIntact(container)).toBe(true);

    release({ key: 'Shift', metaKey: true });
    release({ key: 'Meta' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHIELD_HOLD_MS - 100);
    });
    expect(shield()).not.toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(shield()).toBeNull();
    // No se reanuda solo. Nadie pidió play
    expect(sent()).not.toContainEqual(expect.objectContaining({ method: 'play' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    expect(screen.queryByText('La clase se detuvo')).toBeNull();
    expect(screen.getByTitle('Video de la clase')).toBeInTheDocument();
  });

  it('con YouTube, Impr Pant pide pauseVideo y tapa el video', async () => {
    render(
      <LessonPlayer lessonId="L1" load={() => ok(YOUTUBE)} report={() => Promise.resolve(true)} />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      youtube(frame, { event: 'onStateChange', info: 1 });
    });
    const spy = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    // En Windows a veces solo llega el keyup
    release({ key: 'PrintScreen' });
    expect(shield()).not.toBeNull();
    const calls = spy.mock.calls.map(
      (call) => JSON.parse(String(call[0])) as Record<string, unknown>,
    );
    expect(calls).toContainEqual(expect.objectContaining({ func: 'pauseVideo' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHIELD_HOLD_MS + 100);
    });
    expect(shield()).toBeNull();
  });

  it('cambiar de ventana sin atajo, o usar Cmd+C, no tapa el video', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    const spy = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    press({ key: 'Meta', metaKey: true });
    press({ key: 'c', metaKey: true });
    release({ key: 'c', metaKey: true });
    release({ key: 'Meta' });
    press({ key: 'Control', ctrlKey: true });
    release({ key: 'Control' });
    fireEvent.blur(window);
    fireEvent.focus(window);
    expect(shield()).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('si la herramienta de recorte se queda con el foco, la capa sigue hasta que la ventana lo recupera', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      post(frame, 'ready');
    });
    // Win+Shift+S. La S se la queda Windows, y enseguida la ventana pierde el foco
    press({ key: 'Meta', metaKey: true });
    press({ key: 'Shift', metaKey: true, shiftKey: true });
    fireEvent.blur(window);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(shield()).not.toBeNull();
    fireEvent.focus(window);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHIELD_HOLD_MS - 100);
    });
    expect(shield()).not.toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(shield()).toBeNull();
  });

  it('Cmd+Shift+Z al escribir apuntes junto al video no tapa ni pausa', async () => {
    render(
      <>
        <LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />
        <textarea aria-label="Apuntes" />
      </>,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    const spy = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    const notes = screen.getByRole('textbox', { name: 'Apuntes' });
    notes.focus();
    fireEvent.keyDown(notes, { key: 'Meta', metaKey: true });
    fireEvent.keyDown(notes, { key: 'Shift', metaKey: true, shiftKey: true });
    expect(shield()).toBeNull();
    fireEvent.keyDown(notes, { key: 'z', metaKey: true, shiftKey: true });
    fireEvent.keyUp(notes, { key: 'z', metaKey: true, shiftKey: true });
    fireEvent.keyUp(notes, { key: 'Shift', metaKey: true });
    fireEvent.keyUp(notes, { key: 'Meta' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHIELD_HOLD_MS);
    });
    expect(shield()).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('Cmd+Shift+flecha fuera de un campo quita la capa al llegar la flecha y no pausa', async () => {
    render(<LessonPlayer lessonId="L1" load={() => ok()} report={() => Promise.resolve(true)} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    const spy = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    press({ key: 'Meta', metaKey: true });
    press({ key: 'Shift', metaKey: true, shiftKey: true });
    expect(shield()).not.toBeNull();
    press({ key: 'ArrowLeft', metaKey: true, shiftKey: true });
    expect(shield()).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHIELD_HOLD_MS);
    });
    expect(shield()).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('en la demostración también tapa, aunque no haya video que pausar', async () => {
    render(<LessonPlayer lessonId="demostracion" demo load={() => ok()} />);
    await screen.findByText('Demostración. Esto no es el video de una clase real.');
    press({ key: 'PrintScreen' });
    expect(shield()).not.toBeNull();
  });
});

describe('progreso con YouTube', () => {
  const TRACKED: Partial<Playback> = { ...YOUTUBE, progressTracking: true };
  const at = (frame: HTMLIFrameElement, currentTime: number, playerState?: number) => {
    youtube(frame, {
      event: 'infoDelivery',
      info: { currentTime, duration: 600, ...(playerState === undefined ? {} : { playerState }) },
    });
  };
  const commandsOf = (sent: { mock: { calls: unknown[][] } }) =>
    sent.mock.calls.map(
      (call) => JSON.parse(String(call[0])) as { func?: string; args?: unknown[] },
    );

  it('con progressTracking los avisos de YouTube guardan el progreso en el servidor, igual que en Bunny', async () => {
    localStorage.clear();
    const report = vi.fn(() => Promise.resolve(true));
    render(<LessonPlayer lessonId="L1" load={() => ok(TRACKED)} report={report} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      for (let second = 0; second <= 16; second += 1) at(frame, second);
      // De otro origen no cuentan
      for (let second = 100; second <= 130; second += 1) {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: 'https://malo.com',
            source: frame.contentWindow as MessageEventSource,
            data: JSON.stringify({ event: 'infoDelivery', info: { currentTime: second } }),
          }),
        );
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

  it('un salto en la barra no suma segundos vistos, y pausar manda lo pendiente', async () => {
    localStorage.clear();
    const report = vi.fn(() => Promise.resolve(true));
    render(<LessonPlayer lessonId="L1" load={() => ok(TRACKED)} report={report} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      for (let second = 0; second <= 5; second += 1) at(frame, second);
      // Salta al minuto 5 y ve otros 5 segundos
      for (let second = 300; second <= 305; second += 1) at(frame, second);
    });
    expect(report).not.toHaveBeenCalled();
    act(() => {
      youtube(frame, { event: 'onStateChange', info: 2 });
    });
    expect(report).toHaveBeenCalledTimes(1);
    // 5 segundos antes del salto y 5 después. Los 295 del salto no cuentan. La posición sí es la más lejana
    expect(report).toHaveBeenCalledWith({
      lessonId: 'L1',
      keepalive: false,
      part: 1,
      position: 305,
      delta: 10,
      duration: 600,
    });
    // Después de la pausa, volver a empezar en otro punto tampoco suma el hueco
    act(() => {
      at(frame, 307);
      youtube(frame, { event: 'onStateChange', info: 2 });
    });
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('al cerrar la pestaña o salir de la clase lo que falta sale con keepalive', async () => {
    localStorage.clear();
    const report = vi.fn(() => Promise.resolve(true));
    const view = render(<LessonPlayer lessonId="L1" load={() => ok(TRACKED)} report={report} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      for (let second = 0; second <= 6; second += 1) at(frame, second);
    });
    expect(report).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ keepalive: true, delta: 6 }));
    act(() => {
      for (let second = 7; second <= 10; second += 1) at(frame, second);
    });
    view.unmount();
    expect(report).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenLastCalledWith(
      expect.objectContaining({ keepalive: true, delta: 4, position: 10 }),
    );
    // Ya sin el reproductor, cerrar la pestaña no manda nada más
    window.dispatchEvent(new Event('pagehide'));
    expect(report).toHaveBeenCalledTimes(2);
  });

  it('sin progressTracking el respaldo de YouTube no manda nada, ni al pausar ni al salir', async () => {
    localStorage.clear();
    const report = vi.fn(() => Promise.resolve(true));
    const view = render(<LessonPlayer lessonId="L1" load={() => ok(YOUTUBE)} report={report} />);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    act(() => {
      for (let second = 0; second <= 40; second += 1) at(frame, second);
      youtube(frame, { event: 'onStateChange', info: 2 });
      window.dispatchEvent(new Event('pagehide'));
    });
    view.unmount();
    expect(report).not.toHaveBeenCalled();
  });

  it('sin nada guardado en este dispositivo retoma donde dice el servidor, y lo local gana si existe', async () => {
    localStorage.clear();
    const first = render(
      <LessonPlayer
        lessonId="L1"
        viewerId="U1"
        load={() => ok({ ...TRACKED, resumeSeconds: 200 })}
        report={() => Promise.resolve(true)}
      />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    const sent = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    await act(() => Promise.resolve());
    act(() => {
      youtube(frame, { event: 'onStateChange', info: 1 });
    });
    expect(commandsOf(sent)).toContainEqual(
      expect.objectContaining({ func: 'seekTo', args: [200, true] }),
    );
    // El alumno regresa al minuto 2 y ahí lo deja. Eso queda en este dispositivo
    act(() => {
      at(frame, 125, 2);
    });
    first.unmount();
    render(
      <LessonPlayer
        lessonId="L1"
        viewerId="U1"
        load={() => ok({ ...TRACKED, resumeSeconds: 200 })}
        report={() => Promise.resolve(true)}
      />,
    );
    const again = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    const sentAgain = vi.spyOn(again.contentWindow as Window, 'postMessage');
    await act(() => Promise.resolve());
    act(() => {
      youtube(again, { event: 'onStateChange', info: 1 });
    });
    const seeks = commandsOf(sentAgain).filter((command) => command.func === 'seekTo');
    expect(seeks).toEqual([expect.objectContaining({ args: [125, true] })]);
  });

  it('sin progressTracking no usa la posición del servidor para retomar', async () => {
    localStorage.clear();
    render(
      <LessonPlayer
        lessonId="L1"
        viewerId="U1"
        load={() => ok({ ...YOUTUBE, resumeSeconds: 200 })}
        report={() => Promise.resolve(true)}
      />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    const sent = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    await act(() => Promise.resolve());
    act(() => {
      youtube(frame, { event: 'onStateChange', info: 1 });
    });
    expect(commandsOf(sent).filter((command) => command.func === 'seekTo')).toEqual([]);
  });
});

// FA-01. El marco de Bunny avisa ready en cuanto carga su página, antes de los datos del video. Con un bloqueador de
// anuncios o una red que lo filtra no llega nada, y quedaba un cuadro negro sin explicación
describe('el reproductor de Bunny no contesta', () => {
  const silent = contentLaneText.video.silent;
  const notice = () => screen.queryByText(silent.title);
  const advance = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  const setVisibility = (state: 'visible' | 'hidden') => {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
  };
  const show = async (props: Partial<React.ComponentProps<typeof LessonPlayer>> = {}) => {
    const load = vi.fn(() => ok());
    const view = render(
      <MemoryRouter>
        <LessonPlayer lessonId="L1" load={load} report={() => Promise.resolve(true)} {...props} />
      </MemoryRouter>,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    return { ...view, load, frame };
  };
  afterEach(() => {
    Reflect.deleteProperty(document, 'visibilityState');
  });

  it('a los 15 segundos sin un solo mensaje lo dice debajo del video, sin quitar ni tapar el marco', async () => {
    const { frame } = await show();
    await advance(PLAYER_SILENT_MS - 1000);
    expect(notice()).toBeNull();
    await advance(1100);
    expect(notice()).toBeVisible();
    expect(screen.getByText(silent.description)).toBeVisible();
    expect(screen.getByRole('link', { name: shellNavText.nav.help })).toHaveAttribute(
      'href',
      shellNavText.paths.help,
    );
    // El mismo marco sigue puesto, y el aviso va fuera del contenedor que vigila la marca de agua
    expect(screen.getByTitle('Video de la clase')).toBe(frame);
    expect(playerBox()).not.toContainElement(notice());
    expect(watermarkIntact(playerBox())).toBe(true);
  });

  it('si el reproductor contesta tarde el aviso se quita solo y no vuelve', async () => {
    const { frame, load } = await show();
    await advance(PLAYER_SILENT_MS + 100);
    expect(notice()).toBeVisible();
    act(() => {
      post(frame, 'ready');
    });
    expect(notice()).toBeNull();
    await advance(10 * 60_000);
    expect(notice()).toBeNull();
    expect(screen.getByTitle('Video de la clase')).toBe(frame);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it.each(['ready', 'play', 'timeupdate'])(
    'en una clase normal no sale nunca, ni sin darle play ni en una pausa larga (%s)',
    async (first) => {
      const { frame } = await show();
      await advance(3000);
      act(() => {
        if (first === 'timeupdate') tick(frame, 1);
        else post(frame, first);
      });
      await advance(60_000);
      expect(notice()).toBeNull();
      act(() => {
        post(frame, 'play');
        tick(frame, 2);
        post(frame, 'pause');
      });
      await advance(10 * 60_000);
      expect(notice()).toBeNull();
      // Ir a otra pestaña y volver tampoco lo enciende
      setVisibility('hidden');
      setVisibility('visible');
      await advance(60_000);
      expect(notice()).toBeNull();
    },
  );

  it('con la pestaña oculta no cuenta, y al volver le da los 15 segundos completos', async () => {
    await show();
    await advance(10_000);
    setVisibility('hidden');
    await advance(10 * 60_000);
    expect(notice()).toBeNull();
    setVisibility('visible');
    await advance(PLAYER_SILENT_MS - 1000);
    expect(notice()).toBeNull();
    await advance(1100);
    expect(notice()).toBeVisible();
  });

  it('con el video fuera de la vista no cuenta, porque el navegador lo frena', async () => {
    let seen: (isIntersecting: boolean) => void = () => undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          seen = (isIntersecting) => {
            callback([{ isIntersecting }]);
          };
        }
        observe() {
          seen(true);
        }
        disconnect = disconnect;
      },
    );
    try {
      await show();
      act(() => {
        seen(false);
      });
      await advance(10 * 60_000);
      expect(notice()).toBeNull();
      act(() => {
        seen(true);
      });
      await advance(PLAYER_SILENT_MS - 1000);
      expect(notice()).toBeNull();
      await advance(1100);
      expect(notice()).toBeVisible();
      expect(disconnect).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('una clase que se abre en una pestaña oculta espera a que la vean', async () => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    const { frame } = await show();
    await advance(10 * 60_000);
    expect(notice()).toBeNull();
    setVisibility('visible');
    act(() => {
      post(frame, 'ready');
    });
    await advance(60_000);
    expect(notice()).toBeNull();
  });

  it('al cambiar de parte la cuenta empieza de nuevo y el aviso de la anterior no se queda', async () => {
    const load = vi.fn((_lesson: string, part: number) =>
      ok({ part, parts: TWO_PARTS, embedUrl: `${BUNNY}/embed/123/parte-${String(part)}` }),
    );
    function Parts() {
      const [part, setPart] = useState(1);
      return (
        <MemoryRouter>
          <LessonPlayer
            lessonId="L1"
            part={part}
            onPartChange={setPart}
            load={load}
            report={() => Promise.resolve(true)}
          />
        </MemoryRouter>
      );
    }
    render(<Parts />);
    await screen.findByTitle('Video de la clase');
    await advance(PLAYER_SILENT_MS + 100);
    expect(notice()).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Casos' }));
    await advance(PLAYER_SILENT_MS - 1000);
    expect(notice()).toBeNull();
    act(() => {
      post(screen.getByTitle<HTMLIFrameElement>('Video de la clase'), 'ready');
    });
    await advance(60_000);
    expect(notice()).toBeNull();
  });

  it('Intentar de nuevo pide otra dirección, monta otro marco y vuelve a contar', async () => {
    const { frame, load } = await show();
    await advance(PLAYER_SILENT_MS + 100);
    fireEvent.click(screen.getByRole('button', { name: silent.retry }));
    await advance(100);
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByTitle('Video de la clase')).not.toBe(frame);
    expect(notice()).toBeNull();
    await advance(PLAYER_SILENT_MS);
    expect(notice()).toBeVisible();
  });

  it('un mensaje de otro origen no cuenta como respuesta', async () => {
    const { frame } = await show();
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://otro.example',
          source: frame.contentWindow as MessageEventSource,
          data: JSON.stringify({ context: 'player.js', event: 'ready' }),
        }),
      );
    });
    await advance(PLAYER_SILENT_MS + 100);
    expect(notice()).toBeVisible();
  });

  it('no sale con las clases de YouTube ni en la demostración', async () => {
    await show({ load: () => ok(YOUTUBE) });
    await advance(10 * 60_000);
    expect(notice()).toBeNull();
    cleanup();
    render(<LessonPlayer lessonId="L1" demo load={() => ok()} />);
    await screen.findByText('Demostración');
    await advance(10 * 60_000);
    expect(notice()).toBeNull();
  });
});
