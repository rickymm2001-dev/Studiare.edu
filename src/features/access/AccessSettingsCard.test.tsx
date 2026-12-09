// @vitest-environment jsdom
// La tarjeta de acceso en Configuración (A1). Solo con la nube conectada y solo en la construcción de pregrado
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { accessLaneText } from '@/i18n/lanes/access';

const audience = vi.hoisted(() => ({ pregrado: true }));
vi.mock('@/config/audience', () => ({ isPregradoBuild: () => audience.pregrado }));

import { AccessSettingsCard } from './AccessSettingsCard';

const linked = {
  status: 'linked',
  identity: { authId: 'a', email: 'ana@x.mx', role: 'student', provider: 'email' },
} as unknown as ReturnType<typeof useCloud.getState>['state'];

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
