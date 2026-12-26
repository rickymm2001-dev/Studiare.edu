// @vitest-environment jsdom
// Si la persona ya empezó a usar la pantalla abierta (nuevo-banderas-primera-visita). Escribir, elegir o tocar un control
// cuenta, también en un diálogo fuera del contenido. Leer, tocar texto o desplazarse con el teclado o con el dedo no,
// aunque el dedo empiece sobre un botón. Vuelve a cero al cambiar de pantalla
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useScreenInUse } from './screenInUse';

afterEach(() => {
  cleanup();
});

function Probe({ pathname }: { pathname: string }) {
  const inUse = useScreenInUse(pathname);
  return (
    <main>
      <output aria-label="estado">{inUse ? 'en uso' : 'sin usar'}</output>
      <p>Un párrafo para leer</p>
      <label>
        Cupón
        <input />
      </label>
      <div role="radiogroup" aria-label="Forma de pago">
        <button type="button" role="radio" aria-checked="false">
          Tarjeta
        </button>
      </div>
      {createPortal(
        <div role="dialog" aria-label="Diálogo">
          <textarea aria-label="Comentario" />
        </div>,
        document.body,
      )}
    </main>
  );
}

const state = () => screen.getByRole('status', { name: 'estado' });

describe('pantalla en uso', () => {
  it('leer, tocar texto o desplazarse con el teclado no cuenta', async () => {
    render(<Probe pathname="/cursos" />);
    expect(state()).toHaveTextContent('sin usar');
    await userEvent.click(screen.getByText('Un párrafo para leer'));
    fireEvent.keyDown(document.body, { key: 'PageDown' });
    expect(state()).toHaveTextContent('sin usar');
  });

  it('desplazarse con el dedo desde un botón no cuenta, y tocarlo sí, con su clic', () => {
    render(<Probe pathname="/cursos" />);
    const card = screen.getByRole('radio', { name: 'Tarjeta' });
    // El navegador da pointerdown con el dedo sobre el botón y cancela el gesto al ver que es desplazarse, sin clic
    fireEvent.pointerDown(card, { pointerType: 'touch' });
    fireEvent.pointerCancel(card, { pointerType: 'touch' });
    expect(state()).toHaveTextContent('sin usar');
    fireEvent.pointerDown(card, { pointerType: 'touch' });
    fireEvent.pointerUp(card, { pointerType: 'touch' });
    fireEvent.click(card);
    expect(state()).toHaveTextContent('en uso');
  });

  it('pasar con Tab por un botón no cuenta', () => {
    render(<Probe pathname="/cursos" />);
    const card = screen.getByRole('radio', { name: 'Tarjeta' });
    card.focus();
    fireEvent.keyDown(card, { key: 'Tab' });
    fireEvent.keyDown(card, { key: 'Shift' });
    expect(state()).toHaveTextContent('sin usar');
  });

  it('escribir en un campo cuenta, y vuelve a cero al cambiar de pantalla', async () => {
    const { rerender } = render(<Probe pathname="/carrito" />);
    await userEvent.type(screen.getByLabelText('Cupón'), 'BIENVENIDA');
    expect(state()).toHaveTextContent('en uso');
    rerender(<Probe pathname="/cursos" />);
    expect(state()).toHaveTextContent('sin usar');
  });

  it('elegir una opción que no es un campo nativo también cuenta', async () => {
    render(<Probe pathname="/pago" />);
    await userEvent.click(screen.getByRole('radio', { name: 'Tarjeta' }));
    expect(state()).toHaveTextContent('en uso');
  });

  it('escribir en un diálogo de la pantalla, fuera del contenido, también cuenta', () => {
    render(<Probe pathname="/resena" />);
    fireEvent.input(screen.getByRole('textbox', { name: 'Comentario' }), {
      target: { value: 'Muy clara' },
    });
    expect(state()).toHaveTextContent('en uso');
  });
});
