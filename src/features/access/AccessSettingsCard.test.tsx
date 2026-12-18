// @vitest-environment jsdom
// La tarjeta de acceso en Configuración (A1). Solo con la nube conectada y solo en la construcción de pregrado
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { accessLaneText } from '@/i18n/lanes/access';

const audience = vi.hoisted(() => ({ pregrado: true }));
vi.mock('@/config/audience', () => ({ isPregradoBuild: () => audience.pregrado }));
const flags = vi.hoisted(() => ({ emailChange: false }));
vi.mock('@/config/featureFlags', () => ({
  isFeatureEnabled: (name: string) => name === 'accountEmailChange' && flags.emailChange,
}));

import { AccessSettingsCard } from './AccessSettingsCard';

const linkedWith = (provider: string) =>
  ({
    status: 'linked',
    identity: { authId: 'a', email: 'ana@x.mx', role: 'student', provider },
  }) as unknown as ReturnType<typeof useCloud.getState>['state'];
const linked = linkedWith('email');

function show() {
  render(
    <MemoryRouter>
      <AccessSettingsCard />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  audience.pregrado = true;
  flags.emailChange = false;
  useCloud.setState({ state: { status: 'off' } });
});

describe('AccessSettingsCard', () => {
  it('en pregrado con sesión muestra Cambiar contraseña y Dispositivos', () => {
    useCloud.setState({ state: linked });
    show();
    expect(
      screen.getByRole('link', { name: accessLaneText.settings.changePassword }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: accessLaneText.settings.devices })).toBeVisible();
  });
  it('Cambiar correo solo sale con su bandera prendida, y nunca en una cuenta de Google', () => {
    const name = accessLaneText.settings.changeEmail;
    useCloud.setState({ state: linked });
    show();
    expect(screen.queryByRole('link', { name })).toBeNull();
    cleanup();

    flags.emailChange = true;
    show();
    expect(screen.getByRole('link', { name })).toHaveAttribute(
      'href',
      accessLaneText.paths.changeEmail,
    );
    cleanup();

    useCloud.setState({ state: linkedWith('google') });
    show();
    expect(screen.queryByRole('link', { name })).toBeNull();
    expect(screen.getByRole('link', { name: accessLaneText.settings.devices })).toBeVisible();
  });
  it('en la construcción ENARM no muestra nada', () => {
    audience.pregrado = false;
    useCloud.setState({ state: linked });
    show();
    expect(screen.queryByRole('link', { name: accessLaneText.settings.changePassword })).toBeNull();
    expect(screen.queryByText(accessLaneText.settings.title)).toBeNull();
  });
  it('sin sesión de la nube no muestra nada', () => {
    show();
    expect(screen.queryByText(accessLaneText.settings.title)).toBeNull();
  });
});
