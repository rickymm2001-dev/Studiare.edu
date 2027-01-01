// @vitest-environment jsdom
// Atajos de la clase. Qué combinación hace qué, que sirven al escribir, que no chocan con el escudo de captura y que el
// video de verdad los obedece sin quitarle el foco al campo
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Playback } from '@/data/video/lessonVideo';
import { captureShortcut, type KeyStroke } from '@/engines/captureShortcut';
import { LessonPlayer } from '../video/LessonPlayer';
import { playerIsRunning, requestPlayer } from '../video/playerKeys';
import {
  lessonShortcut,
  useLessonShortcuts,
  type LessonShortcutHandlers,
} from './useLessonShortcuts';

afterEach(cleanup);

const stroke = (key: string, extra: Partial<KeyStroke> = {}): KeyStroke => ({
  key,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...extra,
});
const ctrl = { ctrlKey: true };

const SHORTCUTS = [
  [stroke(' ', ctrl), 'toggle'],
  [stroke(',', ctrl), 'back'],
  [stroke('.', ctrl), 'forward'],
  [stroke('Enter', ctrl), 'card'],
  [stroke('Enter', { altKey: true }), 'doubt'],
  [stroke('Enter', { ctrlKey: true, shiftKey: true }), 'minute'],
] as const;

describe('lessonShortcut', () => {
  it('cada combinación pide una cosa', () => {
    for (const [keys, wanted] of SHORTCUTS) expect(lessonShortcut(keys)).toBe(wanted);
    // Sin el espacio en key, como lo mandan algunos sistemas
    expect(lessonShortcut(stroke('Unidentified', { ...ctrl, code: 'Space' }))).toBe('toggle');
  });

  it('las teclas solas y las demás combinaciones siguen siendo de quien escribe', () => {
    for (const key of [' ', ',', '.', 'Enter', 'm', 'k', 'ArrowLeft']) {
      expect(lessonShortcut(stroke(key))).toBeNull();
      expect(lessonShortcut(stroke(key, { metaKey: true }))).toBeNull();
      // AltGr
      expect(lessonShortcut(stroke(key, { ctrlKey: true, altKey: true }))).toBeNull();
    }
    expect(lessonShortcut(stroke('Enter', { shiftKey: true }))).toBeNull();
    expect(lessonShortcut(stroke('m', ctrl))).toBeNull();
    expect(lessonShortcut(stroke('.', { ctrlKey: true, shiftKey: true }))).toBeNull();
  });

  it('para el escudo de captura ninguna significa nada', () => {
    for (const [keys] of SHORTCUTS) {
      expect(captureShortcut(keys)).toBeNull();
      expect(captureShortcut(keys, { apple: true })).toBeNull();
    }
  });
});

function Harness({ handlers, enabled }: { handlers: LessonShortcutHandlers; enabled?: boolean }) {
  useLessonShortcuts(handlers, enabled);
  return (
    <>
      <textarea aria-label="Nota" />
      <div role="dialog" aria-modal="true">
        <input aria-label="Encima" />
      </div>
    </>
  );
}

describe('useLessonShortcuts', () => {
  it('actúa al escribir y se queda con la tecla solo si hizo algo', () => {
    const card = vi.fn(() => true);
    const toggle = vi.fn(() => false);
    render(<Harness handlers={{ card, toggle }} />);
    const field = screen.getByLabelText('Nota');
    // fireEvent devuelve false cuando alguien canceló el aviso
    expect(fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true })).toBe(false);
    expect(card).toHaveBeenCalledTimes(1);
    expect(fireEvent.keyDown(field, { key: ' ', ctrlKey: true })).toBe(true);
    expect(toggle).toHaveBeenCalledTimes(1);
    // Sin acción para esa combinación no pasa nada
    expect(fireEvent.keyDown(field, { key: 'Enter', altKey: true })).toBe(true);
  });

  it('una tecla que se queda apretada no repite la tarjeta, pero sí recorre el video', () => {
    const card = vi.fn(() => true);
    const back = vi.fn(() => true);
    render(<Harness handlers={{ card, back }} />);
    const field = screen.getByLabelText('Nota');
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true, repeat: true });
    expect(card).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: ',', ctrlKey: true, repeat: true });
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('apagado, o con un diálogo encima, no actúa', () => {
    const card = vi.fn(() => true);
    const { rerender } = render(<Harness handlers={{ card }} />);
    fireEvent.keyDown(screen.getByLabelText('Encima'), { key: 'Enter', ctrlKey: true });
    rerender(<Harness handlers={{ card }} enabled={false} />);
    fireEvent.keyDown(screen.getByLabelText('Nota'), { key: 'Enter', ctrlKey: true });
    expect(card).not.toHaveBeenCalled();
  });
});

