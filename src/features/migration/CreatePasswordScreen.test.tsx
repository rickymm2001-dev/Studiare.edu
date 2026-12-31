// @vitest-environment jsdom
// Crear contraseña del alumno migrado (M3). Con un cliente de Supabase mínimo, solo con lo que usa la página
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAccess } from '@/app/accessState';
import { isPasswordRecoveryActive } from '@/data/cloud/recovery';
import { accessLaneText } from '@/i18n/lanes/access';
import { accessStepsText } from '@/i18n/lanes/accessSteps';
import { contentLaneText } from '@/i18n/lanes/content';
import { migrationLaneText } from '@/i18n/lanes/migration';
import { CreatePasswordScreen } from './CreatePasswordScreen';

const text = migrationLaneText;
const access = accessLaneText;
const HASH = 'abcdef0123456789abcdef0123456789';
const PASSWORD = 'clave-larga-1';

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

interface Stub {
  verifyOtp?: unknown;
  updateUser?: unknown;
}

function stubCloud(stub: Stub = {}) {
  const cloud = {
    auth: {
      verifyOtp: vi
        .fn()
        .mockResolvedValue(stub.verifyOtp ?? { data: { session: {} }, error: null }),
      updateUser: vi.fn().mockResolvedValue(stub.updateUser ?? { data: {}, error: null }),
      resetPasswordForEmail: vi.fn().mockResolvedValue({ data: {}, error: null }),
    },
  };
  holder.cloud = cloud;
  return cloud;
}

function open(search: string) {
  return render(
    <MemoryRouter initialEntries={[`${text.paths.createPassword}${search}`]}>
      <CreatePasswordScreen />
    </MemoryRouter>,
  );
}

async function fill(user: ReturnType<typeof userEvent.setup>, again = PASSWORD) {
  await user.type(screen.getByLabelText(text.createPassword.password), PASSWORD);
  await user.type(screen.getByLabelText(text.createPassword.confirm), again);
}

const recheck = vi.fn();
beforeEach(() => {
  navigate.mockClear();
  recheck.mockClear();
  useAccess.getState().setRecheck(recheck);
});
afterEach(() => {
  cleanup();
  holder.cloud = null;
  useAccess.getState().setRecheck(null);
});

