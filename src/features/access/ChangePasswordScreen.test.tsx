// @vitest-environment jsdom
// Cambiar contraseña. Quien no recuerda la actual, o entró con Google y nunca eligió una, tiene una salida a la vista
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { accessLaneText } from '@/i18n/lanes/access';
import { ChangePasswordScreen } from './ChangePasswordScreen';

const text = accessLaneText;

const linkedWith = (provider: string) =>
  ({
    status: 'linked',
    identity: { authId: 'a', email: 'alumna@prueba.test', role: 'student', provider },
  }) as unknown as ReturnType<typeof useCloud.getState>['state'];

/** La pantalla de Recuperar, simulada. Dice con qué correo llegó el alumno */
function Landed() {
  const location = useLocation();
  const state = location.state as { email?: string } | null;
  return <p>Recuperar para {state?.email ?? 'nadie'}</p>;
}

function open() {
  render(
    <MemoryRouter initialEntries={[text.paths.changePassword]}>
      <Routes>
        <Route path={text.paths.changePassword} element={<ChangePasswordScreen />} />
        <Route path={text.paths.forgot} element={<Landed />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  useCloud.setState({ state: { status: 'off' } });
});

describe('Cambiar contraseña', () => {
  it('junto a la contraseña actual hay una salida para quien no la recuerda, con su correo ya puesto', async () => {
    useCloud.setState({ state: linkedWith('email') });
    open();
    expect(screen.getByLabelText(text.changePassword.current)).toBeVisible();
    const link = screen.getByRole('link', { name: text.changePassword.forgotCurrent });
    expect(link).toHaveAttribute('href', text.paths.forgot);
    // Con contraseña propia no se habla de Google
    expect(screen.queryByRole('note')).toBeNull();
    await userEvent.setup().click(link);
    expect(screen.getByText('Recuperar para alumna@prueba.test')).toBeVisible();
  });

  it('a quien creó su cuenta con Google se le dice de entrada cómo elegir una contraseña', async () => {
    useCloud.setState({ state: linkedWith('google') });
    open();
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent(text.changePassword.googleNote);
    // El formulario sigue ahí, por si ya eligió una contraseña antes
    expect(screen.getByLabelText(text.changePassword.current)).toBeVisible();
    await userEvent
      .setup()
      .click(screen.getByRole('link', { name: text.changePassword.googleRecover }));
    expect(screen.getByText('Recuperar para alumna@prueba.test')).toBeVisible();
  });

  it('sin sesión invita a entrar y no ofrece recuperar desde aquí', () => {
    open();
    expect(screen.getByText(text.changePassword.signedOut)).toBeVisible();
    expect(screen.queryByRole('link', { name: text.changePassword.forgotCurrent })).toBeNull();
  });

  it('los textos nuevos van sin dos puntos ni signos de admiración', () => {
    for (const value of [
      text.changePassword.forgotCurrent,
      text.changePassword.googleNote,
      text.changePassword.googleRecover,
    ]) {
      expect(value).not.toMatch(/[:!¡]/);
    }
  });
});
