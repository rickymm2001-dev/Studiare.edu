// @vitest-environment jsdom
// Olvidé mi contraseña (A1). El enlace del correo lleva directo a elegir la contraseña nueva, y un código que ya
// no sirve se dice claro y ofrece pedir otro.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecoveryRedirect } from '@/app/layout/RecoveryRedirect';
import { endPasswordRecovery, hasRecoveryLink, markRecoveryLink } from '@/data/cloud/recovery';
import { accessLaneText } from '@/i18n/lanes/access';
import { ForgotPasswordScreen } from './ForgotPasswordScreen';

const text = accessLaneText;

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

function stubCloud(session: { user: { email: string } } | null) {
  const cloud = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session }, error: null }),
      resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
      verifyOtp: vi
        .fn()
        .mockResolvedValue({ data: {}, error: { status: 403, code: 'otp_expired' } }),
      updateUser: vi.fn().mockResolvedValue({ error: null }),
    },
  };
  holder.cloud = cloud;
  return cloud;
}

function Where() {
  return <p data-testid="donde">{useLocation().pathname}</p>;
}

afterEach(() => {
  cleanup();
  endPasswordRecovery();
  holder.cloud = null;
});

describe('enlace de recuperación del correo', () => {
  it('RecoveryRedirect lleva a elegir la contraseña a quien abrió el enlace', async () => {
    stubCloud({ user: { email: 'ana@x.mx' } });
    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <RecoveryRedirect />
        <Where />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('donde')).toHaveTextContent('/inicio');
    act(() => {
      markRecoveryLink();
    });
    await waitFor(() => {
      expect(screen.getByTestId('donde')).toHaveTextContent(text.paths.forgot);
    });
  });

  it('llega directo al paso de la contraseña nueva, sin pedir el correo ni el código', async () => {
    const cloud = stubCloud({ user: { email: 'ana@x.mx' } });
    markRecoveryLink();
    render(
      <MemoryRouter initialEntries={[text.paths.forgot]}>
        <Routes>
          <Route path={text.paths.forgot} element={<ForgotPasswordScreen />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByLabelText(text.forgot.newPassword, { selector: 'input' }),
    ).toBeVisible();
    expect(screen.getByText(text.forgot.fromLink)).toBeVisible();
    expect(screen.queryByLabelText(text.email.label, { selector: 'input' })).toBeNull();
    expect(screen.queryByLabelText(text.code.label, { selector: 'input' })).toBeNull();
    await waitFor(() => {
      expect(cloud.auth.getSession).toHaveBeenCalled();
    });
    const user = userEvent.setup();
    await user.type(
      screen.getByLabelText(text.forgot.newPassword, { selector: 'input' }),
      'clave-nueva-larga-1',
    );
    await user.click(screen.getByRole('button', { name: text.forgot.submit }));
    await waitFor(() => {
      expect(cloud.auth.updateUser).toHaveBeenCalledWith({ password: 'clave-nueva-larga-1' });
    });
  });

  it('si el enlace no abrió ninguna sesión vuelve a pedir el correo y lo dice', async () => {
    stubCloud(null);
    markRecoveryLink();
    render(
      <MemoryRouter initialEntries={[text.paths.forgot]}>
        <ForgotPasswordScreen />
      </MemoryRouter>,
    );
    expect(await screen.findByText(text.forgot.linkExpired)).toBeVisible();
    expect(screen.getByLabelText(text.email.label, { selector: 'input' })).toBeVisible();
    // Al volver al paso del correo se quita la marca, para que nada lo regrese a esta pantalla
    await waitFor(() => {
      expect(hasRecoveryLink()).toBe(false);
    });
  });
});

describe('código de recuperación que ya no sirve', () => {
  it('dice que venció o se usó y ofrece Enviar otro código', async () => {
    const cloud = stubCloud(null);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[text.paths.forgot]}>
        <ForgotPasswordScreen />
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText(text.email.label, { selector: 'input' }), 'ana@x.mx');
    await user.click(screen.getByRole('button', { name: text.forgot.sendSubmit }));
    await user.type(
      await screen.findByLabelText(text.code.label, { selector: 'input' }),
      '12345678',
    );
    await user.click(screen.getByRole('button', { name: text.code.submit }));
    expect(await screen.findByText(text.code.errors.invalid)).toBeVisible();
    expect(text.code.errors.invalid).toMatch(/venc|usó/);
    await user.click(screen.getByRole('button', { name: 'Enviar otro código' }));
    await waitFor(() => {
      expect(cloud.auth.resetPasswordForEmail).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText(text.code.resent)).toBeVisible();
  });
});