describe('CreatePasswordScreen', () => {
  it('con el enlace canjea el token al guardar, pone la contraseña y lleva a Mis cursos', async () => {
    const cloud = stubCloud();
    const user = userEvent.setup();
    open(`?token_hash=${HASH}`);
    // Abrir la página no gasta el enlace
    expect(cloud.auth.verifyOtp).not.toHaveBeenCalled();
    expect(isPasswordRecoveryActive()).toBe(true);
    await fill(user);
    await user.click(screen.getByRole('button', { name: text.createPassword.submit }));
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith(contentLaneText.paths.myCourses);
    });
    expect(cloud.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: HASH, type: 'recovery' });
    expect(cloud.auth.updateUser).toHaveBeenCalledWith({ password: PASSWORD });
  });

  it('quita el token de la dirección al abrir y aun así lo canjea al guardar', async () => {
    window.history.replaceState(null, '', `/bienvenida/crear-contrasena?token_hash=${HASH}&otro=1`);
    const cloud = stubCloud();
    const user = userEvent.setup();
    open(`?token_hash=${HASH}`);
    expect(window.location.search).not.toContain('token_hash');
    expect(window.location.search).toContain('otro=1');
    await fill(user);
    await user.click(screen.getByRole('button', { name: text.createPassword.submit }));
    await waitFor(() => {
      expect(navigate).toHaveBeenCalled();
    });
    expect(cloud.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: HASH, type: 'recovery' });
    window.history.replaceState(null, '', '/');
  });

  it('cada contraseña trae su botón de mostrar, con new-password para el gestor de contraseñas', async () => {
    const user = userEvent.setup();
    stubCloud();
    open(`?token_hash=${HASH}`);
    const password = await screen.findByLabelText(text.createPassword.password);
    const confirm = screen.getByLabelText(text.createPassword.confirm);
    const toggles = screen.getAllByRole('button', { name: access.password.show });
    expect(toggles).toHaveLength(2);
    expect(toggles[0]).toHaveAccessibleDescription(text.createPassword.password);
    expect(toggles[1]).toHaveAccessibleDescription(text.createPassword.confirm);
    await user.type(password, PASSWORD);
    await user.click(toggles[0] as HTMLElement);
    expect(password).toHaveAttribute('type', 'text');
    expect(password).toHaveAttribute('autocomplete', 'new-password');
    expect(password).toHaveValue(PASSWORD);
    expect(confirm).toHaveAttribute('type', 'password');
    expect(confirm).toHaveAttribute('autocomplete', 'new-password');
  });

  it('no manda nada con contraseñas distintas o débiles', async () => {
    const cloud = stubCloud();
    const user = userEvent.setup();
    open(`?token_hash=${HASH}`);
    await fill(user, 'otra-clave-2');
    await user.click(screen.getByRole('button', { name: text.createPassword.submit }));
    expect(await screen.findByText(text.createPassword.errors.mismatch)).toBeVisible();
    expect(cloud.auth.verifyOtp).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('un enlace vencido o ya usado pide el correo en la misma página', async () => {
    const cloud = stubCloud({
      verifyOtp: { data: {}, error: { status: 403, code: 'otp_expired' } },
    });
    const user = userEvent.setup();
    open(`?token_hash=${HASH}`);
    expect(screen.queryByRole('list', { name: accessStepsText.label })).toBeNull();
    await fill(user);
    await user.click(screen.getByRole('button', { name: text.createPassword.submit }));
    expect(await screen.findByLabelText(text.expired.email)).toBeVisible();
    expect(screen.getByRole('heading', { name: text.expired.title })).toBeVisible();
    // Desde aquí son tres pasos. Con el enlace bueno era uno solo y no se contaban
    expect(screen.getByRole('list', { name: accessStepsText.label })).toBeVisible();
    expect(cloud.auth.updateUser).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sin enlace pide el correo, manda el código y responde igual exista o no la cuenta', async () => {
    const cloud = stubCloud();
    const user = userEvent.setup();
    open('');
    // Sin enlace no se puede decir que venció
    expect(screen.getByRole('heading', { name: text.noLink.title })).toBeVisible();
    expect(screen.queryByText(text.expired.title)).toBeNull();
    await user.type(screen.getByLabelText(text.expired.email), ' Ana@x.mx ');
    await user.click(screen.getByRole('button', { name: text.expired.submit }));
    expect(await screen.findByText(text.expired.sent('ana@x.mx'))).toBeVisible();
    expect(cloud.auth.resetPasswordForEmail).toHaveBeenCalledWith('ana@x.mx', expect.anything());
    // Con el código correcto se abre la sesión y se elige la contraseña
    await user.type(screen.getByRole('textbox', { name: access.code.label }), '123456');
    await user.click(screen.getByRole('button', { name: access.code.submit }));
    await user.type(await screen.findByLabelText(text.createPassword.password), PASSWORD);
    await user.type(screen.getByLabelText(text.createPassword.confirm), PASSWORD);
    await user.click(screen.getByRole('button', { name: text.createPassword.submit }));
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith(contentLaneText.paths.myCourses);
    });
    // La sesión ya era de recuperación: el enlace no se canjea otra vez
    expect(cloud.auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(cloud.auth.verifyOtp).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'recovery', token: '123456' }),
    );
  });

  it('un correo mal escrito no manda nada', async () => {
    const cloud = stubCloud();
    const user = userEvent.setup();
    open('');
    await user.type(screen.getByLabelText(text.expired.email), 'no-es-correo');
    await user.click(screen.getByRole('button', { name: text.expired.submit }));
    expect(await screen.findByText(text.expired.emailInvalid)).toBeVisible();
    expect(cloud.auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('si la contraseña no se guarda, reintentar no canjea el enlace otra vez', async () => {
    const cloud = stubCloud({
      updateUser: { data: {}, error: { status: 422, code: 'weak_password' } },
    });
    const user = userEvent.setup();
    open(`?token_hash=${HASH}`);
    await fill(user);
    await user.click(screen.getByRole('button', { name: text.createPassword.submit }));
    expect(await screen.findByText(text.createPassword.errors.weak_password)).toBeVisible();
    cloud.auth.updateUser.mockResolvedValue({ data: {}, error: null });
    await user.click(screen.getByRole('button', { name: text.createPassword.submit }));
    await waitFor(() => {
      expect(navigate).toHaveBeenCalled();
    });
    expect(cloud.auth.verifyOtp).toHaveBeenCalledTimes(1);
  });

  it('al salir de la página quita la marca de recuperación y vuelve a revisar el acceso', () => {
    stubCloud();
    const view = open(`?token_hash=${HASH}`);
    view.unmount();
    expect(isPasswordRecoveryActive()).toBe(false);
    expect(recheck).toHaveBeenCalled();
  });
});
