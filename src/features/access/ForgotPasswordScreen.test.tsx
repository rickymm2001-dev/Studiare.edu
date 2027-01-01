// @vitest-environment jsdom
// Olvidé mi contraseña (A1). El enlace del correo lleva a elegir la contraseña nueva solo si la sesión nació de una
// recuperación reciente, un código que ya no sirve se dice claro y ofrece pedir otro, y guardar regresa al inicio.
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecoveryRedirect } from '@/app/layout/RecoveryRedirect';
import { screenPath } from '@/app/screens';
import {
  confirmRecoveryLink,
  endPasswordRecovery,
  hasRecoveryLink,
  lapsePendingRecovery,
  noteRecoveryLinkInUrl,
} from '@/data/cloud/recovery';
import { accessLaneText } from '@/i18n/lanes/access';
import { accessStepsText } from '@/i18n/lanes/accessSteps';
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

// El token de la sesión de prueba y el de la dirección son el mismo, como cuando el SDK valida el enlace
const GOOD = token('otp');
const linkFor = (accessToken: string) =>
  `https://studiare.com.mx/#access_token=${accessToken}&type=recovery`;
const LINK = linkFor(GOOD);

/** El enlace llegó y el SDK validó ese mismo token (PASSWORD_RECOVERY) */
function arriveByLink(accessToken: string = GOOD): void {
  noteRecoveryLinkInUrl(linkFor(accessToken));
  confirmRecoveryLink(accessToken);
}

