// @vitest-environment jsdom
// Piezas comunes de Administración. La confirmación toma el foco al abrirse y lo devuelve al cerrarse, y la tarjeta no
// repite el título del panel donde vive
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { ConfirmPanel, Panel } from './CourseAdminShared';

afterEach(cleanup);

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
      >
        Quitar
      </button>
      {open ? (
        <ConfirmPanel
          title="Quitar este acceso"
          body="Se quita."
          confirmLabel="Sí, quitar"
          busy={false}
          onConfirm={() => {
            setOpen(false);
          }}
          onCancel={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

describe('ConfirmPanel', () => {
  it('toma el foco al abrirse y lo devuelve al botón que la abrió al cancelar', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Quitar' });
    await user.click(opener);
    expect(screen.getByRole('alertdialog')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('Escape también devuelve el foco', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Quitar' });
    await user.click(opener);
    await user.keyboard('{Escape}');
    expect(opener).toHaveFocus();
  });
});

describe('Panel', () => {
  it('suelta lleva su título como h2 y da nombre a la región', () => {
    render(
      <Panel title="Compras" description="Lo que se ha vendido">
        <p>Contenido de prueba</p>
      </Panel>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Compras' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Compras' })).toHaveTextContent(
      'Lo que se ha vendido',
    );
  });

  it('dentro de un panel con otro título baja a h3', () => {
    render(
      <CardNestingContext value={{ title: 'Ventas', visit: 1 }}>
        <Panel title="Compras">
          <p>Contenido de prueba</p>
        </Panel>
      </CardNestingContext>,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Compras' })).toBeInTheDocument();
  });

  it('dentro de un panel con su mismo título no lo repite, pero la región conserva el nombre', () => {
    render(
      <CardNestingContext value={{ title: 'Avisos', visit: 1 }}>
        <Panel title="Avisos" description="Lo que conviene revisar">
          <p>Contenido de prueba</p>
        </Panel>
      </CardNestingContext>,
    );
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Avisos' })).toHaveTextContent(
      'Lo que conviene revisar',
    );
  });
});
