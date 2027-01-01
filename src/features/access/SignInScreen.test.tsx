// @vitest-environment jsdom
// Entrar con contraseña (A1). Un equipo registrado entra directo y uno nuevo pide el código del correo. Ya no hay
// tope de equipos. Con un cliente de Supabase mínimo, solo con lo que usa la pantalla
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAccess } from '@/app/accessState';
import {
  clearReturnPath,
  forgetOriginPath,
  noteVisitedPath,
  peekReturnPath,
} from '@/data/cloud/returnPath';
import { useConfigUpdate } from '@/app/configUpdate';
import { writeStoredFlags } from '@/config/featureFlags';
import { OAUTH_REDIRECT_KEY } from '@/data/cloud/oauth';
import { accountsText } from '@/i18n/accounts';
import { isSignInCheckActive } from '@/data/cloud/signInHold';
import { accessLaneText } from '@/i18n/lanes/access';
import { redirectUrl } from './accessHelpers';
import { SignInScreen } from './SignInScreen';

const text = accessLaneText;

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

const navigate = vi.fn();
vi.mock('react-router', async (original) => {
  const actual: Record<string, unknown> = await original();
  return { ...actual, useNavigate: () => navigate };
});

function stubCloud(status: string | null, signIn: { error: unknown } = { error: null }) {
  const cloud = {
    auth: {
      signInWithPassword: vi.fn().mockResolvedValue({ data: {}, ...signIn }),
      signInWithOtp: vi.fn().mockResolvedValue({ error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
      resend: vi.fn().mockResolvedValue({ error: null }),
      signInWithOAuth: vi.fn().mockResolvedValue({ data: { url: 'https://x' }, error: null }),
    },
    rpc: vi.fn().mockResolvedValue({ data: status, error: null }),
  };
  holder.cloud = cloud;
  return cloud;
}

async function fillAndSubmit() {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <SignInScreen />
    </MemoryRouter>,
  );
  await user.type(screen.getByLabelText(text.email.label), 'ana@x.mx');
  await user.type(screen.getByLabelText(text.password.label), 'clave-larga-1');
  await user.click(screen.getByRole('button', { name: text.signIn.submit }));
}

const recheck = vi.fn();
beforeEach(() => {
  localStorage.clear();
  clearReturnPath();
  forgetOriginPath();
  navigate.mockClear();
  recheck.mockClear();
  useAccess.getState().setRecheck(recheck);
});
afterEach(() => {
  cleanup();
  holder.cloud = null;
  useAccess.getState().setRecheck(null);
  writeStoredFlags(null);
  useConfigUpdate.getState().set(false);
  sessionStorage.clear();
});

describe('SignInScreen', () => {
  it('el botón de mostrar deja ver la contraseña sin tocar su autocomplete ni mandar la forma', async () => {
    const cloud = stubCloud('registered');
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SignInScreen />
      </MemoryRouter>,
    );
    const field = screen.getByLabelText(text.password.label);
    await user.type(field, 'clave-larga-1');
    expect(field).toHaveAttribute('type', 'password');
    expect(field).toHaveAttribute('autocomplete', 'current-password');
    const toggle = screen.getByRole('button', { name: text.password.show });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(field).toHaveAttribute('type', 'text');
    expect(field).toHaveAttribute('autocomplete', 'current-password');
    expect(field).toHaveValue('clave-larga-1');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(cloud.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('la pestaña activa se marca y Olvidé mi contraseña sigue al campo con el teclado', async () => {
    stubCloud('registered');
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SignInScreen />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: text.frame.signInTab })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: text.frame.signUpTab })).not.toHaveAttribute(
      'aria-current',
    );
    const forgot = screen.getByRole('link', { name: text.signIn.forgot });
    expect(forgot).toHaveAttribute('href', text.paths.forgot);
    await user.click(screen.getByLabelText(text.password.label));
    await user.tab();
    expect(screen.getByRole('button', { name: text.password.show })).toHaveFocus();
    await user.tab();
    expect(forgot).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: text.signIn.submit })).toHaveFocus();
  });

  it('un equipo registrado entra sin código', async () => {
    const cloud = stubCloud('registered');
    await fillAndSubmit();
    await waitFor(() => {
      expect(navigate).toHaveBeenCalled();
    });
    expect(cloud.auth.signInWithOtp).not.toHaveBeenCalled();
    expect(cloud.auth.signOut).not.toHaveBeenCalled();
  });

  it('un equipo nuevo cierra la sesión de contraseña y pide el código sin crear cuenta', async () => {
    const cloud = stubCloud('needs_code');
    await fillAndSubmit();
    expect(await screen.findByText(text.newDevice.title)).toBeVisible();
    // Avisa que se cierra la sesión del otro equipo, y el foco pasa al título del paso nuevo
    expect(screen.getByText(text.newDevice.closesOther)).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: text.newDevice.title })).toHaveFocus();
    expect(cloud.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(cloud.auth.signInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'ana@x.mx',
        options: expect.objectContaining({ shouldCreateUser: false }) as unknown,
      }),
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it('el puente de la nube espera mientras se revisa el equipo y solo revisa de nuevo si entra', async () => {
    const cloud = stubCloud('registered');
    const held: boolean[] = [];
    cloud.rpc.mockImplementation(() => {
      held.push(isSignInCheckActive());
      return Promise.resolve({ data: 'registered', error: null });
    });
    await fillAndSubmit();
    await waitFor(() => {
      expect(navigate).toHaveBeenCalled();
    });
    expect(held).toEqual([true]);
    expect(isSignInCheckActive()).toBe(false);
    expect(recheck).toHaveBeenCalledTimes(1);
    cleanup();

    // Un equipo nuevo se queda en el paso del código. La marca se quita y nadie pide unir la cuenta
    recheck.mockClear();
    const fresh = stubCloud('needs_code');
    fresh.auth.signOut.mockImplementation(() => {
      held.push(isSignInCheckActive());
      return Promise.resolve({ error: null });
    });
    await fillAndSubmit();
    expect(await screen.findByText(text.newDevice.title)).toBeInTheDocument();
    await waitFor(() => {
      expect(isSignInCheckActive()).toBe(false);
    });
    expect(held).toEqual([true, true]);
    expect(recheck).not.toHaveBeenCalled();
  });

  it('una contraseña mala muestra el aviso y no revisa el equipo', async () => {
    const cloud = stubCloud('registered', { error: { status: 400, code: 'invalid_credentials' } });
    await fillAndSubmit();
    expect(await screen.findByText(text.signIn.errors.invalid_credentials)).toBeVisible();
    expect(cloud.rpc).not.toHaveBeenCalled();
  });

  it('un correo sin verificar recibe otro código de registro en vez de mandarlo a crear la cuenta', async () => {
    const cloud = stubCloud('registered', {
      error: { status: 400, code: 'email_not_confirmed' },
    });
    await fillAndSubmit();
    expect(await screen.findByText(text.signIn.verifyTitle)).toBeVisible();
    expect(cloud.auth.resend).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'signup', email: 'ana@x.mx' }),
    );
    expect(cloud.rpc).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('si el proyecto ya mandó demasiados correos en la hora lo dice y no promete minutos', async () => {
    const cloud = stubCloud('registered', {
      error: { status: 400, code: 'email_not_confirmed' },
    });
    cloud.auth.resend.mockResolvedValue({
      error: { status: 429, code: 'over_email_send_rate_limit' },
    });
    await fillAndSubmit();
    expect(await screen.findByText(text.newDevice.sendLimited)).toBeVisible();
    expect(text.newDevice.sendLimited).toMatch(/una hora/);
  });

  it('al entrar regresa a la pantalla de donde venía', async () => {
    noteVisitedPath('/clases/anatomia');
    stubCloud('registered');
    await fillAndSubmit();
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('/clases/anatomia');
    });
  });

  it('sin origen entra a Inicio', async () => {
    stubCloud('registered');
    await fillAndSubmit();
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('/');
    });
  });

  it('al pedir el código de un equipo nuevo deja guardada la ruta de origen para el enlace del correo', async () => {
    noteVisitedPath('/clases/anatomia');
    stubCloud('needs_code');
    await fillAndSubmit();
    expect(await screen.findByText(text.newDevice.title)).toBeVisible();
    expect(peekReturnPath()).toBe('/clases/anatomia');
  });
});

