// @vitest-environment jsdom
// Olvidé mi contraseña (A1). El enlace del correo lleva a elegir la contraseña nueva solo si la sesión nació de una
// recuperación reciente, un código que ya no sirve se dice claro y ofrece pedir otro, y guardar regresa al inicio.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecoveryRedirect } from '@/app/layout/RecoveryRedirect';
import { screenPath } from '@/app/screens';
import {
  endPasswordRecovery,
  hasRecoveryLink,
  markRecoveryLink,
  noteRecoveryLinkInUrl,
} from '@/data/cloud/recovery';
import { accessLaneText } from '@/i18n/lanes/access';
import { migrationLaneText } from '@/i18n/lanes/migration';
import { ForgotPasswordScreen } from './ForgotPasswordScreen';

const text = accessLaneText;
const HOME = screenPath('home');

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

function token(method: string, ageSeconds = 30): string {
  const encode = (value: unknown) =>
    btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const timestamp = Math.floor(Date.now() / 1000) - ageSeconds;
  return [encode({ alg: 'HS256' }), encode({ sub: 'u', amr: [{ method, timestamp }] }), 'f'].join(
    '.',
  );
}

function session(method: string) {
  return { access_token: token(method), user: { email: 'ana@x.mx' } };
}

function stubCloud(current: ReturnType<typeof session> | null) {
  const cloud = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: current }, error: null }),
      resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
      verifyOtp: vi
        .fn()
        .mockResolvedValue({ data: {}, error: { status: 403, code: 'otp_expired' } }),
      updateUser: vi.fn().mockResolvedValue({ error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
  };
  holder.cloud = cloud;
  return cloud;
}

function Where() {
  return <p data-testid="donde">{useLocation().pathname}</p>;
}

