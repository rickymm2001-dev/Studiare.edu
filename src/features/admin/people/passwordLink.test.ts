// @vitest-environment jsdom
// Mandar otra vez el correo para crear o cambiar la contraseña desde Personas. Va por el mismo camino que Olvidé mi
// contraseña en la entrada, con el correo limpio y la misma dirección de regreso, y nunca lanza. También la espera
// entre dos envíos a la misma cuenta. Todos los datos son de prueba
import { afterEach, describe, expect, it, vi } from 'vitest';
import { redirectUrl } from '@/features/access/accessHelpers';
import {
  PASSWORD_LINK_COOLDOWN_MS,
  canSendPasswordLink,
  clearPasswordLinkCooldowns,
  cooldownLeft,
  markPasswordLinkSent,
  secondsLeft,
  sendPasswordLink,
} from './passwordLink';

const cloud = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('@/data/cloud/client', () => ({ loadCloud: cloud.load }));

const withReset = (reset: (...args: unknown[]) => Promise<unknown>) => ({
  auth: { resetPasswordForEmail: vi.fn(reset) },
});

afterEach(() => {
  cloud.load.mockReset();
  clearPasswordLinkCooldowns();
});

describe('sendPasswordLink', () => {
  it('manda el correo de Olvidé mi contraseña, con el correo limpio y la misma dirección de regreso', async () => {
    const client = withReset(() => Promise.resolve({ data: {}, error: null }));
    cloud.load.mockResolvedValue(client);
    await expect(sendPasswordLink('  Alumna@Ejemplo.MX ')).resolves.toEqual({ ok: true });
    expect(client.auth.resetPasswordForEmail).toHaveBeenCalledTimes(1);
    expect(client.auth.resetPasswordForEmail).toHaveBeenCalledWith('alumna@ejemplo.mx', {
      redirectTo: redirectUrl(),
    });
    // La raíz de la app, igual que en la pantalla de entrada
    expect(redirectUrl()).toBe(
      new URL(import.meta.env.BASE_URL, window.location.origin).toString(),
    );
  });

  it('sin la nube no manda nada y lo dice', async () => {
    cloud.load.mockResolvedValue(null);
    await expect(sendPasswordLink('alumna@ejemplo.mx')).resolves.toEqual({
      ok: false,
      reason: 'no_cloud',
    });
  });

  it('el tope de correos de Supabase sale como rate_limited', async () => {
    cloud.load.mockResolvedValue(
      withReset(() =>
        Promise.resolve({ data: null, error: { status: 429, code: 'over_email_send_rate_limit' } }),
      ),
    );
    await expect(sendPasswordLink('alumna@ejemplo.mx')).resolves.toEqual({
      ok: false,
      reason: 'rate_limited',
    });
  });

  it('cualquier otro error sale como failed, sin lanzar', async () => {
    cloud.load.mockResolvedValue(
      withReset(() => Promise.resolve({ data: null, error: { status: 500 } })),
    );
    await expect(sendPasswordLink('alumna@ejemplo.mx')).resolves.toEqual({
      ok: false,
      reason: 'failed',
    });
    cloud.load.mockRejectedValue(new Error('sin red'));
    await expect(sendPasswordLink('alumna@ejemplo.mx')).resolves.toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('quién manda el enlace', () => {
  it('solo un administrador o el dueño', () => {
    expect(canSendPasswordLink('admin')).toBe(true);
    expect(canSendPasswordLink('owner')).toBe(true);
    expect(canSendPasswordLink('instructor')).toBe(false);
    expect(canSendPasswordLink('physician')).toBe(false);
    expect(canSendPasswordLink('student')).toBe(false);
  });
});

describe('la espera entre dos envíos', () => {
  const ID = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
  const OTHER = 'b2222222-5b7a-4a52-9d1e-0a1b2c3d4e5f';

  it('sin envío previo no hay espera', () => {
    expect(cooldownLeft(ID, 1_000_000)).toBe(0);
  });

  it('dura un minuto desde el último envío y solo para esa cuenta', () => {
    markPasswordLinkSent(ID, 1_000_000);
    expect(cooldownLeft(ID, 1_000_000)).toBe(PASSWORD_LINK_COOLDOWN_MS);
    expect(cooldownLeft(ID, 1_000_000 + 45_000)).toBe(15_000);
    expect(cooldownLeft(ID, 1_000_000 + PASSWORD_LINK_COOLDOWN_MS)).toBe(0);
    expect(cooldownLeft(OTHER, 1_000_000)).toBe(0);
    expect(PASSWORD_LINK_COOLDOWN_MS).toBe(60_000);
  });

  it('un reloj atrasado no la alarga más de un minuto', () => {
    markPasswordLinkSent(ID, 1_000_000);
    expect(cooldownLeft(ID, 500_000)).toBe(PASSWORD_LINK_COOLDOWN_MS);
  });

  it('los segundos se redondean hacia arriba', () => {
    expect(secondsLeft(15_000)).toBe(15);
    expect(secondsLeft(14_001)).toBe(15);
    expect(secondsLeft(1)).toBe(1);
    expect(secondsLeft(0)).toBe(0);
  });
});
