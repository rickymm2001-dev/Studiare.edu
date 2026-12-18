// @vitest-environment jsdom
// El botón de mostrar contraseña. Es un interruptor accesible, no manda la forma y no le quita al campo lo que leen
// los gestores de contraseñas
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { accessLaneText } from '@/i18n/lanes/access';
import { PasswordField } from './password-field';

const text = accessLaneText.password;

afterEach(cleanup);

function Form({ onSubmit = () => undefined }: { onSubmit?: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  return (
    <form
      aria-label="Prueba"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <PasswordField
        label="Contraseña actual"
        autoComplete="current-password"
        value={current}
        onChange={(event) => {
          setCurrent(event.target.value);
        }}
      />
      <PasswordField
        label="Contraseña nueva"
        hint="De 10 caracteres o más"
        error="Combina letras y números."
        autoComplete="new-password"
        value={next}
        onChange={(event) => {
          setNext(event.target.value);
        }}
      />
      <button type="submit">Guardar</button>
    </form>
  );
}

describe('PasswordField', () => {
  it('nace oculto, con su etiqueta, y conserva el autocomplete que leen los gestores de contraseñas', () => {
    render(<Form />);
    const current = screen.getByLabelText('Contraseña actual');
    const next = screen.getByLabelText('Contraseña nueva');
    expect(current).toHaveAttribute('type', 'password');
    expect(current).toHaveAttribute('autocomplete', 'current-password');
    expect(next).toHaveAttribute('type', 'password');
    expect(next).toHaveAttribute('autocomplete', 'new-password');
    // La ayuda y el error siguen ligados al campo
    expect(next).toHaveAccessibleDescription('De 10 caracteres o más Combina letras y números.');
    expect(next).toBeInvalid();
  });

  it('el botón muestra y vuelve a ocultar lo escrito sin perderlo ni cambiar el autocomplete', async () => {
    const user = userEvent.setup();
    render(<Form />);
    const field = screen.getByLabelText('Contraseña actual');
    await user.type(field, 'clave-larga-1');
    const [toggle] = screen.getAllByRole('button', { name: text.show });
    if (!toggle) throw new Error('Falta el botón de mostrar');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(toggle).toHaveAttribute('type', 'button');
    expect(toggle).toHaveAttribute('aria-controls', field.id);

    await user.click(toggle);
    expect(field).toHaveAttribute('type', 'text');
    expect(field).toHaveValue('clave-larga-1');
    expect(field).toHaveAttribute('autocomplete', 'current-password');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    // El nombre del botón no cambia. El estado lo dice aria-pressed
    expect(toggle).toHaveAccessibleName(text.show);

    await user.click(toggle);
    expect(field).toHaveAttribute('type', 'password');
    expect(field).toHaveValue('clave-larga-1');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
  });

  it('cada botón dice de qué campo es y solo muestra el suyo', async () => {
    const user = userEvent.setup();
    render(<Form />);
    const toggles = screen.getAllByRole('button', { name: text.show });
    expect(toggles).toHaveLength(2);
    expect(toggles[0]).toHaveAccessibleDescription('Contraseña actual');
    expect(toggles[1]).toHaveAccessibleDescription('Contraseña nueva');
    const second = toggles[1];
    if (!second) throw new Error('Falta el segundo botón');
    await user.click(second);
    expect(screen.getByLabelText('Contraseña actual')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Contraseña nueva')).toHaveAttribute('type', 'text');
  });

  it('el botón no manda la forma, y al enviarla el campo vuelve a ocultarse', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<Form onSubmit={onSubmit} />);
    const field = screen.getByLabelText('Contraseña actual');
    const [toggle] = screen.getAllByRole('button', { name: text.show });
    if (!toggle) throw new Error('Falta el botón de mostrar');
    await user.click(toggle);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(field).toHaveAttribute('type', 'text');

    fireEvent.submit(screen.getByRole('form', { name: 'Prueba' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(field).toHaveAttribute('type', 'password');
  });
});
