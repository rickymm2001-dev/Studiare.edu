import { describe, expect, it } from 'vitest';
import { captureShortcut, type KeyStroke } from './captureShortcut';

const stroke = (key: string, modifiers: Partial<Omit<KeyStroke, 'key'>> = {}): KeyStroke => ({
  key,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...modifiers,
});
const metaShift = { metaKey: true, shiftKey: true };
const metaAlt = { metaKey: true, altKey: true };
const apple = { apple: true };

describe('captureShortcut', () => {
  it('Impr Pant cuenta sola y con cualquier modificador, como tecla suelta', () => {
    expect(captureShortcut(stroke('PrintScreen'))).toBe('key');
    expect(captureShortcut(stroke('PrintScreen', { altKey: true }))).toBe('key');
    expect(captureShortcut(stroke('PrintScreen', { ctrlKey: true }))).toBe('key');
    expect(captureShortcut(stroke('PrintScreen', { shiftKey: true }))).toBe('key');
    expect(captureShortcut(stroke('PrintScreen', { metaKey: true }))).toBe('key');
  });

  it('Meta con Shift, sin tercera tecla, queda en duda', () => {
    // Cmd apretada y llega Shift, o al revés
    expect(captureShortcut(stroke('Shift', metaShift))).toBe('pending');
    expect(captureShortcut(stroke('Meta', metaShift))).toBe('pending');
    expect(captureShortcut(stroke('Control', { ...metaShift, ctrlKey: true }))).toBe('pending');
    expect(captureShortcut(stroke('Shift', metaShift), apple)).toBe('pending');
    // Un evento sin tecla, por ejemplo un clic con las dos apretadas
    expect(captureShortcut(stroke('', metaShift))).toBe('pending');
  });

  it('Meta con Shift y una tecla de captura que sí llega a la página es un atajo completo', () => {
    // Cmd+Shift+3, 4, 5 y 6, Win+Shift+S y Win+Shift+R
    for (const key of ['3', '4', '5', '6', 's', 'S', 'r', 'R', 'PrintScreen']) {
      expect(captureShortcut(stroke(key, metaShift))).toBe('chord');
      expect(captureShortcut(stroke(key, metaShift), apple)).toBe('chord');
    }
    // Con Shift el número llega como símbolo. Cuenta por la posición de la tecla
    expect(captureShortcut(stroke('#', { ...metaShift, code: 'Digit3' }))).toBe('chord');
    expect(captureShortcut(stroke('$', { ...metaShift, code: 'Digit4' }), apple)).toBe('chord');
    // Con Ctrl además, que en Mac manda la captura al portapapeles
    expect(captureShortcut(stroke('4', { ...metaShift, ctrlKey: true }))).toBe('chord');
  });

  it('Meta con Shift y una tecla que no es de captura cancela. No era una captura', () => {
    // Rehacer, reabrir pestaña, seleccionar texto, ventana nueva de incógnito
    for (const key of ['z', 'Z', 't', 'T', 'n', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'Tab', '7']) {
      expect(captureShortcut(stroke(key, metaShift))).toBe('cancel');
      expect(captureShortcut(stroke(key, metaShift), apple)).toBe('cancel');
    }
    expect(captureShortcut(stroke('&', { ...metaShift, code: 'Digit7' }))).toBe('cancel');
    // Cmd+Shift+G en Mac es buscar el anterior
    expect(captureShortcut(stroke('g', metaShift), apple)).toBe('cancel');
  });

  it('Meta con Alt queda en duda en Windows, por la barra de juegos, y se confirma o se cancela igual', () => {
    expect(captureShortcut(stroke('Alt', metaAlt))).toBe('pending');
    expect(captureShortcut(stroke('Meta', metaAlt))).toBe('pending');
    expect(captureShortcut(stroke('r', metaAlt))).toBe('chord');
    expect(captureShortcut(stroke('g', metaAlt))).toBe('chord');
    expect(captureShortcut(stroke('PrintScreen', metaAlt))).toBe('chord');
    expect(captureShortcut(stroke('ArrowLeft', metaAlt))).toBe('cancel');
    expect(captureShortcut(stroke('k', metaAlt))).toBe('cancel');
  });

  it('Meta con G cuenta en Windows, con o sin Shift', () => {
    expect(captureShortcut(stroke('g', { metaKey: true }))).toBe('chord');
    expect(captureShortcut(stroke('G', { metaKey: true }))).toBe('chord');
    expect(captureShortcut(stroke('G', metaShift))).toBe('chord');
  });

  it('en Mac, Cmd con Option y Cmd+G no cuentan, porque ahí no capturan nada', () => {
    expect(captureShortcut(stroke('Alt', metaAlt), apple)).toBeNull();
    expect(captureShortcut(stroke('ArrowRight', metaAlt), apple)).toBeNull();
    expect(captureShortcut(stroke('r', metaAlt), apple)).toBeNull();
    expect(captureShortcut(stroke('g', { metaKey: true }), apple)).toBeNull();
  });

  it('Ctrl+Shift+S cuenta, por la captura web de Edge y de Firefox', () => {
    expect(captureShortcut(stroke('S', { ctrlKey: true, shiftKey: true }))).toBe('chord');
    expect(captureShortcut(stroke('s', { ctrlKey: true, shiftKey: true }))).toBe('chord');
    expect(captureShortcut(stroke('S', { ctrlKey: true, shiftKey: true }), apple)).toBe('chord');
  });

  it('los modificadores solos no cuentan', () => {
    expect(captureShortcut(stroke('Meta', { metaKey: true }))).toBeNull();
    expect(captureShortcut(stroke('Control', { ctrlKey: true }))).toBeNull();
    expect(captureShortcut(stroke('Shift', { shiftKey: true }))).toBeNull();
    expect(captureShortcut(stroke('Alt', { altKey: true }))).toBeNull();
    expect(captureShortcut(stroke('Shift', { ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(captureShortcut(stroke('Alt', { ctrlKey: true, altKey: true }))).toBeNull();
  });

  it('los atajos de todos los días no cuentan', () => {
    expect(captureShortcut(stroke('c', { metaKey: true }))).toBeNull();
    expect(captureShortcut(stroke('v', { metaKey: true }))).toBeNull();
    expect(captureShortcut(stroke('z', { metaKey: true }))).toBeNull();
    expect(captureShortcut(stroke('Tab', { metaKey: true }))).toBeNull();
    expect(captureShortcut(stroke('Tab', { altKey: true }))).toBeNull();
    expect(captureShortcut(stroke('s', { ctrlKey: true }))).toBeNull();
    expect(captureShortcut(stroke('p', { ctrlKey: true }))).toBeNull();
    expect(captureShortcut(stroke('S', { shiftKey: true }))).toBeNull();
    expect(captureShortcut(stroke('3', { shiftKey: true, code: 'Digit3' }))).toBeNull();
    expect(captureShortcut(stroke('T', { ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(captureShortcut(stroke('Z', { ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(captureShortcut(stroke('a'))).toBeNull();
    expect(captureShortcut(stroke(' '))).toBeNull();
    // AltGr en Windows llega como Ctrl con Alt
    expect(
      captureShortcut(stroke('S', { ctrlKey: true, altKey: true, shiftKey: true })),
    ).toBeNull();
  });

  it('al soltar Meta ya no cuenta, aunque la tecla del evento sea Meta', () => {
    expect(captureShortcut(stroke('Meta', { shiftKey: true }))).toBeNull();
    expect(captureShortcut(stroke('Meta', { altKey: true }))).toBeNull();
  });
});
