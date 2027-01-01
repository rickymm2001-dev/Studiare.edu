// @vitest-environment jsdom
// Cuándo se suelta el video fijo de la clase en el teléfono. El teclado encoge visualViewport y no la ventana, así que las
// pruebas mueven solo el primero
import { act, cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useVideoPinned } from './useVideoPinned';

/** El video a 390 px de ancho, en 16 a 9 */
const VIDEO = 219;
const viewport = Object.assign(new EventTarget(), { height: 844, scale: 1 });

function setHeight(height: number, scale = 1) {
  act(() => {
    viewport.height = height;
    viewport.scale = scale;
    viewport.dispatchEvent(new Event('resize'));
  });
}

function Probe({ on = true }: { on?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const pinned = useVideoPinned(ref, on);
  return (
    <>
      <div ref={ref} data-testid="video" data-pinned={pinned} />
      <textarea aria-label="Apuntes" />
    </>
  );
}

const pinned = () => screen.getByTestId('video').dataset.pinned === 'true';

beforeEach(() => {
  viewport.height = 844;
  viewport.scale = 1;
  vi.stubGlobal('visualViewport', viewport);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    height: VIDEO,
  } as DOMRect);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.style.fontSize = '';
});

describe('useVideoPinned', () => {
  it('en un teléfono normal sin teclado el video se queda fijo', () => {
    render(<Probe />);
    expect(pinned()).toBe(true);
  });

  it('al abrirse el teclado se suelta, aunque la ventana mida lo mismo, y al cerrarse regresa', () => {
    render(<Probe />);
    const before = window.innerHeight;
    setHeight(500);
    expect(window.innerHeight).toBe(before);
    expect(pinned()).toBe(false);
    setHeight(844);
    expect(pinned()).toBe(true);
  });

  it('con la letra muy grande se suelta antes, porque las barras también crecen', () => {
    render(<Probe />);
    setHeight(560);
    expect(pinned()).toBe(true);
    document.documentElement.style.fontSize = '20px';
    setHeight(560);
    expect(pinned()).toBe(false);
  });

  it('ampliar con dos dedos no cuenta como teclado', () => {
    render(<Probe />);
    setHeight(422, 2);
    expect(pinned()).toBe(true);
  });

  it('mientras se escribe no va y viene cuando el navegador esconde su barra', () => {
    render(<Probe />);
    screen.getByRole('textbox', { name: 'Apuntes' }).focus();
    setHeight(510);
    expect(pinned()).toBe(false);
    setHeight(540);
    expect(pinned()).toBe(false);
    setHeight(700);
    expect(pinned()).toBe(true);
  });

  it('en computadora no mide nada', () => {
    render(<Probe on={false} />);
    setHeight(300);
    expect(pinned()).toBe(true);
  });
});
