// @vitest-environment jsdom
// Entrar con contraseña (A1). Un equipo registrado entra directo, uno nuevo pide el código del correo y
// un tercero se rechaza. Con un cliente de Supabase mínimo, solo con lo que usa la pantalla
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAccess } from '@/app/accessState';
import { isSignInCheckActive } from '@/data/cloud/signInHold';
import { accessLaneText } from '@/i18n/lanes/access';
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
  navigate.mockClear();
  recheck.mockClear();
  useAccess.getState().setRecheck(recheck);
});
afterEach(() => {
  cleanup();
  holder.cloud = null;
  useAccess.getState().setRecheck(null);
});

describe('SignInScreen', () => {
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
    expect(cloud.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(cloud.auth.signInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'ana@x.mx',
        options: expect.objectContaining({ shouldCreateUser: false }) as unknown,
      }),
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it('con dos equipos registrados rechaza el tercero y cierra la sesión', async () => {
    const cloud = stubCloud('full');
    await fillAndSubmit();
    expect(await screen.findByText(text.newDevice.full.title)).toBeVisible();
    expect(cloud.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(navigate).not.toHaveBeenCalled();
    // El aviso al administrador sale con la sesión todavía abierta, antes de cerrarla
    const names = cloud.rpc.mock.calls.map((call) => call[0] as string);
    expect(names).toContain('log_rejected_claim');
    const reportOrder =
      cloud.rpc.mock.invocationCallOrder[names.indexOf('log_rejected_claim')] ?? 0;
    const signOutOrder = cloud.auth.signOut.mock.invocationCallOrder[0] ?? 0;
    expect(reportOrder).toBeLessThan(signOutOrder);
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
});
