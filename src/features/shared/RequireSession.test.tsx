// @vitest-environment jsdom
// El aviso sin sesión de las pantallas del alumno (Estudio, Progreso, Calendario y Configuración). En pregrado no
// habla de perfiles guardados en el dispositivo ni de la bienvenida, que son del ENARM. Invita a entrar a la cuenta y
// regresa a la misma pantalla
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { SCREENS } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import { DataProvider } from '@/data/DataProvider';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { RequireSession } from './RequireSession';

afterEach(() => {
  cleanup();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

function Arrived() {
  const state = useLocation().state as { from?: string } | null;
  return <p>Regresa a {state?.from}</p>;
}

function renderSignedOut(entry: string) {
  usePreferences.setState({ sessionUserId: null, database: 'real' });
  return render(
    <DataProvider kind="real">
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route
            path={SCREENS.calendar.path}
            element={
              <RequireSession screen="calendar">{() => <p>Calendario abierto</p>}</RequireSession>
            }
          />
          <Route path={accessLaneText.paths.signIn} element={<Arrived />} />
          <Route path={SCREENS.onboarding.path} element={<p>Bienvenida</p>} />
        </Routes>
      </MemoryRouter>
    </DataProvider>,
  );
}

describe.runIf(isPregradoBuild())('aviso sin sesión en pregrado', () => {
  it('dice Entra a tu cuenta para continuar, sin perfiles del dispositivo ni bienvenida', async () => {
    renderSignedOut(SCREENS.calendar.path);
    expect(
      await screen.findByRole('heading', { name: 'Entra a tu cuenta para continuar' }),
    ).toBeVisible();
    expect(t.session.signedOutTitle).toBe('Entra a tu cuenta para continuar');
    // La pantalla conserva su título, para que nunca falte el h1
    expect(screen.getByRole('heading', { level: 1, name: t.screens.calendar.title })).toBeVisible();
    expect(screen.queryByText('Calendario abierto')).toBeNull();
    expect(document.body.textContent).not.toMatch(/perfil|bienvenida|solo en este dispositivo/i);
  });

  it('Entrar lleva a la pantalla de acceso y regresa a la misma pantalla, con lo que traía la dirección', async () => {
    renderSignedOut(`${SCREENS.calendar.path}?mes=2027-01`);
    const link = await screen.findByRole('link', { name: 'Entrar' });
    expect(link).toHaveAttribute('href', accessLaneText.paths.signIn);
    fireEvent.click(link);
    expect(await screen.findByText(`Regresa a ${SCREENS.calendar.path}?mes=2027-01`)).toBeVisible();
  });
});
