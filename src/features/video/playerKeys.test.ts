// @vitest-environment jsdom
// Atajos del reproductor. Qué tecla hace qué, cuándo no le toca actuar y que nunca choca con el escudo de captura
import { describe, expect, it, vi } from 'vitest';
import { captureShortcut, type KeyStroke } from '@/engines/captureShortcut';
import {
  isNearEnd,
  keyContextOf,
  NEXT_LESSON_LEAD_SECONDS,
  playerIsRunning,
  playerShortcut,
  requestPlayer,
  SKIP_SECONDS,
  skipTarget,
} from './playerKeys';

const stroke = (key: string, extra: Partial<KeyStroke> = {}): KeyStroke => ({
  key,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...extra,
});
const free = { editable: false, activates: false };

describe('playerShortcut', () => {
  it('las flechas y J y L saltan, y espacio y K pausan o reanudan', () => {
    expect(playerShortcut(stroke('ArrowLeft'), free)).toBe('back');
    expect(playerShortcut(stroke('ArrowRight'), free)).toBe('forward');
    expect(playerShortcut(stroke('j'), free)).toBe('back');
    expect(playerShortcut(stroke('L'), free)).toBe('forward');
    expect(playerShortcut(stroke('k'), free)).toBe('toggle');
    expect(playerShortcut(stroke(' '), free)).toBe('toggle');
    expect(playerShortcut(stroke('Spacebar'), free)).toBe('toggle');
  });

  it('las demás teclas no son del reproductor', () => {
    for (const key of ['a', 'Enter', 'ArrowUp', 'ArrowDown', 'Tab', 'Escape', 'PrintScreen', '3']) {
      expect(playerShortcut(stroke(key), free)).toBeNull();
    }
  });

  it('en un campo editable ninguna tecla actúa', () => {
    for (const key of ['ArrowLeft', 'ArrowRight', 'j', 'k', 'l', ' ']) {
      expect(playerShortcut(stroke(key), { editable: true, activates: false })).toBeNull();
    }
  });

  it('el espacio sobre un botón es del botón, y las demás teclas siguen siendo del reproductor', () => {
    const onButton = { editable: false, activates: true };
    expect(playerShortcut(stroke(' '), onButton)).toBeNull();
    expect(playerShortcut(stroke('k'), onButton)).toBe('toggle');
    expect(playerShortcut(stroke('ArrowRight'), onButton)).toBe('forward');
  });

  it('con cualquier modificador apretado no hace nada', () => {
    const modifiers: Partial<KeyStroke>[] = [
      { metaKey: true },
      { ctrlKey: true },
      { altKey: true },
      { shiftKey: true },
      { metaKey: true, shiftKey: true },
      { ctrlKey: true, shiftKey: true },
      { metaKey: true, altKey: true },
    ];
    for (const extra of modifiers) {
      for (const key of ['ArrowLeft', 'ArrowRight', 'j', 'k', 'l', ' ', 's', 'r', 'g', '3']) {
        expect(playerShortcut(stroke(key, extra), free)).toBeNull();
      }
    }
  });

  it('nunca toma por suya una tecla que el escudo de captura entiende', () => {
    const keys = [
      'ArrowLeft',
      'ArrowRight',
      'j',
      'J',
      'k',
      'K',
      'l',
      'L',
      ' ',
      'Spacebar',
      's',
      'S',
      'r',
      'g',
      '3',
      '4',
      '5',
      '6',
      'PrintScreen',
      'Meta',
      'Shift',
      'Alt',
      'Control',
      'z',
    ];
    const flags = [false, true];
    for (const key of keys) {
      for (const metaKey of flags) {
        for (const ctrlKey of flags) {
          for (const shiftKey of flags) {
            for (const altKey of flags) {
              const event = stroke(key, { metaKey, ctrlKey, shiftKey, altKey });
              const mine = playerShortcut(event, free);
              if (mine === null) continue;
              // Lo que el reproductor toma, el escudo no lo entiende en ningún sistema
              expect(captureShortcut(event)).toBeNull();
              expect(captureShortcut(event, { apple: true })).toBeNull();
            }
          }
        }
      }
    }
  });
});

