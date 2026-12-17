// @vitest-environment jsdom
import { act, cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SHIELD_BLUR_CHECK_MS,
  SHIELD_BLUR_WINDOW_MS,
  SHIELD_CONFIRM_MS,
  SHIELD_HOLD_MS,
  useCaptureShield,
} from './useCaptureShield';

const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';

const META = { key: 'Meta', metaKey: true };
const META_SHIFT = { key: 'Shift', metaKey: true, shiftKey: true };
const withMetaShift = (key: string, code?: string) => ({
  key,
  metaKey: true,
  shiftKey: true,
  ...(code === undefined ? {} : { code }),
});

const press = (init: KeyboardEventInit, target: Window | Element = window) => {
  fireEvent.keyDown(target, init);
};
const release = (init: KeyboardEventInit, target: Window | Element = window) => {
  fireEvent.keyUp(target, init);
};
const wait = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

function setup(userAgent = WINDOWS) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  const onCapture = vi.fn();
  const view = renderHook(() => useCaptureShield(onCapture));
  return { onCapture, shielded: () => view.result.current, unmount: view.unmount };
}

/** Un campo de apuntes en la página, con el foco */
function notesField(): HTMLTextAreaElement {
  const field = document.createElement('textarea');
  document.body.append(field);
  field.focus();
  return field;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useCaptureShield', () => {
  it('empieza sin tapar', () => {
    const { shielded, onCapture } = setup();
    expect(shielded()).toBe(false);
    expect(onCapture).not.toHaveBeenCalled();
  });

  it('fuera de un campo, Meta con Shift tapa de inmediato y pide la pausa tras la espera', () => {
    const { shielded, onCapture } = setup();
    press(META);
    expect(shielded()).toBe(false);
    press(META_SHIFT);
    expect(shielded()).toBe(true);
    expect(onCapture).not.toHaveBeenCalled();
    wait(SHIELD_CONFIRM_MS - 1);
    expect(onCapture).not.toHaveBeenCalled();
    wait(1);
    expect(onCapture).toHaveBeenCalledTimes(1);
    expect(shielded()).toBe(true);
  });

  it('mientras el atajo sigue apretado la capa no se quita, y al soltar dura unos segundos más', () => {
    const { shielded, onCapture } = setup();
    press(META);
    press(META_SHIFT);
    wait(SHIELD_HOLD_MS * 5);
    expect(shielded()).toBe(true);
    release({ key: 'Shift', metaKey: true });
    release({ key: 'Meta' });
    wait(SHIELD_HOLD_MS - 1);
    expect(shielded()).toBe(true);
    wait(1);
    expect(shielded()).toBe(false);
    expect(onCapture).toHaveBeenCalledTimes(1);
  });

  it('si las teclas se sueltan antes de la espera y no llegó una tercera, se da por captura', () => {
    // Cmd+Shift+4 apretado y soltado rápido. El 4 se lo quedó el sistema
    const { shielded, onCapture } = setup(MAC);
    press(META);
    press(META_SHIFT);
    wait(100);
    release({ key: 'Shift', metaKey: true });
    expect(onCapture).toHaveBeenCalledTimes(1);
    expect(shielded()).toBe(true);
    release({ key: 'Meta' });
    wait(SHIELD_HOLD_MS - 1);
    expect(shielded()).toBe(true);
    wait(1);
    expect(shielded()).toBe(false);
    expect(onCapture).toHaveBeenCalledTimes(1);
  });

  it('Impr Pant tapa y pausa de inmediato, aunque solo llegue el keyup, y se quita sola', () => {
    const { shielded, onCapture } = setup();
    release({ key: 'PrintScreen' });
    expect(shielded()).toBe(true);
    expect(onCapture).toHaveBeenCalledTimes(1);
    wait(SHIELD_HOLD_MS - 1);
    expect(shielded()).toBe(true);
    wait(1);
    expect(shielded()).toBe(false);
  });

  it('otro atajo antes de que se quite vuelve a empezar la cuenta', () => {
    const { shielded, onCapture } = setup();
    press({ key: 'PrintScreen' });
    wait(SHIELD_HOLD_MS - 500);
    release({ key: 'PrintScreen' });
    wait(SHIELD_HOLD_MS - 500);
    expect(shielded()).toBe(true);
    wait(500);
    expect(shielded()).toBe(false);
    expect(onCapture).toHaveBeenCalledTimes(2);
  });

  it('Win+G y Ctrl+Shift+S tapan y pausan de inmediato en Windows', () => {
    for (const keys of [
      { key: 'g', metaKey: true },
      { key: 'S', ctrlKey: true, shiftKey: true },
    ]) {
      const { shielded, onCapture, unmount } = setup();
      press(keys);
      expect(shielded()).toBe(true);
      expect(onCapture).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it('Win+Alt tapa de inmediato y pausa tras la espera, y con la R que sí llega pausa ya', () => {
    const first = setup();
    press(META);
    press({ key: 'Alt', metaKey: true, altKey: true });
    expect(first.shielded()).toBe(true);
    expect(first.onCapture).not.toHaveBeenCalled();
    wait(SHIELD_CONFIRM_MS);
    expect(first.onCapture).toHaveBeenCalledTimes(1);
    first.unmount();

    const second = setup();
    press(META);
    press({ key: 'Alt', metaKey: true, altKey: true });
    press({ key: 'r', metaKey: true, altKey: true });
    expect(second.onCapture).toHaveBeenCalledTimes(1);
    wait(SHIELD_CONFIRM_MS);
    expect(second.onCapture).toHaveBeenCalledTimes(1);
  });

  it('en Mac, Cmd+G y Cmd+Option no tapan, y Cmd+Shift sí', () => {
    const { shielded } = setup(MAC);
    press(META);
    press({ key: 'g', metaKey: true });
    press({ key: 'Alt', metaKey: true, altKey: true });
    expect(shielded()).toBe(false);
    release({ key: 'Alt', metaKey: true });
    press(META_SHIFT);
    expect(shielded()).toBe(true);
  });

  it('Cmd o Ctrl solos, Cmd+C, Cmd+Tab y Ctrl+P no tapan', () => {
    const { shielded, onCapture } = setup();
    press(META);
    release({ key: 'Meta' });
    press({ key: 'Control', ctrlKey: true });
    release({ key: 'Control' });
    press(META);
    press({ key: 'c', metaKey: true });
    press({ key: 'Tab', metaKey: true });
    release({ key: 'Meta' });
    press({ key: 'p', ctrlKey: true });
    press({ key: 'Shift', shiftKey: true });
    press({ key: 'A', shiftKey: true });
    wait(SHIELD_HOLD_MS);
    expect(shielded()).toBe(false);
    expect(onCapture).not.toHaveBeenCalled();
  });

  describe('la tercera tecla', () => {
    it('Cmd+Shift+Z en un campo de apuntes no tapa ni pausa', () => {
      const { shielded, onCapture } = setup(MAC);
      const field = notesField();
      press(META, field);
      press(META_SHIFT, field);
      expect(shielded()).toBe(false);
      wait(80);
      press(withMetaShift('z'), field);
      expect(shielded()).toBe(false);
      release(withMetaShift('z'), field);
      release({ key: 'Shift', metaKey: true }, field);
      release({ key: 'Meta' }, field);
      wait(SHIELD_HOLD_MS * 2);
      expect(shielded()).toBe(false);
      expect(onCapture).not.toHaveBeenCalled();
    });

    it('seleccionar texto con Cmd+Shift+flechas en un campo, varias veces seguidas, no tapa ni pausa', () => {
      const { shielded, onCapture } = setup(MAC);
      const field = notesField();
      press(META_SHIFT, field);
      press({ key: 'Meta', metaKey: true, shiftKey: true }, field);
      for (let index = 0; index < 5; index += 1) {
        press(withMetaShift('ArrowLeft'), field);
        release(withMetaShift('ArrowLeft'), field);
        wait(400);
      }
      // Shift repite su aviso mientras sigue apretada. El par sigue sin contar
      press({ ...META_SHIFT, repeat: true }, field);
      wait(SHIELD_HOLD_MS);
      expect(shielded()).toBe(false);
      expect(onCapture).not.toHaveBeenCalled();
    });

    it('también cuenta como campo un contenteditable, un input y un select', () => {
      for (const make of [
        () => {
          const editor = document.createElement('div');
          editor.setAttribute('contenteditable', 'true');
          const line = document.createElement('p');
          editor.append(line);
          document.body.append(editor);
          return line;
        },
        () => {
          const input = document.createElement('input');
          document.body.append(input);
          return input;
        },
        () => {
          const select = document.createElement('select');
          document.body.append(select);
          return select;
        },
      ]) {
        const { shielded, onCapture, unmount } = setup(MAC);
        const target = make();
        press(META, target);
        press(META_SHIFT, target);
        expect(shielded()).toBe(false);
        press(withMetaShift('t'), target);
        wait(SHIELD_HOLD_MS);
        expect(shielded()).toBe(false);
        expect(onCapture).not.toHaveBeenCalled();
        unmount();
      }
    });

    it('con el foco en un campo, aunque la tecla llegue a otro elemento, la capa también espera', () => {
      const { shielded } = setup(MAC);
      notesField();
      press(META);
      press(META_SHIFT);
      expect(shielded()).toBe(false);
    });

    it('Cmd+Shift y nada más dentro de un campo tapa y pausa al soltar, sin reloj', () => {
      // La tercera tecla se la quedó el sistema. Era una captura. Mientras siguen apretadas no pasa nada
      const { shielded, onCapture } = setup(MAC);
      const field = notesField();
      press(META, field);
      press(META_SHIFT, field);
      wait(SHIELD_CONFIRM_MS * 20);
      expect(shielded()).toBe(false);
      expect(onCapture).not.toHaveBeenCalled();
      release({ key: 'Shift', metaKey: true }, field);
      expect(shielded()).toBe(true);
      expect(onCapture).toHaveBeenCalledTimes(1);
      wait(SHIELD_HOLD_MS);
      expect(shielded()).toBe(false);
    });

    it('dentro de un campo, una tercera tecla que tarda en llegar no tapa ni pausa', () => {
      // Seleccionar texto con Cmd+Shift y la flecha, sin prisa
      const { shielded, onCapture } = setup(MAC);
      const field = notesField();
      press(META, field);
      press(META_SHIFT, field);
      wait(SHIELD_CONFIRM_MS * 4);
      press(withMetaShift('ArrowLeft'), field);
      release({ key: 'Shift', metaKey: true }, field);
      release({ key: 'Meta' }, field);
      wait(SHIELD_HOLD_MS);
      expect(shielded()).toBe(false);
      expect(onCapture).not.toHaveBeenCalled();
    });

    it('un clic con el par en duda no es una captura', () => {
      // Cmd+Shift+clic abre un enlace de los apuntes en otra pestaña
      const { shielded, onCapture } = setup(MAC);
      const field = notesField();
      press(META, field);
      press(META_SHIFT, field);
      fireEvent.pointerDown(field, { metaKey: true, shiftKey: true });
      release({ key: 'Shift', metaKey: true }, field);
      release({ key: 'Meta' }, field);
      wait(SHIELD_HOLD_MS);
      expect(shielded()).toBe(false);
      expect(onCapture).not.toHaveBeenCalled();
    });

    it('dentro de un campo, soltar antes de la espera sin tercera tecla también se da por captura', () => {
      const { shielded, onCapture } = setup(MAC);
      const field = notesField();
      press(META, field);
      press(META_SHIFT, field);
      wait(120);
      release({ key: 'Shift', metaKey: true }, field);
      expect(shielded()).toBe(true);
      expect(onCapture).toHaveBeenCalledTimes(1);
    });

    it('fuera de un campo, Meta+Shift+flecha quita la capa al llegar la flecha y no pausa', () => {
      const { shielded, onCapture } = setup();
      press(META);
      press(META_SHIFT);
      expect(shielded()).toBe(true);
      wait(100);
      press(withMetaShift('ArrowLeft'));
      expect(shielded()).toBe(false);
      wait(SHIELD_CONFIRM_MS * 4);
      release(withMetaShift('ArrowLeft'));
      release({ key: 'Shift', metaKey: true });
      release({ key: 'Meta' });
      wait(SHIELD_HOLD_MS);
      expect(shielded()).toBe(false);
      expect(onCapture).not.toHaveBeenCalled();
    });

    it('después de cancelar, el par no cuenta hasta que se suelta, y luego vuelve a contar', () => {
      const { shielded, onCapture } = setup(MAC);
      press(META);
      press(META_SHIFT);
      press(withMetaShift('z'));
      press({ ...META_SHIFT, repeat: true });
      press({ key: 'Meta', metaKey: true, shiftKey: true });
      wait(SHIELD_HOLD_MS);
      expect(shielded()).toBe(false);
      expect(onCapture).not.toHaveBeenCalled();
      release(withMetaShift('z'));
      release({ key: 'Shift', metaKey: true });
      press(META_SHIFT);
      expect(shielded()).toBe(true);
      wait(SHIELD_CONFIRM_MS);
      expect(onCapture).toHaveBeenCalledTimes(1);
    });

    it('si la tercera tecla llega después de la espera, la capa se quita ya, aunque la pausa ya se pidió', () => {
      const { shielded, onCapture } = setup(MAC);
      press(META);
      press(META_SHIFT);
      wait(SHIELD_CONFIRM_MS + 50);
      expect(onCapture).toHaveBeenCalledTimes(1);
      press(withMetaShift('z'));
      expect(shielded()).toBe(false);
      release({ key: 'Shift', metaKey: true });
      wait(SHIELD_HOLD_MS);
      expect(onCapture).toHaveBeenCalledTimes(1);
    });

    it('una tecla de captura que sí llega a la página tapa y pausa de inmediato, también en un campo', () => {
      for (const third of [withMetaShift('s'), withMetaShift('#', 'Digit3'), withMetaShift('5')]) {
        const { shielded, onCapture, unmount } = setup(MAC);
        const field = notesField();
        press(META, field);
        press(META_SHIFT, field);
        expect(shielded()).toBe(false);
        press(third, field);
        expect(shielded()).toBe(true);
        expect(onCapture).toHaveBeenCalledTimes(1);
        // La espera ya no pide otra pausa
        wait(SHIELD_CONFIRM_MS);
        expect(onCapture).toHaveBeenCalledTimes(1);
        // Y una tecla que no es de captura ya no la quita
        press(withMetaShift('z'), field);
        expect(shielded()).toBe(true);
        unmount();
        field.remove();
      }
    });

    it('soltar una tecla que venía apretada de antes no cancela', () => {
      const { shielded, onCapture } = setup();
      press({ key: 'a' });
      press({ key: 'Meta', metaKey: true });
      press(META_SHIFT);
      release(withMetaShift('A'));
      expect(shielded()).toBe(true);
      wait(SHIELD_CONFIRM_MS);
      expect(onCapture).toHaveBeenCalledTimes(1);
    });

    it('una captura anterior sigue contando su tiempo aunque después llegue un Cmd+Shift+Z', () => {
      const { shielded, onCapture } = setup(MAC);
      release({ key: 'PrintScreen' });
      wait(1000);
      press(META);
      press(META_SHIFT);
      press(withMetaShift('z'));
      expect(shielded()).toBe(true);
      wait(SHIELD_HOLD_MS - 1);
      expect(shielded()).toBe(true);
      wait(1);
      expect(shielded()).toBe(false);
      expect(onCapture).toHaveBeenCalledTimes(1);
    });

    it('Impr Pant y Ctrl+Shift+S tapan y pausan de inmediato también dentro de un campo', () => {
      for (const keys of [{ key: 'PrintScreen' }, { key: 'S', ctrlKey: true, shiftKey: true }]) {
        const { shielded, onCapture, unmount } = setup();
        const field = notesField();
        press(keys, field);
        expect(shielded()).toBe(true);
        expect(onCapture).toHaveBeenCalledTimes(1);
        unmount();
        field.remove();
      }
    });
  });

  describe('pérdida de foco', () => {
    it('sin atajo antes no tapa. Tomar apuntes en otra ventana sigue funcionando', () => {
      const { shielded, onCapture } = setup();
      fireEvent.blur(window);
      wait(60_000);
      fireEvent.focus(window);
      expect(shielded()).toBe(false);
      expect(onCapture).not.toHaveBeenCalled();
    });

    it('justo después del atajo, la capa sigue hasta que la ventana vuelve y unos segundos más', () => {
      const { shielded } = setup();
      release({ key: 'PrintScreen' });
      wait(SHIELD_BLUR_WINDOW_MS - 100);
      fireEvent.blur(window);
      wait(10 * 60_000);
      expect(shielded()).toBe(true);
      fireEvent.focus(window);
      wait(SHIELD_HOLD_MS - 1);
      expect(shielded()).toBe(true);
      wait(1);
      expect(shielded()).toBe(false);
    });

    it('antes de que pase la espera, sin tercera tecla, se da por captura. También dentro de un campo', () => {
      // Win+Shift+S rápido. La S se la queda Windows y el recorte toma el foco enseguida
      const { shielded, onCapture } = setup();
      const field = notesField();
      press(META, field);
      press(META_SHIFT, field);
      expect(shielded()).toBe(false);
      wait(50);
      fireEvent.blur(window);
      // Tapa ya. La pausa espera a ver que la pestaña sigue a la vista
      expect(shielded()).toBe(true);
      expect(onCapture).not.toHaveBeenCalled();
      wait(SHIELD_BLUR_CHECK_MS);
      expect(onCapture).toHaveBeenCalledTimes(1);
      wait(60_000);
      expect(shielded()).toBe(true);
      expect(onCapture).toHaveBeenCalledTimes(1);
      fireEvent.focus(window);
      wait(SHIELD_HOLD_MS);
      expect(shielded()).toBe(false);
    });

    it('si la pestaña quedó escondida fue un atajo del navegador. No pausa y la capa se quita', () => {
      // Cmd+Shift+T o cambiar de pestaña. El navegador se queda con la tercera tecla y esconde la página
      const { shielded, onCapture } = setup(MAC);
      const field = notesField();
      press(META, field);
      press(META_SHIFT, field);
      fireEvent.blur(window);
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      wait(SHIELD_BLUR_CHECK_MS);
      expect(shielded()).toBe(false);
      expect(onCapture).not.toHaveBeenCalled();
      fireEvent.focus(window);
      wait(SHIELD_HOLD_MS);
      expect(shielded()).toBe(false);
      expect(onCapture).not.toHaveBeenCalled();
    });

    it('si el aviso de foco no llega, una tecla o un clic en la página quitan la espera', () => {
      const { shielded } = setup();
      release({ key: 'PrintScreen' });
      fireEvent.blur(window);
      wait(60_000);
      expect(shielded()).toBe(true);
      fireEvent.pointerDown(window);
      wait(SHIELD_HOLD_MS - 1);
      expect(shielded()).toBe(true);
      wait(1);
      expect(shielded()).toBe(false);
    });

    it('con el atajo todavía apretado desde hace rato, también espera a que vuelva', () => {
      const { shielded } = setup();
      press(META);
      press(META_SHIFT);
      wait(SHIELD_BLUR_WINDOW_MS * 4);
      fireEvent.blur(window);
      wait(60_000);
      expect(shielded()).toBe(true);
      fireEvent.focus(window);
      wait(SHIELD_HOLD_MS);
      expect(shielded()).toBe(false);
    });

    it('después de una tercera tecla que canceló, no tapa', () => {
      // Win+Shift+Tab o parecido. La página vio la tercera tecla, no era una captura
      const { shielded, onCapture } = setup();
      press(META);
      press(META_SHIFT);
      press(withMetaShift('Tab'));
      fireEvent.blur(window);
      wait(60_000);
      fireEvent.focus(window);
      wait(SHIELD_HOLD_MS);
      expect(shielded()).toBe(false);
      expect(onCapture).not.toHaveBeenCalled();
      // Al volver, el par cuenta de nuevo
      press(META);
      press(META_SHIFT);
      expect(shielded()).toBe(true);
    });

    it('si llega tarde no alarga la capa', () => {
      const { shielded } = setup();
      release({ key: 'PrintScreen' });
      wait(SHIELD_BLUR_WINDOW_MS + 100);
      fireEvent.blur(window);
      wait(SHIELD_HOLD_MS);
      expect(shielded()).toBe(false);
      // Y volver después no la pone de nuevo
      fireEvent.focus(window);
      expect(shielded()).toBe(false);
    });
  });

  it('una tecla que se queda apretada y repite su aviso no pide la pausa cada vez', () => {
    const { shielded, onCapture } = setup();
    press(META);
    press(META_SHIFT);
    for (let index = 0; index < 20; index += 1) press({ ...META_SHIFT, repeat: true });
    wait(SHIELD_CONFIRM_MS);
    for (let index = 0; index < 20; index += 1) press({ ...META_SHIFT, repeat: true });
    expect(shielded()).toBe(true);
    expect(onCapture).toHaveBeenCalledTimes(1);

    press({ key: 'S', ctrlKey: true, shiftKey: true });
    for (let index = 0; index < 20; index += 1) {
      press({ key: 'S', ctrlKey: true, shiftKey: true, repeat: true });
    }
    expect(onCapture).toHaveBeenCalledTimes(2);
  });

  it('si el sistema se quedó con el keyup, el siguiente clic sin el atajo apretado quita la espera', () => {
    const { shielded } = setup();
    press(META);
    press(META_SHIFT);
    wait(SHIELD_CONFIRM_MS);
    // Un clic con el atajo todavía apretado no cuenta
    fireEvent.pointerDown(window, { metaKey: true, shiftKey: true });
    wait(SHIELD_HOLD_MS * 2);
    expect(shielded()).toBe(true);
    fireEvent.pointerDown(window);
    wait(SHIELD_HOLD_MS - 1);
    expect(shielded()).toBe(true);
    wait(1);
    expect(shielded()).toBe(false);
  });

  it('un aviso de teclado sin tecla no rompe nada', () => {
    // El autorrelleno del navegador manda un keydown que no es de teclado
    const { shielded, onCapture } = setup();
    const errors: string[] = [];
    const onError = (event: ErrorEvent) => {
      errors.push(event.message);
      event.preventDefault();
    };
    window.addEventListener('error', onError);
    window.dispatchEvent(new Event('keydown'));
    window.removeEventListener('error', onError);
    expect(errors).toEqual([]);
    expect(shielded()).toBe(false);
    expect(onCapture).not.toHaveBeenCalled();
  });

  it('no cancela ni detiene las teclas, solo las escucha', () => {
    setup();
    const onPage = vi.fn();
    document.body.addEventListener('keydown', onPage);
    const event = new KeyboardEvent('keydown', {
      key: 'Shift',
      metaKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      document.body.dispatchEvent(event);
    });
    document.body.removeEventListener('keydown', onPage);
    expect(event.defaultPrevented).toBe(false);
    expect(onPage).toHaveBeenCalledTimes(1);
  });

  it('al desmontar deja de escuchar y no deja una pausa pendiente', () => {
    const { onCapture, unmount } = setup();
    press(META);
    press(META_SHIFT);
    unmount();
    wait(SHIELD_CONFIRM_MS);
    press({ key: 'PrintScreen' });
    wait(SHIELD_HOLD_MS);
    expect(onCapture).not.toHaveBeenCalled();
  });
});
