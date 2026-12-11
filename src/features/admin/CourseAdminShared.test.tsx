// @vitest-environment jsdom
// Piezas comunes del panel de cursos. La confirmación toma el foco al abrirse y lo devuelve al cerrarse
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfirmPanel } from './CourseAdminShared';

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
