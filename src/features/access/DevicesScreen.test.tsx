// @vitest-environment jsdom
// Dónde se ha abierto tu cuenta. Si el historial no se pudo leer, el aviso trae su botón para volver a intentar
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { accessLaneText } from '@/i18n/lanes/access';
import { DevicesScreen, type Load } from './DevicesScreen';

const text = accessLaneText.devices;

beforeEach(() => {
  useCloud.getState().set({
    status: 'linked',
    identity: {
      authId: '6f1c0f1e-6b4a-4d2a-9d55-6f2f3f6a1b10',
      email: 'ana@example.com',
      role: 'student',
      alias: null,
    },
  });
});
afterEach(() => {
  cleanup();
  useCloud.getState().set({ status: 'signed-out' });
});

const open = (loadDevices: () => Promise<Load>) =>
  render(
    <MemoryRouter>
      <DevicesScreen loadDevices={loadDevices} />
    </MemoryRouter>,
  );

describe('historial de dispositivos', () => {
  it('si no se pudo leer, deja volver a intentar y entonces muestra la lista', async () => {
    const user = userEvent.setup();
    const replies: Load[] = [
      { status: 'failed' },
      {
        status: 'ready',
        devices: [
          {
            id: 7,
            label: 'Chrome en Windows',
            isCurrent: true,
            createdAt: Date.parse('2026-12-01T10:00:00Z'),
            lastSeenAt: Date.parse('2026-12-10T10:00:00Z'),
          },
        ],
      },
    ];
    const loadDevices = vi.fn((): Promise<Load> =>
      Promise.resolve(replies.shift() ?? { status: 'failed' }),
    );
    open(loadDevices);

    expect(await screen.findByRole('alert')).toHaveTextContent(text.loadFailed);
    // El aviso ya no dice que lo intentes de nuevo sin darte con qué
    expect(text.loadFailed).not.toMatch(/intenta/i);
    await user.click(screen.getByRole('button', { name: text.retry }));

    expect(await screen.findByText(/Chrome en Windows/)).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: text.retry })).toBeNull();
    expect(loadDevices).toHaveBeenCalledTimes(2);
  });

  it('una lectura que truena también cae en el aviso con su botón', async () => {
    open(() => Promise.reject(new Error('sin red')));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.loadFailed);
    expect(screen.getByRole('button', { name: text.retry })).toBeVisible();
  });
});
