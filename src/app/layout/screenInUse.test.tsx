// @vitest-environment jsdom
// Si la persona ya empezó a usar la pantalla abierta (nuevo-banderas-primera-visita). Escribir, elegir o tocar un control
// cuenta, también en un diálogo fuera del contenido. Leer, tocar texto o desplazarse con el teclado o con el dedo no,
// aunque el dedo empiece sobre un botón. Vuelve a cero al cambiar de pantalla. Usarla no vuelve a pintar nada, así que
// cada prueba lee el estado al volver a pintar, como el marco cuando llega la copia de banderas o cambia la pantalla
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Profiler, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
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

/** Pinta la sonda y devuelve cómo volver a pintarla, en la misma dirección o en otra, para leer lo que ve */
function renderProbe(pathname: string) {
  const { rerender } = render(<Probe pathname={pathname} />);
  return (next = pathname) => {
    rerender(<Probe pathname={next} />);
    return state();
  };
}

/** Deja correr lo que el navegador agende después del evento, como los pasos de Radix */
async function afterTheEvent() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

describe('pantalla en uso', () => {
  it('leer, tocar texto o desplazarse con el teclado no cuenta', async () => {
    const repaint = renderProbe('/cursos');
    expect(state()).toHaveTextContent('sin usar');
    await userEvent.click(screen.getByText('Un párrafo para leer'));
    fireEvent.keyDown(document.body, { key: 'PageDown' });
    expect(repaint()).toHaveTextContent('sin usar');
  });

  it('desplazarse con el dedo desde un botón no cuenta, y tocarlo sí, con su clic', () => {
    const repaint = renderProbe('/cursos');
    const card = screen.getByRole('radio', { name: 'Tarjeta' });
    // El navegador da pointerdown con el dedo sobre el botón y cancela el gesto al ver que es desplazarse, sin clic
    fireEvent.pointerDown(card, { pointerType: 'touch' });
    fireEvent.pointerCancel(card, { pointerType: 'touch' });
    expect(repaint()).toHaveTextContent('sin usar');
    fireEvent.pointerDown(card, { pointerType: 'touch' });
    fireEvent.pointerUp(card, { pointerType: 'touch' });
    fireEvent.click(card);
    expect(repaint()).toHaveTextContent('en uso');
  });

  it('pasar con Tab por un botón no cuenta', () => {
    const repaint = renderProbe('/cursos');
    const card = screen.getByRole('radio', { name: 'Tarjeta' });
    card.focus();
    fireEvent.keyDown(card, { key: 'Tab' });
    fireEvent.keyDown(card, { key: 'Shift' });
    expect(repaint()).toHaveTextContent('sin usar');
  });

  it('escribir en un campo cuenta, y vuelve a cero al cambiar de pantalla', async () => {
    const repaint = renderProbe('/carrito');
    await userEvent.type(screen.getByLabelText('Cupón'), 'BIENVENIDA');
    expect(repaint()).toHaveTextContent('en uso');
    expect(repaint('/cursos')).toHaveTextContent('sin usar');
    // Volver a una pantalla que ya se usó es otra visita, que empieza sin usar
    expect(repaint('/carrito')).toHaveTextContent('sin usar');
  });

  it('elegir una opción que no es un campo nativo también cuenta', async () => {
    const repaint = renderProbe('/pago');
    await userEvent.click(screen.getByRole('radio', { name: 'Tarjeta' }));
    expect(repaint()).toHaveTextContent('en uso');
  });

  it('escribir en un diálogo de la pantalla, fuera del contenido, también cuenta', () => {
    const repaint = renderProbe('/resena');
    fireEvent.input(screen.getByRole('textbox', { name: 'Comentario' }), {
      target: { value: 'Muy clara' },
    });
    expect(repaint()).toHaveTextContent('en uso');
  });

  it('usarla no vuelve a pintar a quien lo lee, ni a mitad del evento ni después', async () => {
    // Pintar se metía entre los pasos de un evento. El de la flecha en un grupo de Radix, que elige la opción en un paso
    // aparte, o el de escribir en un campo controlado (la prueba de abajo)
    let commits = 0;
    const { rerender } = render(
      <Profiler
        id="sonda"
        onRender={() => {
          commits += 1;
        }}
      >
        <Probe pathname="/pago" />
      </Profiler>,
    );
    const mounted = commits;
    const card = screen.getByRole('radio', { name: 'Tarjeta' });
    card.focus();
    fireEvent.keyDown(card, { key: 'ArrowDown' });
    await userEvent.type(screen.getByLabelText('Cupón'), 'BIENVENIDA');
    await afterTheEvent();
    expect(commits).toBe(mounted);
    // El siguiente pintado, por otra razón, ya lo ve
    rerender(
      <Profiler id="sonda" onRender={() => undefined}>
        <Probe pathname="/pago" />
      </Profiler>,
    );
    expect(state()).toHaveTextContent('en uso');
  });
});

/** Un campo controlado que se vuelve a pintar cada vez que se pinta quien usa el gancho, como el código del segundo
 * factor dentro de la compuerta de acceso del marco */
function CodeField() {
  const [code, setCode] = useState('');
  return (
    <>
      <input
        aria-label="Código"
        value={code}
        onChange={(event) => {
          setCode(event.target.value);
        }}
      />
      <output aria-label="código guardado">{code}</output>
    </>
  );
}

function Shell({ pathname }: { pathname: string }) {
  const inUse = useScreenInUse(pathname);
  return (
    <main>
      <output aria-label="estado">{inUse ? 'en uso' : 'sin usar'}</output>
      <CodeField />
    </main>
  );
}

/**
 * Escribe como el navegador, fuera de act. El navegador vacía las microtareas entre un oyente y otro de un evento que
 * reparte él, así que lo que se le pide a React desde la captura de document se pinta antes de que React atienda el
 * evento en su raíz. Aquí flushSync hace ese mismo vaciado entre los dos oyentes
 */
function typeLikeTheBrowser(field: HTMLInputElement, value: string) {
  const checkpoint = () => {
    flushSync(() => undefined);
  };
  const scope = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const actEnvironment = scope.IS_REACT_ACT_ENVIRONMENT;
  scope.IS_REACT_ACT_ENVIRONMENT = false;
  document.body.addEventListener('input', checkpoint, true);
  try {
    // El valor cambia antes del evento, sin pasar por React
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  } finally {
    document.body.removeEventListener('input', checkpoint, true);
    scope.IS_REACT_ACT_ENVIRONMENT = actEnvironment;
  }
}

describe('lo que se escribe al empezar a usar la pantalla', () => {
  it('llega al formulario aunque lo primero sea escribir, sin tocar antes el campo', () => {
    // Como el autollenado del navegador, el código que propone el teléfono o Playwright con fill, que solo dan input
    const { rerender } = render(<Shell pathname="/segundo-factor" />);
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Código' });
    typeLikeTheBrowser(field, '000000');
    expect(field).toHaveValue('000000');
    expect(screen.getByRole('status', { name: 'código guardado' })).toHaveTextContent('000000');
    // Y la pantalla queda en uso
    rerender(<Shell pathname="/segundo-factor" />);
    expect(state()).toHaveTextContent('en uso');
  });
});