function App({ start }: { start: string }) {
  return (
    <MemoryRouter initialEntries={[start]}>
      <RecoveryRedirect />
      <Where />
      <Routes>
        <Route path={text.paths.forgot} element={<ForgotPasswordScreen />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>
  );
}

const passwordField = () => screen.getByLabelText(text.forgot.newPassword, { selector: 'input' });

afterEach(() => {
  cleanup();
  endPasswordRecovery();
  holder.cloud = null;
});

describe('enlace de recuperación del correo', () => {
  it('RecoveryRedirect lleva a recuperar a quien abrió el enlace', async () => {
    stubCloud(session('recovery'));
    render(<App start="/inicio" />);
    expect(screen.getByTestId('donde')).toHaveTextContent('/inicio');
    act(() => {
      markRecoveryLink();
    });
    await waitFor(() => {
      expect(screen.getByTestId('donde')).toHaveTextContent(text.paths.forgot);
    });
  });

  it('el alumno migrado no es llevado a recuperar a medio guardar', async () => {
    stubCloud(session('recovery'));
    render(<App start={migrationLaneText.paths.createPassword} />);
    act(() => {
      markRecoveryLink();
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByTestId('donde')).toHaveTextContent(migrationLaneText.paths.createPassword);
  });

  it('llega directo al paso de la contraseña nueva y al guardar termina en inicio, sin regresar', async () => {
    const cloud = stubCloud(session('recovery'));
    markRecoveryLink();
    render(<App start={text.paths.forgot} />);
    expect(await screen.findByText(text.forgot.fromLink)).toBeVisible();
    expect(screen.queryByLabelText(text.email.label, { selector: 'input' })).toBeNull();
    const user = userEvent.setup();
    await user.type(passwordField(), 'clave-nueva-larga-1');
    await user.click(screen.getByRole('button', { name: text.forgot.submit }));
    await waitFor(() => {
      expect(cloud.auth.updateUser).toHaveBeenCalledWith({ password: 'clave-nueva-larga-1' });
    });
    await waitFor(() => {
      expect(screen.getByTestId('donde')).toHaveTextContent(HOME);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByTestId('donde')).toHaveTextContent(HOME);
    expect(hasRecoveryLink()).toBe(false);
  });

  it('una dirección inventada sobre una sesión normal no abre el formulario de contraseña', async () => {
    const cloud = stubCloud(session('password'));
    noteRecoveryLinkInUrl('https://studiare.com.mx/#access_token=x&type=recovery');
    render(<App start="/" />);
    expect(await screen.findByText(text.forgot.linkExpired)).toBeVisible();
    expect(screen.getByLabelText(text.email.label, { selector: 'input' })).toBeVisible();
    expect(screen.queryByLabelText(text.forgot.newPassword, { selector: 'input' })).toBeNull();
    expect(cloud.auth.updateUser).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(hasRecoveryLink()).toBe(false);
    });
  });

  it('una sesión de recuperación vieja tampoco abre el formulario', async () => {
    stubCloud({ access_token: token('recovery', 7200), user: { email: 'ana@x.mx' } });
    markRecoveryLink();
    render(<App start={text.paths.forgot} />);
    expect(await screen.findByText(text.forgot.linkExpired)).toBeVisible();
  });

  it('sin ninguna sesión vuelve a pedir el correo y lo dice', async () => {
    stubCloud(null);
    markRecoveryLink();
    render(<App start={text.paths.forgot} />);
    expect(await screen.findByText(text.forgot.linkExpired)).toBeVisible();
    expect(screen.getByLabelText(text.email.label, { selector: 'input' })).toBeVisible();
  });

  it('un enlace que regresó vencido lleva a recuperar con el aviso y sin sesión', async () => {
    stubCloud(null);
    noteRecoveryLinkInUrl('https://studiare.com.mx/#error=access_denied&error_code=otp_expired');
    render(<App start="/" />);
    expect(await screen.findByText(text.forgot.linkExpired)).toBeVisible();
    expect(screen.getByTestId('donde')).toHaveTextContent(text.paths.forgot);
    expect(screen.getByRole('button', { name: text.forgot.sendSubmit })).toBeVisible();
  });

  it('Cancelar cierra la sesión de recuperación y regresa a entrar', async () => {
    const cloud = stubCloud(session('recovery'));
    markRecoveryLink();
    render(<App start={text.paths.forgot} />);
    await screen.findByText(text.forgot.fromLink);
    await userEvent.setup().click(screen.getByRole('button', { name: text.forgot.cancel }));
    await waitFor(() => {
      expect(cloud.auth.signOut).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByTestId('donde')).toHaveTextContent(text.paths.signIn);
    });
    expect(hasRecoveryLink()).toBe(false);
  });

  it('una cuenta con segundo factor recibe un mensaje claro y no uno genérico', async () => {
    const cloud = stubCloud(session('recovery'));
    cloud.auth.updateUser.mockResolvedValue({ error: { status: 401, code: 'insufficient_aal' } });
    markRecoveryLink();
    render(<App start={text.paths.forgot} />);
    await screen.findByText(text.forgot.fromLink);
    const user = userEvent.setup();
    await user.type(passwordField(), 'clave-nueva-larga-1');
    await user.click(screen.getByRole('button', { name: text.forgot.submit }));
    expect(await screen.findByText(text.forgot.errors.needs_mfa)).toBeVisible();
  });
});

describe('código de recuperación', () => {
  async function askForCode() {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(text.email.label, { selector: 'input' }), 'ana@x.mx');
    await user.click(screen.getByRole('button', { name: text.forgot.sendSubmit }));
    return user;
  }

  it('si ya no sirve dice que venció o se usó y ofrece Enviar otro código', async () => {
    const cloud = stubCloud(null);
    render(<App start={text.paths.forgot} />);
    const user = await askForCode();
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

  it('con un código bueno, al guardar la contraseña termina en inicio, sin regresar', async () => {
    const cloud = stubCloud(null);
    cloud.auth.verifyOtp.mockResolvedValue({ data: { session: {} }, error: null });
    render(<App start={text.paths.forgot} />);
    const user = await askForCode();
    await user.type(
      await screen.findByLabelText(text.code.label, { selector: 'input' }),
      '12345678',
    );
    await user.click(screen.getByRole('button', { name: text.code.submit }));
    await screen.findByLabelText(text.forgot.newPassword, { selector: 'input' });
    await user.type(passwordField(), 'clave-nueva-larga-1');
    await user.click(screen.getByRole('button', { name: text.forgot.submit }));
    await waitFor(() => {
      expect(screen.getByTestId('donde')).toHaveTextContent(HOME);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByTestId('donde')).toHaveTextContent(HOME);
  });
});