describe('SignInScreen con Google y Apple', () => {
  const show = () =>
    render(
      <MemoryRouter>
        <SignInScreen />
      </MemoryRouter>,
    );
  const google = () => screen.queryByRole('button', { name: accountsText.signup.google });
  const apple = () => screen.queryByRole('button', { name: accountsText.signup.apple });

  it('sin banderas la pantalla queda como siempre, sin botones ni separador', () => {
    stubCloud('registered');
    show();
    expect(google()).toBeNull();
    expect(apple()).toBeNull();
    expect(screen.queryByText(text.providers.or)).toBeNull();
  });

  it('sin la nube configurada no hay botones aunque la bandera esté prendida', () => {
    writeStoredFlags({ googleSignIn: true, appleSignIn: true });
    show();
    expect(google()).toBeNull();
    expect(apple()).toBeNull();
  });

  it('con googleSignIn sale solo Google y el clic lo pide a Supabase con la dirección de regreso', async () => {
    const user = userEvent.setup();
    const cloud = stubCloud('registered');
    writeStoredFlags({ googleSignIn: true });
    show();
    expect(apple()).toBeNull();
    // Dice que con el mismo correo es la misma cuenta. Lo de compartir el correo es solo de Apple
    expect(screen.getByText(text.providers.sameAccount)).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(text.providers.appleShareEmail))).toBeNull();
    const button = google();
    expect(button).not.toBeNull();
    // Quien llegó desde otra pantalla vuelve ahí al regresar del proveedor, igual que con el correo
    noteVisitedPath('/clases/anatomia');
    await user.click(button as HTMLElement);
    expect(cloud.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: redirectUrl() },
    });
    expect(peekReturnPath()).toBe('/clases/anatomia');
    // Mientras el navegador va a Google el botón lo dice y no se puede volver a pulsar
    expect(screen.getByRole('button', { name: accountsText.signup.googleOpening })).toBeDisabled();
    expect(sessionStorage.getItem(OAUTH_REDIRECT_KEY)).toMatch(/^google:/);
    // Sin pedir correo ni contraseña
    expect(cloud.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('si Apple no se pudo abrir lo dice en el mensaje de la pantalla y el botón vuelve', async () => {
    const user = userEvent.setup();
    const cloud = stubCloud('registered');
    cloud.auth.signInWithOAuth.mockResolvedValue({ data: null, error: { message: 'x' } });
    writeStoredFlags({ appleSignIn: true });
    show();
    expect(google()).toBeNull();
    expect(screen.getByText(new RegExp(text.providers.appleShareEmail))).toBeInTheDocument();
    await user.click(apple() as HTMLElement);
    expect(cloud.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'apple',
      options: { redirectTo: redirectUrl() },
    });
    expect(await screen.findByRole('status')).toHaveTextContent(text.providers.failed.apple);
    expect(apple()).toBeEnabled();
  });

  it('aparece sin recargar cuando el puente trae la bandera del servidor', () => {
    stubCloud('registered');
    show();
    expect(google()).toBeNull();
    // Lo que hace mirrorRemoteFlags al encontrar banderas nuevas
    act(() => {
      writeStoredFlags({ googleSignIn: true });
      useConfigUpdate.getState().bumpFlags();
    });
    expect(google()).not.toBeNull();
    expect(screen.getByText(text.providers.or)).toBeInTheDocument();
  });
});