describe('skipTarget', () => {
  it('suma o resta desde donde va, sin salir del video', () => {
    expect(skipTarget(100, 600, SKIP_SECONDS)).toBe(110);
    expect(skipTarget(100, 600, -SKIP_SECONDS)).toBe(90);
    expect(skipTarget(4, 600, -SKIP_SECONDS)).toBe(0);
    expect(skipTarget(595, 600, SKIP_SECONDS)).toBe(600);
  });

  it('sin duración conocida solo cuida el inicio', () => {
    expect(skipTarget(100, 0, SKIP_SECONDS)).toBe(110);
    expect(skipTarget(Number.NaN, 0, -SKIP_SECONDS)).toBe(0);
  });
});

describe('isNearEnd', () => {
  it('cuenta los últimos segundos de un video largo', () => {
    expect(isNearEnd(600 - NEXT_LESSON_LEAD_SECONDS - 1, 600)).toBe(false);
    expect(isNearEnd(600 - NEXT_LESSON_LEAD_SECONDS, 600)).toBe(true);
    expect(isNearEnd(600, 600)).toBe(true);
  });

  it('en un video corto cuenta su última décima parte', () => {
    expect(isNearEnd(100, 120)).toBe(false);
    expect(isNearEnd(108, 120)).toBe(true);
  });

  it('sin duración no se sabe', () => {
    expect(isNearEnd(500, 0)).toBe(false);
    expect(isNearEnd(Number.NaN, 600)).toBe(false);
  });
});

describe('keyContextOf', () => {
  const make = (html: string) => {
    const host = document.createElement('div');
    host.innerHTML = html;
    return host.firstElementChild as HTMLElement;
  };

  it('reconoce los campos donde se escribe o se elige', () => {
    expect(keyContextOf(make('<input type="text">')).editable).toBe(true);
    expect(keyContextOf(make('<input type="range">')).editable).toBe(true);
    expect(keyContextOf(make('<textarea></textarea>')).editable).toBe(true);
    expect(keyContextOf(make('<select></select>')).editable).toBe(true);
    const editor = make('<div contenteditable="true"><p><b>texto</b></p></div>');
    expect(keyContextOf(editor.querySelector('b')).editable).toBe(true);
    expect(keyContextOf(make('<div contenteditable="false"></div>')).editable).toBe(false);
  });

  it('reconoce botones y enlaces, también por dentro', () => {
    const button = make('<button><svg></svg><span>Silenciar</span></button>');
    expect(keyContextOf(button.querySelector('span'))).toEqual({
      editable: false,
      activates: true,
    });
    expect(keyContextOf(make('<a href="/clases/1">Siguiente</a>')).activates).toBe(true);
    expect(keyContextOf(make('<div tabindex="-1"></div>'))).toEqual({
      editable: false,
      activates: false,
    });
  });

  it('sin un elemento no hay contexto', () => {
    expect(keyContextOf(null)).toEqual({ editable: false, activates: false });
    expect(keyContextOf(window)).toEqual({ editable: false, activates: false });
  });
});

describe('requestPlayer', () => {
  const stage = (inside: string) => {
    const root = document.createElement('div');
    root.innerHTML = `<div data-box>${inside}</div>`;
    return root;
  };

  it('manda sobre el marco la tecla que el reproductor ya entiende y dice si la tomó', () => {
    const root = stage('<iframe></iframe>');
    const seen = vi.fn();
    root.querySelector('[data-box]')?.addEventListener('keydown', (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      seen(playerShortcut(event, keyContextOf(event.target)));
      event.preventDefault();
    });
    for (const action of ['toggle', 'back', 'forward'] as const) {
      expect(requestPlayer(root, action)).toBe(true);
      expect(seen).toHaveBeenLastCalledWith(action);
    }
  });

  it('si nadie la toma, o no hay video, dice que no', () => {
    expect(requestPlayer(stage('<iframe></iframe>'), 'toggle')).toBe(false);
    expect(requestPlayer(stage('<p>Demostración</p>'), 'toggle')).toBe(false);
    expect(requestPlayer(null, 'toggle')).toBe(false);
  });
});

describe('playerIsRunning', () => {
  it('corre si hay marco y no está el botón grande de play', () => {
    const root = document.createElement('div');
    expect(playerIsRunning(null)).toBe(false);
    expect(playerIsRunning(root)).toBe(false);
    root.innerHTML = '<iframe></iframe>';
    expect(playerIsRunning(root)).toBe(true);
    root.innerHTML = '<iframe></iframe><button data-play-cover="paused"></button>';
    expect(playerIsRunning(root)).toBe(false);
  });
});