describe('con una raíz', () => {
  function Rooted({ card }: { card: () => boolean }) {
    const root = useRef<HTMLDivElement | null>(null);
    useLessonShortcuts({ card }, true, root);
    return (
      <>
        <div ref={root}>
          <textarea aria-label="Nota" />
        </div>
        <input aria-label="Buscar" />
        <button type="button">Otro</button>
      </>
    );
  }

  it('no actúa al escribir en un campo de otra parte, pero sí desde un botón', () => {
    const card = vi.fn(() => true);
    render(<Rooted card={card} />);
    const press = (element: HTMLElement) => {
      element.focus();
      return fireEvent.keyDown(element, { key: 'Enter', ctrlKey: true });
    };
    expect(press(screen.getByLabelText('Buscar'))).toBe(true);
    expect(card).not.toHaveBeenCalled();
    press(screen.getByLabelText('Nota'));
    press(screen.getByRole('button', { name: 'Otro' }));
    expect(card).toHaveBeenCalledTimes(2);
  });

  it('el campo no ve la tecla que el atajo ya usó, aunque él también escuche Enter', () => {
    const onKeyDown = vi.fn();
    const card = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false);
    function Editor() {
      useLessonShortcuts({ card });
      return <textarea aria-label="Nota" onKeyDown={onKeyDown} />;
    }
    render(<Editor />);
    const field = screen.getByLabelText('Nota');
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true });
    expect(onKeyDown).not.toHaveBeenCalled();
    // Si el atajo no hizo nada, la tecla sigue su camino
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
  });
});

describe('con el reproductor de verdad', () => {
  const PLAYBACK: Playback = {
    mode: 'bunny',
    embedUrl: 'https://player.mediadelivery.net/embed/123/prueba?token=abc&expires=1',
    expiresAt: '2026-12-20T16:05:00.000Z',
    part: 1,
    parts: [{ part: 1, title: '', durationSeconds: 600 }],
    durationSeconds: 600,
    watermark: { email: 'alumno@ejemplo.mx', code: 'A1B2C3D4' },
    resumeSeconds: 0,
    progressTracking: false,
    fallback: false,
    staff: false,
  };

  function Lesson() {
    const video = useRef<HTMLDivElement | null>(null);
    useLessonShortcuts({
      toggle: () => requestPlayer(video.current, 'toggle'),
      back: () => requestPlayer(video.current, 'back'),
      forward: () => requestPlayer(video.current, 'forward'),
    });
    return (
      <>
        <div ref={video} data-testid="video">
          <LessonPlayer
            lessonId="L1"
            load={() => Promise.resolve({ ok: true, playback: PLAYBACK })}
            report={() => Promise.resolve(true)}
          />
        </div>
        <textarea aria-label="Nota" />
      </>
    );
  }

  const post = (frame: HTMLIFrameElement, event: string, value?: unknown) => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ context: 'player.js', version: '0.0.11', event, value }),
        origin: 'https://player.mediadelivery.net',
        source: frame.contentWindow,
      }),
    );
  };

  it('pausa, sigue y recorre el video desde el campo, sin moverle el foco', async () => {
    render(<Lesson />);
    // Mientras carga no hay a quién pedirle nada
    const field = screen.getByLabelText('Nota');
    expect(fireEvent.keyDown(field, { key: ' ', ctrlKey: true })).toBe(true);
    const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
    await act(() => Promise.resolve());
    const video = screen.getByTestId('video');
    expect(playerIsRunning(video)).toBe(false);
    act(() => {
      post(frame, 'ready');
      post(frame, 'play');
      post(frame, 'timeupdate', { seconds: 100, duration: 600 });
    });
    expect(playerIsRunning(video)).toBe(true);
    const spy = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    const sent = () =>
      spy.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>);

    field.focus();
    expect(fireEvent.keyDown(field, { key: ',', ctrlKey: true })).toBe(false);
    expect(sent()).toContainEqual(expect.objectContaining({ method: 'setCurrentTime', value: 90 }));
    fireEvent.keyDown(field, { key: '.', ctrlKey: true });
    expect(sent()).toContainEqual(
      expect.objectContaining({ method: 'setCurrentTime', value: 100 }),
    );
    fireEvent.keyDown(field, { key: ' ', ctrlKey: true });
    expect(sent()).toContainEqual(expect.objectContaining({ method: 'pause' }));
    act(() => {
      post(frame, 'pause');
    });
    expect(playerIsRunning(video)).toBe(false);
    fireEvent.keyDown(field, { key: ' ', ctrlKey: true });
    expect(sent()).toContainEqual(expect.objectContaining({ method: 'play' }));
    expect(field).toHaveFocus();
  });
});
