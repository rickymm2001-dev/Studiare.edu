// @vitest-environment jsdom
// Cambiar el correo de la cuenta. Detrás de la bandera accountEmailChange, apagada por omisión. Prendida pide el correo
// nuevo y la contraseña actual, comprueba la contraseña antes de pedir el cambio y explica que falta confirmar
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { accessLaneText } from '@/i18n/lanes/access';

const flags = vi.hoisted(() => ({ emailChange: true }));
vi.mock('@/config/featureFlags', () => ({
  isFeatureEnabled: (name: string) => name === 'accountEmailChange' && flags.emailChange,
}));
const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  updateUser: vi.fn(),
}));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => null,
  cloudConfigured: () => false,
  loadCloud: () => Promise.resolve({ auth }),
}));

import { ChangeEmailScreen } from './ChangeEmailScreen';

const copy = accessLaneText.changeEmail;
const linked = (provider: string) =>
  ({
    status: 'linked',
    identity: { authId: 'a', email: 'ana@x.mx', role: 'student', provider },
  }) as unknown as ReturnType<typeof useCloud.getState>['state'];

function show(provider = 'email') {
  useCloud.setState({ state: linked(provider) });
  render(
    <MemoryRouter>
      <ChangeEmailScreen />
    </MemoryRouter>,
  );
}

function fill(email: string, password: string) {
  fireEvent.change(screen.getByLabelText(copy.next), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(copy.password, { exact: true }), {
    target: { value: password },
  });
  fireEvent.click(screen.getByRole('button', { name: copy.submit }));
}

afterEach(() => {
  cleanup();
  flags.emailChange = true;
  auth.signInWithPassword.mockReset();
  auth.updateUser.mockReset();
  useCloud.setState({ state: { status: 'off' } });
});

describe('ChangeEmailScreen', () => {
  it('con la bandera apagada no hay forma, solo el aviso y la salida a Ayuda', () => {
    flags.emailChange = false;
    show();
    expect(screen.getByText(copy.off.title)).toBeVisible();
    expect(screen.getByRole('link', { name: copy.off.action })).toHaveAttribute('href', '/ayuda');
    expect(screen.queryByLabelText(copy.next)).toBeNull();
  });

  it('explica antes de pedir nada que llega un correo de confirmación y que el de ahora sigue hasta confirmar', () => {
    show();
    expect(screen.getByText(copy.currentEmail('ana@x.mx'))).toBeVisible();
    for (const line of copy.before) expect(screen.getByText(line)).toBeVisible();
    expect(screen.getByLabelText(copy.next)).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText(copy.password, { exact: true })).toHaveAttribute(
      'autocomplete',
      'current-password',
    );
  });

  it('comprueba la contraseña, pide el cambio con el correo limpio y dice que falta confirmar', async () => {
    auth.signInWithPassword.mockResolvedValue({ error: null });
    auth.updateUser.mockResolvedValue({
      data: { user: { email: 'ana@x.mx', new_email: 'nueva@x.mx' } },
      error: null,
    });
    show();
    fill('  Nueva@X.mx ', 'clave-actual-1');
    expect(await screen.findByText(copy.sent('nueva@x.mx'))).toBeVisible();
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'ana@x.mx',
      password: 'clave-actual-1',
    });
    expect(auth.updateUser).toHaveBeenCalledWith(
      { email: 'nueva@x.mx' },
      { emailRedirectTo: expect.any(String) as string },
    );
  });

  it('con la contraseña mal no pide el cambio', async () => {
    auth.signInWithPassword.mockResolvedValue({
      error: { status: 400, code: 'invalid_credentials' },
    });
    show();
    fill('nueva@x.mx', 'otra-clave-1');
    expect(await screen.findByText(copy.errors.wrong_current)).toBeVisible();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('no manda nada con un correo mal escrito, con el mismo correo o sin contraseña', async () => {
    show();
    fill('no-es-correo', '');
    expect(await screen.findByText(accessLaneText.email.invalid)).toBeVisible();
    expect(screen.getByText(accessLaneText.password.required)).toBeVisible();
    fill('ANA@x.mx', 'clave-actual-1');
    await waitFor(() => {
      expect(screen.getByText(copy.errors.same_email)).toBeVisible();
    });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('una cuenta de Google no ve la forma, porque su correo es el de Google', () => {
    show('google');
    expect(screen.getByText(copy.provider.title)).toBeVisible();
    expect(screen.queryByLabelText(copy.next)).toBeNull();
  });

  it('sin sesión manda a entrar', () => {
    render(
      <MemoryRouter>
        <ChangeEmailScreen />
      </MemoryRouter>,
    );
    expect(screen.getByText(copy.signedOut)).toBeVisible();
    expect(screen.getByRole('link', { name: accessLaneText.signIn.submit })).toHaveAttribute(
      'href',
      accessLaneText.paths.signIn,
    );
  });

  it('los textos van sin dos puntos', () => {
    const all = [
      copy.title,
      copy.description,
      copy.currentEmail('a@x.mx'),
      copy.nextHint,
      ...copy.before,
      copy.sent('a@x.mx'),
      copy.changed,
      copy.off.title,
      copy.off.body,
      copy.provider.title,
      copy.provider.body,
      ...Object.values(copy.errors).filter((value) => value !== copy.errors.email_rate_limited),
    ];
    for (const value of all) expect(value).not.toMatch(/[:!¡]/);
  });
});
