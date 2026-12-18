// @vitest-environment jsdom
// Lo que el reproductor hace además de reproducir. Recordar la velocidad, saltar 10 segundos con botones y con el
// teclado sin chocar con el escudo de captura, ofrecer la siguiente clase y dejar la marca de estudio de la racha
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Playback, PlaybackResult } from '@/data/video/lessonVideo';
import { readStudyMarks } from '../progress/studyMarks';
import { LessonPlayer, type LessonPlayerProps } from './LessonPlayer';
import { SHIELD_HOLD_MS } from './useCaptureShield';

const BUNNY = 'https://player.mediadelivery.net';
const PLAYBACK: Playback = {
  mode: 'youtube',
  embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
  expiresAt: '2027-01-20T16:05:00.000Z',
  part: 1,
  parts: [{ part: 1, title: '', durationSeconds: 600 }],
  durationSeconds: 600,
  watermark: { email: 'alumno@ejemplo.mx', code: 'A1B2C3D4' },
  resumeSeconds: 0,
  progressTracking: true,
  fallback: true,
  staff: false,
};
const BUNNY_PLAYBACK: Partial<Playback> = {
  mode: 'bunny',
  embedUrl: `${BUNNY}/embed/123/0b8f6a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b?token=abc&expires=1`,
  fallback: false,
};

const ok = (extra: Partial<Playback> = {}): Promise<PlaybackResult> =>
  Promise.resolve({ ok: true, playback: { ...PLAYBACK, ...extra } });

function youtube(frame: HTMLIFrameElement, data: unknown) {
  window.dispatchEvent(
    new MessageEvent('message', {
      origin: 'https://www.youtube-nocookie.com',
      source: frame.contentWindow as MessageEventSource,
      data: JSON.stringify(data),
    }),
  );
}
function bunny(frame: HTMLIFrameElement, event: string, value?: unknown) {
  window.dispatchEvent(
    new MessageEvent('message', {
      origin: BUNNY,
      source: frame.contentWindow as MessageEventSource,
      data: JSON.stringify({ context: 'player.js', version: '0.0.11', event, value }),
    }),
  );
}
const at = (frame: HTMLIFrameElement, currentTime: number, duration = 600) => {
  youtube(frame, { event: 'infoDelivery', info: { currentTime, duration } });
};
const state = (frame: HTMLIFrameElement, playerState: number) => {
  youtube(frame, { event: 'onStateChange', info: playerState });
};

interface Sent {
  func?: string;
  args?: unknown[];
  method?: string;
  value?: unknown;
}

async function mount(
  props: Partial<LessonPlayerProps> = {},
  playback: Partial<Playback> = {},
  around: ReactNode = null,
) {
  const report = vi.fn(() => Promise.resolve(true));
  const view = render(
    <MemoryRouter>
      <LessonPlayer lessonId="L1" load={() => ok(playback)} report={report} {...props} />
      {around}
    </MemoryRouter>,
  );
  const frame = await screen.findByTitle<HTMLIFrameElement>('Video de la clase');
  await act(() => Promise.resolve());
  const spy = vi.spyOn(frame.contentWindow as Window, 'postMessage');
  const sent = (): Sent[] => spy.mock.calls.map((call) => JSON.parse(String(call[0])) as Sent);
  const seeks = () =>
    sent()
      .filter((message) => message.func === 'seekTo')
      .map((message) => message.args?.[0]);
  const box = frame.parentElement as HTMLElement;
  return { ...view, frame, report, spy, sent, seeks, box };
}