function session(method: string) {
  return { access_token: method === 'otp' ? GOOD : token(method), user: { email: 'ana@x.mx' } };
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
const repeatField = () => screen.getByLabelText(text.forgot.repeatPassword, { selector: 'input' });

afterEach(async () => {
  cleanup();
  // La pantalla difiere un turno el fin de la recuperación al desmontarse (StrictMode). Se espera para que no
  // alcance a la prueba siguiente
  await new Promise((resolve) => setTimeout(resolve, 5));
  endPasswordRecovery();
  holder.cloud = null;
});

describe('enlace de recuperación del correo', () => {
  it('RecoveryRedirect no navega con solo el token en la dirección, y sí cuando el SDK lo validó', async () => {
    stubCloud(session('otp'));
    noteRecoveryLinkInUrl(LINK);
    render(<App start="/inicio" />);
    await new Promise((resolve) => setTimeout(resolve, 200));
    // Aún pendiente: no toca la URL (borraría el token antes de que el SDK lo lea)
    expect(screen.getByTestId('donde')).toHaveTextContent('/inicio');
    act(() => {
      confirmRecoveryLink(GOOD);
    });
    await waitFor(() => {
      expect(screen.getByTestId('donde')).toHaveTextContent(text.paths.forgot);
    });
  });

  it('el alumno migrado no es llevado a recuperar a medio guardar', async () => {
    stubCloud(session('otp'));
    render(<App start={migrationLaneText.paths.createPassword} />);
    act(() => {
      arriveByLink();
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByTestId('donde')).toHaveTextContent(migrationLaneText.paths.createPassword);
  });

  it('llega directo al paso de la contraseña nueva y al guardar termina en inicio, sin regresar', async () => {
    const cloud = stubCloud(session('otp'));
    arriveByLink();
    render(<App start={text.paths.forgot} />);
    expect(await screen.findByText(text.forgot.fromLink)).toBeVisible();
    // Entró por el enlace del correo, así que no se le cuentan los pasos del código
    expect(screen.queryByRole('list', { name: accessStepsText.label })).toBeNull();
    expect(screen.queryByLabelText(text.email.label, { selector: 'input' })).toBeNull();
    const user = userEvent.setup();
    await user.type(passwordField(), 'clave-nueva-larga-1');
    await user.type(repeatField(), 'clave-nueva-larga-1');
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

  it('una dirección inventada sobre una sesión con código reciente NO abre el formulario de contraseña', async () => {
    // El caso que importa. La sesión nació de un código hace un minuto (amr otp), pero el token de la dirección
    // nunca lo validó el SDK, así que nunca llega PASSWORD_RECOVERY con ese token
    const cloud = stubCloud(session('otp'));
    noteRecoveryLinkInUrl('https://studiare.com.mx/#access_token=x&type=recovery');
    render(<App start="/" />);
    expect(
      await screen.findByText(text.forgot.linkExpired, undefined, { timeout: 4000 }),
    ).toBeVisible();
    expect(screen.getByTestId('donde')).toHaveTextContent(text.paths.forgot);
    expect(screen.getByLabelText(text.email.label, { selector: 'input' })).toBeVisible();
    expect(screen.queryByLabelText(text.forgot.newPassword, { selector: 'input' })).toBeNull();
    expect(cloud.auth.updateUser).not.toHaveBeenCalled();
    expect(hasRecoveryLink()).toBe(false);
  });

  it('un PASSWORD_RECOVERY con otro token (otra pestaña) tampoco abre el formulario', () => {
    stubCloud(session('otp'));
    noteRecoveryLinkInUrl(LINK);
    expect(confirmRecoveryLink('token-de-otra-sesion')).toBe(false);
    render(<App start={text.paths.forgot} />);
    expect(screen.getByLabelText(text.email.label, { selector: 'input' })).toBeVisible();
    expect(screen.queryByLabelText(text.forgot.newPassword, { selector: 'input' })).toBeNull();
  });

  it('una sesión vieja tampoco abre el formulario aunque el token se haya validado', async () => {
    const old = token('otp', 7200);
    stubCloud({ access_token: old, user: { email: 'ana@x.mx' } });
    arriveByLink(old);
    render(<App start={text.paths.forgot} />);
    expect(await screen.findByText(text.forgot.linkExpired)).toBeVisible();
    expect(screen.queryByLabelText(text.forgot.newPassword, { selector: 'input' })).toBeNull();
  });

  it('sin ninguna sesión vuelve a pedir el correo y lo dice', async () => {
    stubCloud(null);
    arriveByLink();
    render(<App start={text.paths.forgot} />);
    expect(await screen.findByText(text.forgot.linkExpired)).toBeVisible();
    expect(screen.getByLabelText(text.email.label, { selector: 'input' })).toBeVisible();
  });

  it('un token que nunca se verificó lleva a recuperar con el aviso y sin formulario de contraseña', async () => {
    stubCloud(null);
    noteRecoveryLinkInUrl(LINK);
    render(<App start="/" />);
    act(() => {
      lapsePendingRecovery();
    });
    expect(await screen.findByText(text.forgot.linkExpired)).toBeVisible();
    expect(screen.getByTestId('donde')).toHaveTextContent(text.paths.forgot);
    expect(screen.getByRole('button', { name: text.forgot.sendSubmit })).toBeVisible();
  });

  it('si se cierra la sesión con el formulario abierto pasa a pedir el correo y lo dice', async () => {
    stubCloud(session('otp'));
    arriveByLink();
    render(<App start={text.paths.forgot} />);
    await screen.findByText(text.forgot.fromLink);
    act(() => {
      endPasswordRecovery();
    });
    expect(await screen.findByText(text.forgot.linkExpired)).toBeVisible();
    expect(screen.queryByLabelText(text.forgot.newPassword, { selector: 'input' })).toBeNull();
  });

  it('dentro de StrictMode el formulario de contraseña del enlace verificado se queda', async () => {
    stubCloud(session('otp'));
    arriveByLink();
    render(
      <StrictMode>
        <App start={text.paths.forgot} />
      </StrictMode>,
    );
    expect(await screen.findByText(text.forgot.fromLink)).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(passwordField()).toBeVisible();
    expect(hasRecoveryLink()).toBe(true);
  });

  it('si la sesión ya no es la que validó el SDK, no guarda y pide otro enlace', async () => {
    const cloud = stubCloud(session('otp'));
    arriveByLink();
    render(<App start={text.paths.forgot} />);
    await screen.findByText(text.forgot.fromLink);
    cloud.auth.getSession.mockResolvedValue({
      data: { session: { access_token: token('otp', 5), user: { email: 'otra@x.mx' } } },
      error: null,
    });
    const user = userEvent.setup();
    await user.type(passwordField(), 'clave-nueva-larga-1');
    await user.type(repeatField(), 'clave-nueva-larga-1');
    await user.click(screen.getByRole('button', { name: text.forgot.submit }));
    expect(await screen.findByText(text.forgot.linkExpired)).toBeVisible();
    expect(cloud.auth.updateUser).not.toHaveBeenCalled();
  });

  it('Cancelar cierra la sesión de recuperación y regresa a entrar', async () => {
    const cloud = stubCloud(session('otp'));
    arriveByLink();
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
    const cloud = stubCloud(session('otp'));
    cloud.auth.updateUser.mockResolvedValue({ error: { status: 401, code: 'insufficient_aal' } });
    arriveByLink();
    render(<App start={text.paths.forgot} />);
    await screen.findByText(text.forgot.fromLink);
    const user = userEvent.setup();
    await user.type(passwordField(), 'clave-nueva-larga-1');
    await user.type(repeatField(), 'clave-nueva-larga-1');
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

  it('si el primer código no se puede mandar dice eso, y no que falló guardar la contraseña', async () => {
    const cloud = stubCloud(null);
    cloud.auth.resetPasswordForEmail.mockResolvedValue({ error: { status: 500 } });
    render(<App start={text.paths.forgot} />);
    await askForCode();
    expect(await screen.findByText(text.newDevice.sendFailed)).toBeVisible();
    expect(screen.queryByText(text.forgot.errors.failed)).toBeNull();
  });

  it('pedir otro código demasiado pronto dice que hay que esperar, no un error cualquiera', async () => {
    const cloud = stubCloud(null);
    render(<App start={text.paths.forgot} />);
    const user = await askForCode();
    const resend = await screen.findByRole('button', { name: text.code.resend });
    cloud.auth.resetPasswordForEmail.mockResolvedValue({
      error: { status: 429, code: 'over_email_send_rate_limit' },
    });
    await user.click(resend);
    expect(await screen.findByText(text.code.errors.rate_limited)).toBeVisible();
    expect(screen.queryByText(text.code.errors.failed)).toBeNull();
  });

  it('dice en cuál de los tres pasos vas y cuáles ya pasaste', async () => {
    const cloud = stubCloud(null);
    cloud.auth.verifyOtp.mockResolvedValue({ data: { session: {} }, error: null });
    const names = accessStepsText.names;
    const steps = () =>
      within(screen.getByRole('list', { name: accessStepsText.label })).getAllByRole('listitem');
    const current = () => steps().find((step) => step.getAttribute('aria-current') === 'step');
    render(<App start={text.paths.forgot} />);
    expect(steps()).toHaveLength(3);
    expect(current()).toHaveTextContent(names.email);
    const user = await askForCode();
    const code = await screen.findByLabelText(text.code.label, { selector: 'input' });
    expect(current()).toHaveTextContent(names.code);
    expect(steps()[0]).toHaveTextContent(`${names.email} (${accessStepsText.done})`);
    await user.type(code, '12345678');
    await user.click(screen.getByRole('button', { name: text.code.submit }));
    await screen.findByLabelText(text.forgot.newPassword, { selector: 'input' });
    expect(current()).toHaveTextContent(names.password);
  });

  it('si la contraseña repetida no coincide, no guarda y lo dice', async () => {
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
    await user.type(repeatField(), 'clave-nueva-larga-2');
    await user.click(screen.getByRole('button', { name: text.forgot.submit }));
    expect(await screen.findByText(text.password.mismatch)).toBeVisible();
    expect(cloud.auth.updateUser).not.toHaveBeenCalled();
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
    await user.type(repeatField(), 'clave-nueva-larga-1');
    await user.click(screen.getByRole('button', { name: text.forgot.submit }));
    await waitFor(() => {
      expect(screen.getByTestId('donde')).toHaveTextContent(HOME);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByTestId('donde')).toHaveTextContent(HOME);
  });
});
