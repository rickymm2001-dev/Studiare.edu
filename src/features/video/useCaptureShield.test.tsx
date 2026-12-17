// @vitest-environment jsdom
import { act, cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHIELD_BLUR_WINDOW_MS, SHIELD_HOLD_MS, useCaptureShield } from './useCaptureShield';

const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';

const press = (init: KeyboardEventInit) => {
  fireEvent.keyDown(window, init);
};
const release = (init: KeyboardEventInit) => {
  fireEvent.keyUp(window, init);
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

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useCaptureShield', () => {
  it('empieza sin tapar', () => {
    const { shielded, onCapture } = setup();
    expect(shielded()).toBe(false);
    expect(onCapture).not.toHaveBeenCalled();
  });

  it('Meta con Shift tapa en cuanto están las dos teclas y avisa para pausar', () => {
    const { shielded, onCapture } = setup();
    press({ key: 'Meta', metaKey: true });
    expect(shielded()).toBe(false);
    press({ key: 'Shift', metaKey: true, shiftKey: true });
    expect(shielded()).toBe(true);
    expect(onCapture).toHaveBeenCalledTimes(1);
  });

  it('mientras el atajo sigue apretado la capa no se quita, y al soltar dura unos segundos más', () => {
    const { shielded } = setup();
    press({ key: 'Meta', metaKey: true });
    press({ key: 'Shift', metaKey: true, shiftKey: true });
    wait(SHIELD_HOLD_MS * 5);
    expect(shielded()).toBe(true);
    release({ key: 'Shift', metaKey: true });
    wait(SHIELD_HOLD_MS - 1);
    expect(shielded()).toBe(true);
    wait(1);
    expect(shielded()).toBe(false);
  });

  it('Impr Pant tapa aunque solo llegue el keyup, y se quita sola', () => {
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

  it('Win+Alt, Win+G y Ctrl+Shift+S tapan en Windows', () => {
    for (const keys of [
      { key: 'Alt', metaKey: true, altKey: true },
      { key: 'g', metaKey: true },
      { key: 'S', ctrlKey: true, shiftKey: true },
    ]) {
      const { shielded, unmount } = setup();
      press(keys);
      expect(shielded()).toBe(true);
      unmount();
    }
  });

  it('en Mac, Cmd+G y Cmd+Option no tapan, y Cmd+Shift sí', () => {
    const { shielded } = setup(MAC);
    press({ key: 'Meta', metaKey: true });
    press({ key: 'g', metaKey: true });
    press({ key: 'Alt', metaKey: true, altKey: true });
    expect(shielded()).toBe(false);
    release({ key: 'Alt', metaKey: true });
    press({ key: 'Shift', metaKey: true, shiftKey: true });
    expect(shielded()).toBe(true);
  });

  it('Cmd o Ctrl solos, Cmd+C, Cmd+Tab y Ctrl+P no tapan', () => {
    const { shielded, onCapture } = setup();
    press({ key: 'Meta', metaKey: true });
    release({ key: 'Meta' });
    press({ key: 'Control', ctrlKey: true });
    release({ key: 'Control' });
    press({ key: 'Meta', metaKey: true });
    press({ key: 'c', metaKey: true });
    press({ key: 'Tab', metaKey: true });
    release({ key: 'Meta' });
    press({ key: 'p', ctrlKey: true });
    press({ key: 'Shift', shiftKey: true });
    press({ key: 'A', shiftKey: true });
    expect(shielded()).toBe(false);
    expect(onCapture).not.toHaveBeenCalled();
  });

  it('perder el foco sin atajo antes no tapa. Tomar apuntes en otra ventana sigue funcionando', () => {
    const { shielded, onCapture } = setup();
    fireEvent.blur(window);
    wait(60_000);
    fireEvent.focus(window);
    expect(shielded()).toBe(false);
    expect(onCapture).not.toHaveBeenCalled();
  });

  it('si la ventana pierde el foco justo después del atajo, la capa sigue hasta que vuelve y unos segundos más', () => {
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

  it('si el foco se pierde con el atajo todavía apretado, también espera a que vuelva', () => {
    const { shielded } = setup();
    // Win+Shift apretadas un buen rato y luego la S, que se la queda Windows y abre el recorte
    press({ key: 'Meta', metaKey: true });
    press({ key: 'Shift', metaKey: true, shiftKey: true });
    wait(SHIELD_BLUR_WINDOW_MS * 4);
    fireEvent.blur(window);
    wait(60_000);
    expect(shielded()).toBe(true);
    fireEvent.focus(window);
    wait(SHIELD_HOLD_MS);
    expect(shielded()).toBe(false);
  });

  it('una pérdida de foco que llega tarde no alarga la capa', () => {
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

  it('una tecla que se queda apretada y repite su aviso no pide la pausa cada vez', () => {
    const { shielded, onCapture } = setup();
    press({ key: 'Meta', metaKey: true });
    press({ key: 'Shift', metaKey: true, shiftKey: true });
    for (let index = 0; index < 20; index += 1) {
      press({ key: 'Shift', metaKey: true, shiftKey: true, repeat: true });
    }
    expect(shielded()).toBe(true);
    expect(onCapture).toHaveBeenCalledTimes(1);
  });

  it('si el sistema se quedó con el keyup, el siguiente clic sin el atajo apretado quita la espera', () => {
    const { shielded } = setup();
    press({ key: 'Meta', metaKey: true });
    press({ key: 'Shift', metaKey: true, shiftKey: true });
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

  it('al desmontar deja de escuchar', () => {
    const { onCapture, unmount } = setup();
    unmount();
    press({ key: 'PrintScreen' });
    wait(SHIELD_HOLD_MS);
    expect(onCapture).not.toHaveBeenCalled();
  });
});
