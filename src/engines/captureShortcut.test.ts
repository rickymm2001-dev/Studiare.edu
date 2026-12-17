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

describe('captureShortcut', () => {
  it('Impr Pant cuenta sola y con cualquier modificador, como tecla suelta', () => {
    expect(captureShortcut(stroke('PrintScreen'))).toBe('key');
    expect(captureShortcut(stroke('PrintScreen', { altKey: true }))).toBe('key');
    expect(captureShortcut(stroke('PrintScreen', { ctrlKey: true }))).toBe('key');
    expect(captureShortcut(stroke('PrintScreen', { shiftKey: true }))).toBe('key');
  });

  it('Meta con Shift cuenta en cuanto están las dos, sin esperar la tercera tecla', () => {
    // Cmd apretada y llega Shift, o al revés
    expect(captureShortcut(stroke('Shift', { metaKey: true, shiftKey: true }))).toBe('chord');
    expect(captureShortcut(stroke('Meta', { metaKey: true, shiftKey: true }))).toBe('chord');
    // Si la tercera llega a la página, sigue contando. Cmd+Shift+3, 4 y 5 y Win+Shift+S
    for (const key of ['3', '4', '5', 's', 'S', 'r']) {
      expect(captureShortcut(stroke(key, { metaKey: true, shiftKey: true }))).toBe('chord');
    }
    // Con Ctrl además, que en Mac manda la captura al portapapeles
    expect(captureShortcut(stroke('4', { metaKey: true, shiftKey: true, ctrlKey: true }))).toBe(
      'chord',
    );
    // En Mac también
    expect(
      captureShortcut(stroke('Shift', { metaKey: true, shiftKey: true }), { apple: true }),
    ).toBe('chord');
  });

  it('Meta con Alt y Meta con G cuentan en Windows, por la barra de juegos', () => {
    expect(captureShortcut(stroke('Alt', { metaKey: true, altKey: true }))).toBe('chord');
    expect(captureShortcut(stroke('r', { metaKey: true, altKey: true }))).toBe('chord');
    expect(captureShortcut(stroke('PrintScreen', { metaKey: true, altKey: true }))).toBe('chord');
    expect(captureShortcut(stroke('g', { metaKey: true }))).toBe('chord');
    expect(captureShortcut(stroke('G', { metaKey: true }))).toBe('chord');
  });

  it('en Mac, Cmd con Option y Cmd+G no cuentan, porque ahí no capturan nada', () => {
    const apple = { apple: true };
    expect(captureShortcut(stroke('Alt', { metaKey: true, altKey: true }), apple)).toBeNull();
    expect(
      captureShortcut(stroke('ArrowRight', { metaKey: true, altKey: true }), apple),
    ).toBeNull();
    expect(captureShortcut(stroke('g', { metaKey: true }), apple)).toBeNull();
  });

  it('Ctrl+Shift+S cuenta, por la captura web de Edge y de Firefox', () => {
    expect(captureShortcut(stroke('S', { ctrlKey: true, shiftKey: true }))).toBe('chord');
    expect(captureShortcut(stroke('s', { ctrlKey: true, shiftKey: true }))).toBe('chord');
    expect(captureShortcut(stroke('S', { ctrlKey: true, shiftKey: true }), { apple: true })).toBe(
      'chord',
    );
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
    expect(captureShortcut(stroke('Tab', { metaKey: true }))).toBeNull();
    expect(captureShortcut(stroke('Tab', { altKey: true }))).toBeNull();
    expect(captureShortcut(stroke('s', { ctrlKey: true }))).toBeNull();
    expect(captureShortcut(stroke('p', { ctrlKey: true }))).toBeNull();
    expect(captureShortcut(stroke('S', { shiftKey: true }))).toBeNull();
    expect(captureShortcut(stroke('T', { ctrlKey: true, shiftKey: true }))).toBeNull();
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