/** Deja el video corriendo en un segundo dado */
function playingAt(frame: HTMLIFrameElement, seconds: number) {
  act(() => {
    state(frame, 1);
    at(frame, seconds);
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

describe('velocidad', () => {
  it('la velocidad elegida se guarda en el dispositivo y la siguiente clase arranca con ella', async () => {
    const first = await mount();
    playingAt(first.frame, 30);
    // Sin nada guardado, va a velocidad normal y no se le pide nada al reproductor
    expect(screen.getByRole('combobox', { name: 'Velocidad' })).toHaveValue('1');
    expect(first.sent().some((message) => message.func === 'setPlaybackRate')).toBe(false);
    fireEvent.change(screen.getByRole('combobox', { name: 'Velocidad' }), {
      target: { value: '1.5' },
    });
    expect(first.sent()).toContainEqual(
      expect.objectContaining({ func: 'setPlaybackRate', args: [1.5] }),
    );
    expect(localStorage.getItem('studiare.clase.velocidad.v1')).toBe('1.5');
    first.unmount();

    // Otra clase, otra sesión. YouTube empieza siempre en normal y se le vuelve a pedir la elegida
    const second = await mount({ lessonId: 'L2' });
    act(() => {
      youtube(second.frame, { event: 'onReady' });
    });
    expect(second.sent()).toContainEqual(
      expect.objectContaining({ func: 'setPlaybackRate', args: [1.5] }),
    );
    playingAt(second.frame, 5);
    expect(screen.getByRole('combobox', { name: 'Velocidad' })).toHaveValue('1.5');
  });

  it('un valor guardado que no es de la lista se ignora', async () => {
    localStorage.setItem('studiare.clase.velocidad.v1', '16');
    const { frame, sent } = await mount();
    playingAt(frame, 5);
    expect(screen.getByRole('combobox', { name: 'Velocidad' })).toHaveValue('1');
    expect(sent().some((message) => message.func === 'setPlaybackRate')).toBe(false);
  });
});

describe('saltos de 10 segundos', () => {
  it('los botones saltan 10 segundos atrás y adelante desde donde va el video', async () => {
    const { frame, seeks } = await mount();
    playingAt(frame, 100);
    fireEvent.click(screen.getByRole('button', { name: 'Adelantar 10 segundos' }));
    expect(seeks()).toEqual([110]);
    // Dos toques seguidos se suman, aunque el reproductor todavía no avise del primero
    fireEvent.click(screen.getByRole('button', { name: 'Adelantar 10 segundos' }));
    expect(seeks()).toEqual([110, 120]);
    fireEvent.click(screen.getByRole('button', { name: 'Retroceder 10 segundos' }));
    expect(seeks()).toEqual([110, 120, 110]);
    expect(screen.getByRole('group', { name: 'Controles del video' })).toHaveTextContent('1:50');
  });

  it('no salta antes del inicio ni después del final', async () => {
    const { frame, seeks } = await mount();
    playingAt(frame, 4);
    fireEvent.click(screen.getByRole('button', { name: 'Retroceder 10 segundos' }));
    expect(seeks()).toEqual([0]);
    act(() => {
      at(frame, 595);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Adelantar 10 segundos' }));
    expect(seeks()).toEqual([0, 600]);
  });

  it('los botones dicen su tecla', async () => {
    const { frame } = await mount();
    playingAt(frame, 30);
    const back = screen.getByRole('button', { name: 'Retroceder 10 segundos' });
    const forward = screen.getByRole('button', { name: 'Adelantar 10 segundos' });
    expect(back).toHaveAttribute('aria-keyshortcuts', 'ArrowLeft J');
    expect(forward).toHaveAttribute('aria-keyshortcuts', 'ArrowRight L');
    expect(back).toHaveAttribute('title', 'Retroceder 10 segundos. Flecha izquierda o J');
  });

  it('un salto de 10 segundos no cuenta como tiempo visto', async () => {
    const { frame, report } = await mount();
    act(() => {
      state(frame, 1);
      for (let second = 0; second <= 5; second += 1) at(frame, second);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Adelantar 10 segundos' }));
    act(() => {
      for (let second = 15; second <= 20; second += 1) at(frame, second);
      state(frame, 2);
    });
    // 5 segundos antes del salto y 5 después. Los 10 del salto no suman
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ delta: 10, position: 20, duration: 600 }),
    );
  });

  it('un aviso viejo que llega después del salto tampoco hace que el salto sume', async () => {
    const { frame, report } = await mount();
    act(() => {
      state(frame, 1);
      for (let second = 0; second <= 5; second += 1) at(frame, second);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Adelantar 10 segundos' }));
    act(() => {
      // El reproductor todavía avisa una vez desde donde iba, y luego ya desde el destino
      at(frame, 5.2);
      for (let second = 15; second <= 20; second += 1) at(frame, second);
      state(frame, 2);
    });
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ delta: 10 }));
  });
});

describe('atajos de teclado', () => {
  it('con el foco en el reproductor, las flechas y J y L saltan, y K y espacio pausan y reanudan', async () => {
    const { frame, box, sent, seeks } = await mount();
    playingAt(frame, 100);
    box.focus();
    fireEvent.keyDown(box, { key: 'ArrowRight' });
    expect(seeks()).toEqual([110]);
    fireEvent.keyDown(box, { key: 'ArrowLeft' });
    expect(seeks()).toEqual([110, 100]);
    fireEvent.keyDown(box, { key: 'l' });
    fireEvent.keyDown(box, { key: 'J' });
    expect(seeks()).toEqual([110, 100, 110, 100]);

    fireEvent.keyDown(box, { key: 'k' });
    expect(sent()).toContainEqual(expect.objectContaining({ func: 'pauseVideo' }));
    act(() => {
      state(frame, 2);
    });
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    act(() => {
      box.dispatchEvent(space);
    });
    expect(sent()).toContainEqual(expect.objectContaining({ func: 'playVideo' }));
    // El espacio no baja la página
    expect(space.defaultPrevented).toBe(true);
  });

  it('una tecla que se queda apretada no pausa y reanuda sin parar', async () => {
    const { frame, box, sent } = await mount();
    playingAt(frame, 100);
    fireEvent.keyDown(box, { key: 'k', repeat: true });
    expect(sent().some((message) => message.func === 'pauseVideo')).toBe(false);
  });

  it('al darle play con el botón grande el foco se queda en el reproductor', async () => {
    const { box } = await mount();
    const cover = screen.getByRole('button', { name: 'Reproducir la clase' });
    cover.focus();
    fireEvent.click(cover);
    expect(document.activeElement).toBe(box);
    // El contenedor recibe el foco, pero no entra en el orden del tabulador
    expect(box).toHaveAttribute('tabindex', '-1');
  });

  it('al pausar desde la barra el foco se queda en su botón', async () => {
    const { frame } = await mount();
    playingAt(frame, 30);
    const pause = screen.getByRole('button', { name: 'Pausar' });
    pause.focus();
    fireEvent.click(pause);
    expect(document.activeElement).toBe(pause);
  });

  it('fuera del reproductor las teclas no hacen nada', async () => {
    const { frame, sent } = await mount({}, {}, <button type="button">Otro</button>);
    playingAt(frame, 100);
    const other = screen.getByRole('button', { name: 'Otro' });
    other.focus();
    fireEvent.keyDown(other, { key: 'ArrowRight' });
    fireEvent.keyDown(other, { key: 'k' });
    fireEvent.keyDown(document.body, { key: 'l' });
    expect(sent().some((m) => m.func === 'seekTo' || m.func === 'pauseVideo')).toBe(false);
  });

  it('al escribir apuntes o tarjetas junto al video no pausa ni salta', async () => {
    const { frame, sent } = await mount(
      {},
      {},
      <>
        <textarea aria-label="Apuntes" />
        <div contentEditable aria-label="Tarjeta" role="textbox" suppressContentEditableWarning />
      </>,
    );
    playingAt(frame, 100);
    for (const name of ['Apuntes', 'Tarjeta']) {
      const field = screen.getByRole('textbox', { name });
      field.focus();
      for (const key of [' ', 'k', 'j', 'l', 'ArrowLeft', 'ArrowRight']) {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        field.dispatchEvent(event);
        // La tecla es del campo. Nadie la cancela
        expect(event.defaultPrevented).toBe(false);
      }
    }
    expect(sent().some((m) => m.func === 'seekTo' || m.func === 'pauseVideo')).toBe(false);
  });

  it('en la barra de avance y en el selector de velocidad las flechas son del control', async () => {
    const { frame, seeks } = await mount();
    playingAt(frame, 100);
    const slider = screen.getByRole('slider', { name: 'Avance del video' });
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    slider.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Velocidad' }), { key: 'ArrowLeft' });
    expect(seeks()).toEqual([]);
  });

  it('el espacio sobre un botón es de ese botón', async () => {
    const { frame, sent } = await mount();
    playingAt(frame, 100);
    const mute = screen.getByRole('button', { name: 'Silenciar' });
    const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    mute.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(sent().some((message) => message.func === 'pauseVideo')).toBe(false);
    // K sí pausa desde cualquier botón del reproductor
    fireEvent.keyDown(mute, { key: 'k' });
    expect(sent()).toContainEqual(expect.objectContaining({ func: 'pauseVideo' }));
  });

  it('antes de empezar no salta, y con Bunny salta por su puente', async () => {
    const { frame, box, sent } = await mount({}, BUNNY_PLAYBACK);
    fireEvent.keyDown(box, { key: 'ArrowRight' });
    expect(sent()).toEqual([]);
    act(() => {
      bunny(frame, 'play');
      bunny(frame, 'timeupdate', { seconds: 50, duration: 600 });
    });
    fireEvent.keyDown(box, { key: 'ArrowRight' });
    expect(sent()).toContainEqual(expect.objectContaining({ method: 'setCurrentTime', value: 60 }));
  });
});

describe('atajos del reproductor y escudo de captura', () => {
  const shield = () => document.querySelector<HTMLElement>('[data-capture-shield]');

  it('las teclas del reproductor no tapan el video', async () => {
    const { frame, box } = await mount();
    playingAt(frame, 100);
    for (const key of ['ArrowLeft', 'ArrowRight', 'j', 'k', 'l', ' ']) {
      fireEvent.keyDown(box, { key });
      fireEvent.keyUp(box, { key });
    }
    expect(shield()).toBeNull();
  });

  it('con un modificador apretado el reproductor no hace nada y el escudo sigue decidiendo', async () => {
    const { frame, box, sent, seeks } = await mount();
    playingAt(frame, 100);
    // Cmd+Shift+flecha. Para el escudo es una tercera tecla que cancela. Para el reproductor no es un salto
    fireEvent.keyDown(box, { key: 'Meta', metaKey: true });
    fireEvent.keyDown(box, { key: 'Shift', metaKey: true, shiftKey: true });
    expect(shield()).not.toBeNull();
    fireEvent.keyDown(box, { key: 'ArrowRight', metaKey: true, shiftKey: true });
    expect(shield()).toBeNull();
    expect(seeks()).toEqual([]);
    fireEvent.keyUp(box, { key: 'Shift', metaKey: true });
    fireEvent.keyUp(box, { key: 'Meta' });
    // Ctrl+Shift+S es un atajo de captura completo. Tapa y pausa, y el reproductor no lo toma por suyo
    const capture = new KeyboardEvent('keydown', {
      key: 'S',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      box.dispatchEvent(capture);
    });
    expect(shield()).not.toBeNull();
    expect(capture.defaultPrevented).toBe(false);
    expect(sent().filter((message) => message.func === 'pauseVideo')).toHaveLength(1);
    // Con el video tapado los atajos del reproductor no lo reanudan ni lo mueven
    fireEvent.keyDown(box, { key: 'k' });
    fireEvent.keyDown(box, { key: 'ArrowRight' });
    expect(sent().some((message) => message.func === 'playVideo')).toBe(false);
    expect(seeks()).toEqual([]);
    fireEvent.keyUp(box, { key: 'S', ctrlKey: true, shiftKey: true });
    fireEvent.keyUp(box, { key: 'Control' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHIELD_HOLD_MS + 100);
    });
    expect(shield()).toBeNull();
  });

  it('Impr Pant sigue tapando y pausando con el foco en el reproductor', async () => {
    const { frame, box, sent } = await mount();
    playingAt(frame, 100);
    box.focus();
    fireEvent.keyUp(box, { key: 'PrintScreen' });
    expect(shield()).not.toBeNull();
    expect(sent()).toContainEqual(expect.objectContaining({ func: 'pauseVideo' }));
  });
});

describe('siguiente clase', () => {
  const next = { title: 'Ciclo de Krebs', href: '/clases/L2' };
  const link = () =>
    screen.queryByRole('link', { name: 'Ir a la siguiente clase, Ciclo de Krebs' });

  it('sale cerca del final, lleva a la clase y se quita si el alumno regresa', async () => {
    const { frame } = await mount({ nextLesson: next });
    playingAt(frame, 300);
    expect(link()).toBeNull();
    act(() => {
      at(frame, 571);
    });
    expect(link()).toHaveAttribute('href', '/clases/L2');
    expect(link()).toHaveTextContent('Siguiente clase');
    act(() => {
      at(frame, 200);
    });
    expect(link()).toBeNull();
  });

  it('sale al terminar, aunque no se sepa cuánto dura el video, y nunca abre la clase sola', async () => {
    const { frame, sent } = await mount({ nextLesson: next }, { durationSeconds: null });
    act(() => {
      state(frame, 1);
      at(frame, 500, 0);
    });
    expect(link()).toBeNull();
    act(() => {
      state(frame, 0);
    });
    expect(link()).not.toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    // Sigue en la misma clase. Solo el alumno decide pasar a la siguiente
    expect(screen.getByTitle('Video de la clase')).toBe(frame);
    expect(sent().some((message) => message.func === 'playVideo')).toBe(false);
  });

  it('sin siguiente clase con acceso no sale nada', async () => {
    const { frame } = await mount();
    playingAt(frame, 590);
    act(() => {
      state(frame, 0);
    });
    expect(document.querySelector('[data-next-lesson]')).toBeNull();
  });

  it('en una clase con varias partes solo sale en la última', async () => {
    const parts = [
      { part: 1, title: 'Teoría', durationSeconds: 600 },
      { part: 2, title: 'Casos', durationSeconds: 600 },
    ];
    const first = await mount({ nextLesson: next }, { parts, part: 1 });
    playingAt(first.frame, 595);
    expect(link()).toBeNull();
    first.unmount();
    const last = await mount({ nextLesson: next, part: 2 }, { parts, part: 2 });
    playingAt(last.frame, 595);
    expect(link()).not.toBeNull();
  });

  it('con Bunny también sale cerca del final', async () => {
    const { frame } = await mount({ nextLesson: next }, BUNNY_PLAYBACK);
    act(() => {
      bunny(frame, 'play');
      bunny(frame, 'timeupdate', { seconds: 100, duration: 600 });
    });
    expect(link()).toBeNull();
    act(() => {
      bunny(frame, 'timeupdate', { seconds: 580, duration: 600 });
    });
    expect(link()).not.toBeNull();
  });
});

describe('marca de estudio para la racha', () => {
  const play = (frame: HTMLIFrameElement, from: number, to: number) => {
    act(() => {
      for (let second = from; second <= to; second += 1) at(frame, second);
    });
  };

  it('un minuto de reproducción continua deja una marca de clase vista en este dispositivo', async () => {
    const { frame } = await mount({ viewerId: 'U1' }, { progressTracking: false });
    act(() => {
      state(frame, 1);
    });
    play(frame, 0, 59);
    expect(readStudyMarks('U1')).toEqual([]);
    play(frame, 60, 61);
    expect(readStudyMarks('U1')).toEqual([{ kind: 'lesson', at: expect.any(Number) as number }]);
    // Seguir viendo no agrega más marcas
    play(frame, 62, 200);
    expect(readStudyMarks('U1')).toHaveLength(1);
  });

  it('saltar por el video no cuenta como verlo', async () => {
    const { frame } = await mount({ viewerId: 'U1' });
    act(() => {
      state(frame, 1);
    });
    // Seis tramos de 5 segundos, cada uno a un minuto del anterior. Recorre todo el video sin verlo
    for (const start of [0, 100, 200, 300, 400, 500]) play(frame, start, start + 5);
    act(() => {
      state(frame, 0);
    });
    expect(readStudyMarks('U1')).toEqual([]);
  });

  it('la vista del equipo y quien no tiene cuenta no dejan marca', async () => {
    const staff = await mount({ viewerId: 'U1' }, { staff: true });
    play(staff.frame, 0, 90);
    expect(readStudyMarks('U1')).toEqual([]);
    staff.unmount();
    const anonymous = await mount();
    play(anonymous.frame, 0, 90);
    expect(localStorage.getItem('studiare.estudio.marcas.v1')).toBeNull();
  });
});
