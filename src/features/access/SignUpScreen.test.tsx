// @vitest-environment jsdom
// Crear cuenta (A1). Un correo nuevo pasa al paso del código. Un correo que ya tiene cuenta no recibe código y la
// pantalla manda a Ya tengo cuenta o a Olvidé mi contraseña, con el correo ya escrito. Con la nube falsa
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearReturnPath,
  forgetOriginPath,
  noteVisitedPath,
  peekReturnPath,
} from '@/data/cloud/returnPath';
import { writeStoredFlags } from '@/config/featureFlags';
import { MINIMUM_AGE } from '@/config/signup';
import {
  PENDING_INVITE_DAYS,
  readPendingInvite,
  storePendingInvite,
} from '@/data/attribution/pendingInvite';
import { makeFakeCloud, type FakeCloud } from '@/data/testing/fakeCloud';
import { accountsText } from '@/i18n/accounts';
import { accessLaneText } from '@/i18n/lanes/access';
import { redirectUrl } from './accessHelpers';
import { ForgotPasswordScreen } from './ForgotPasswordScreen';
import { SignInScreen } from './SignInScreen';
import { SignUpScreen } from './SignUpScreen';

const text = accessLaneText;

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

let fake: FakeCloud;
beforeEach(() => {
  localStorage.clear();
  clearReturnPath();
  forgetOriginPath();
  fake = makeFakeCloud();
  holder.cloud = fake.cloud;
});
afterEach(() => {
  cleanup();
  holder.cloud = null;
  writeStoredFlags(null);
  sessionStorage.clear();
});

async function fillAndSubmit(email: string) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[text.paths.signUp]}>
      <Routes>
        <Route path={text.paths.signUp} element={<SignUpScreen />} />
        <Route path={text.paths.signIn} element={<SignInScreen />} />
        <Route path={text.paths.forgot} element={<ForgotPasswordScreen />} />
      </Routes>
    </MemoryRouter>,
  );
  await user.type(screen.getByLabelText(text.email.label), email);
  await user.type(screen.getByLabelText(text.password.label), 'clave-larga-1');
  await user.type(screen.getByLabelText(text.password.confirmLabel), 'clave-larga-1');
  await user.click(screen.getByRole('checkbox'));
  await user.click(screen.getByRole('button', { name: text.signUp.submit }));
  return user;
}

describe('SignUpScreen', () => {
  it('un correo nuevo pasa al paso del código', async () => {
    await fillAndSubmit('nueva@x.mx');
    expect(await screen.findByText(text.signUp.codeTitle)).toBeVisible();
    expect(fake.signUps).toEqual([{ email: 'nueva@x.mx', sentCode: true }]);
  });

  it('un correo con cuenta muestra el aviso y no el paso del código', async () => {
    fake.registeredEmails.add('ana@x.mx');
    await fillAndSubmit('Ana@x.mx');
    expect(await screen.findByText(text.signUp.existsTitle)).toBeVisible();
    expect(screen.queryByText(text.signUp.codeTitle)).toBeNull();
    expect(screen.getByRole('link', { name: text.signUp.existsSignIn })).toBeVisible();
    expect(screen.getByRole('link', { name: text.signUp.existsForgot })).toBeVisible();
  });

  it('Ya tengo cuenta llega con el correo ya escrito', async () => {
    fake.registeredEmails.add('ana@x.mx');
    const user = await fillAndSubmit('ana@x.mx');
    await user.click(await screen.findByRole('link', { name: text.signUp.existsSignIn }));
    await waitFor(() => {
      expect(screen.getByLabelText(text.email.label)).toHaveValue('ana@x.mx');
    });
    expect(screen.getByLabelText(text.password.label)).toBeVisible();
  });

  it('Olvidé mi contraseña llega con el correo ya escrito', async () => {
    fake.registeredEmails.add('ana@x.mx');
    const user = await fillAndSubmit('ana@x.mx');
    await user.click(await screen.findByRole('link', { name: text.signUp.existsForgot }));
    await waitFor(() => {
      expect(screen.getByLabelText(text.email.label)).toHaveValue('ana@x.mx');
    });
  });

  it('Usar otro correo regresa al formulario', async () => {
    fake.registeredEmails.add('ana@x.mx');
    const user = await fillAndSubmit('ana@x.mx');
    await user.click(await screen.findByRole('button', { name: text.signUp.existsOther }));
    expect(await screen.findByRole('button', { name: text.signUp.submit })).toBeVisible();
  });
});

describe('SignUpScreen, quien llega con el enlace de un compañero', () => {
  const TOKEN = '0123456789abcdef0123456789abcdef';
  const closed = () => {
    Object.assign(fake.cloud.auth, {
      signUp: () =>
        Promise.resolve({
          data: { user: null, session: null },
          error: { status: 403, message: 'no tiene una (invitation_required)' },
        }),
    });
  };

  const renderForm = () =>
    render(
      <MemoryRouter initialEntries={[text.paths.signUp]}>
        <Routes>
          <Route path={text.paths.signUp} element={<SignUpScreen />} />
        </Routes>
      </MemoryRouter>,
    );

  it('con el enlace guardado dice que lo invitó un compañero, sin nombre', () => {
    storePendingInvite(TOKEN);
    expect(readPendingInvite()).toBe(TOKEN);
    renderForm();
    expect(screen.getByText(text.signUp.invited)).toBeVisible();
    expect(text.signUp.invited).toBe('Te invitó un compañero.');
  });

  it('sin enlace guardado no dice nada de invitaciones', () => {
    renderForm();
    expect(screen.queryByText(text.signUp.invited)).toBeNull();
  });

  it('con el registro cerrado no suena a que su invitación no sirvió, y el enlace sigue guardado', async () => {
    storePendingInvite(TOKEN);
    closed();
    await fillAndSubmit('nueva@x.mx');
    const notice = text.signUp.invitedClosed(PENDING_INVITE_DAYS);
    expect(await screen.findByText(notice)).toBeVisible();
    expect(screen.queryByText(text.signUp.errors.invitation_required)).toBeNull();
    expect(notice).toMatch(/abre pronto/);
    expect(notice).toMatch(/queda guardada/);
    // Lo que el aviso promete es cierto. El enlace sigue en este navegador después del intento
    expect(readPendingInvite()).toBe(TOKEN);
  });

  it('con el registro cerrado y sin enlace, el aviso de siempre', async () => {
    closed();
    await fillAndSubmit('nueva@x.mx');
    expect(await screen.findByText(text.signUp.errors.invitation_required)).toBeVisible();
  });
});

describe('SignUpScreen, errores y regreso', () => {
  it('el tope de correos por hora se explica sin prometer minutos', async () => {
    Object.assign(fake.cloud.auth, {
      signUp: () =>
        Promise.resolve({
          data: { user: null, session: null },
          error: { status: 429, code: 'over_email_send_rate_limit' },
        }),
    });
    await fillAndSubmit('nueva@x.mx');
    expect(await screen.findByText(text.signUp.errors.email_rate_limited)).toBeVisible();
    expect(text.signUp.errors.email_rate_limited).toMatch(/una hora/);
    expect(screen.queryByText(text.signUp.codeTitle)).toBeNull();
  });

  it('si la cuenta se creó con Google el aviso de que ya existe manda a Olvidé mi contraseña', () => {
    expect(text.signUp.existsBody('a@x.mx')).toMatch(/Google/);
    expect(text.signUp.existsBody('a@x.mx')).toMatch(/Olvidé mi contraseña/);
  });

  it('al pedir el código deja guardada la pantalla de donde venía el alumno', async () => {
    noteVisitedPath('/clases/anatomia');
    await fillAndSubmit('nueva@x.mx');
    expect(await screen.findByText(text.signUp.codeTitle)).toBeVisible();
    expect(peekReturnPath()).toBe('/clases/anatomia');
  });

  it('sin origen no deja nada guardado', async () => {
    await fillAndSubmit('nueva@x.mx');
    expect(await screen.findByText(text.signUp.codeTitle)).toBeVisible();
    expect(peekReturnPath()).toBeNull();
  });
});

describe('SignUpScreen, textos legales', () => {
  it('enlaza a los Términos y al Aviso de privacidad junto al botón', () => {
    render(
      <MemoryRouter initialEntries={[text.paths.signUp]}>
        <Routes>
          <Route path={text.paths.signUp} element={<SignUpScreen />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /Términos y condiciones/ })).toHaveAttribute(
      'href',
      '/terminos',
    );
    expect(screen.getByRole('link', { name: /Aviso de privacidad/ })).toHaveAttribute(
      'href',
      '/privacidad',
    );
  });
});

describe('SignUpScreen con Google y Apple', () => {
  const show = () =>
    render(
      <MemoryRouter initialEntries={[text.paths.signUp]}>
        <Routes>
          <Route path={text.paths.signUp} element={<SignUpScreen />} />
        </Routes>
      </MemoryRouter>,
    );

  it('sin banderas no hay botones de proveedor ni separador', () => {
    show();
    expect(screen.queryByRole('button', { name: accountsText.signup.google })).toBeNull();
    expect(screen.queryByRole('button', { name: accountsText.signup.apple })).toBeNull();
    expect(screen.queryByText(text.providers.or)).toBeNull();
  });

  it('Apple no pide la casilla de mayoría de edad y el aviso legal sigue a la vista', async () => {
    const user = userEvent.setup();
    writeStoredFlags({ googleSignIn: true, appleSignIn: true });
    show();
    expect(screen.getByRole('button', { name: accountsText.signup.google })).toBeVisible();
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: accountsText.signup.apple }));
    expect(fake.oauthRequests).toEqual([{ provider: 'apple', redirectTo: redirectUrl() }]);
    expect(screen.queryByText(text.signUp.adultError(MINIMUM_AGE))).toBeNull();
    expect(screen.getByRole('link', { name: /Aviso de privacidad/ })).toBeVisible();
    // El correo y la contraseña no viajan
    expect(fake.signUps).toEqual([]);
  });

  it('Google lleva su proveedor y la dirección de regreso de la app', async () => {
    const user = userEvent.setup();
    writeStoredFlags({ googleSignIn: true });
    show();
    expect(screen.queryByRole('button', { name: accountsText.signup.apple })).toBeNull();
    await user.click(screen.getByRole('button', { name: accountsText.signup.google }));
    expect(fake.oauthRequests).toEqual([{ provider: 'google', redirectTo: redirectUrl() }]);
  });
});
