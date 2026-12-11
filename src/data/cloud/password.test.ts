import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  changePassword,
  passwordProblem,
  requestDeviceCode,
  requestPasswordReset,
  resendSignupCode,
  signInWithPassword,
  signUpWithPassword,
  updatePassword,
  verifyAccessCode,
} from './password';

type Fn = ReturnType<typeof vi.fn>;
/** Un cliente con solo el módulo de auth que usa password.ts. Cada método responde lo que se le pida */
function authStub(methods: Record<string, Fn>): SupabaseClient {
  return { auth: methods } as unknown as SupabaseClient;
}
const failure = (status: number, code = ''): { error: { status: number; code: string } } => ({
  error: { status, code },
});

describe('passwordProblem', () => {
  it('pide 10 caracteres, una letra y un número', () => {
    expect(passwordProblem('corta1')).toBe('short');
    expect(passwordProblem('sololetrasaqui')).toBe('weak');
    expect(passwordProblem('1234567890123')).toBe('weak');
    expect(passwordProblem('letras-y-numeros-1')).toBeNull();
  });
  it('rechaza más de 72 bytes, no letras', () => {
    expect(passwordProblem(`${'a'.repeat(72)}1`)).toBe('long');
    // 40 letras con acento son 80 bytes aunque sean 40 caracteres
    expect(passwordProblem(`${'á'.repeat(40)}1`)).toBe('long');
  });
  it('rechaza el correo como contraseña', () => {
    expect(passwordProblem('ana1234567@ejemplo.mx', 'Ana1234567@Ejemplo.mx')).toBe('same_as_email');
  });
});

describe('signUpWithPassword', () => {
  const input = { email: 'a@b.mx', password: 'clave-larga-1', redirectTo: 'https://x.mx/' };
  it('pide el código si no abrió sesión', async () => {
    const signUp = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
    await expect(signUpWithPassword(authStub({ signUp }), input)).resolves.toEqual({
      ok: true,
      needsCode: true,
    });
  });
  it('no pide código si la sesión ya abrió', async () => {
    const signUp = vi.fn().mockResolvedValue({ data: { session: {} }, error: null });
    await expect(signUpWithPassword(authStub({ signUp }), input)).resolves.toEqual({
      ok: true,
      needsCode: false,
    });
  });
  it('reconoce un correo que ya tiene cuenta por su usuario sin identidades', async () => {
    const signUp = vi
      .fn()
      .mockResolvedValue({ data: { user: { identities: [] }, session: null }, error: null });
    await expect(signUpWithPassword(authStub({ signUp }), input)).resolves.toEqual({
      ok: false,
      reason: 'already_registered',
    });
  });
  it('una cuenta sin confirmar trae identidades y sigue pidiendo el código', async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: { identities: [{ provider: 'email' }] }, session: null },
      error: null,
    });
    await expect(signUpWithPassword(authStub({ signUp }), input)).resolves.toEqual({
      ok: true,
      needsCode: true,
    });
  });
  it('distingue la invitación, la contraseña débil, el límite y el fallo', async () => {
    const reasons: string[] = [];
    for (const error of [
      { status: 403, code: 'unexpected_failure', message: 'invitation_required' },
      { status: 422, code: 'weak_password' },
      { status: 429, code: '' },
      { status: 500, code: '' },
    ]) {
      const signUp = vi.fn().mockResolvedValue({ data: { session: null }, error });
      const result = await signUpWithPassword(authStub({ signUp }), input);
      reasons.push(result.ok ? 'ok' : result.reason);
    }
    expect(reasons).toEqual(['invitation_required', 'weak_password', 'rate_limited', 'failed']);
  });
  it('el tope de correos por hora (over_email_send_rate_limit) se distingue del de intentos', async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { session: null },
      ...failure(429, 'over_email_send_rate_limit'),
    });
    await expect(signUpWithPassword(authStub({ signUp }), input)).resolves.toEqual({
      ok: false,
      reason: 'email_rate_limited',
    });
  });
  it('no lanza si la red falla', async () => {
    const signUp = vi.fn().mockRejectedValue(new Error('red'));
    await expect(signUpWithPassword(authStub({ signUp }), input)).resolves.toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('signInWithPassword', () => {
  const input = { email: 'a@b.mx', password: 'clave-larga-1' };
  it('entra con credenciales buenas', async () => {
    const fn = vi.fn().mockResolvedValue({ data: {}, error: null });
    await expect(signInWithPassword(authStub({ signInWithPassword: fn }), input)).resolves.toEqual({
      ok: true,
    });
  });
  it('da un motivo por cada falla', async () => {
    const cases: [ReturnType<typeof failure>, string][] = [
      [failure(400, 'invalid_credentials'), 'invalid_credentials'],
      [failure(400, 'email_not_confirmed'), 'email_not_confirmed'],
      [failure(429), 'rate_limited'],
      [failure(500), 'failed'],
    ];
    for (const [reply, reason] of cases) {
      const fn = vi.fn().mockResolvedValue({ data: {}, ...reply });
      await expect(
        signInWithPassword(authStub({ signInWithPassword: fn }), input),
      ).resolves.toEqual({ ok: false, reason });
    }
  });
});

describe('verifyAccessCode', () => {
  it('no llama al servidor con un código mal formado', async () => {
    const verifyOtp = vi.fn();
    const result = await verifyAccessCode(authStub({ verifyOtp }), {
      email: 'a@b.mx',
      code: '12ab',
      purpose: 'email',
    });
    expect(result).toEqual({ ok: false, reason: 'invalid' });
    expect(verifyOtp).not.toHaveBeenCalled();
  });
  it('manda el tipo que se pidió y exige sesión', async () => {
    const verifyOtp = vi.fn().mockResolvedValue({ data: { session: {} }, error: null });
    await verifyAccessCode(authStub({ verifyOtp }), {
      email: 'a@b.mx',
      code: '123456',
      purpose: 'recovery',
    });
    expect(verifyOtp).toHaveBeenCalledWith({
      email: 'a@b.mx',
      token: '123456',
      type: 'recovery',
    });
    const none = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
    await expect(
      verifyAccessCode(authStub({ verifyOtp: none }), {
        email: 'a@b.mx',
        code: '123456',
        purpose: 'signup',
      }),
    ).resolves.toEqual({ ok: false, reason: 'failed' });
  });
  it('un 4xx es código inválido y un 429 es límite', async () => {
    const run = async (status: number) => {
      const verifyOtp = vi.fn().mockResolvedValue({ data: { session: null }, ...failure(status) });
      return verifyAccessCode(authStub({ verifyOtp }), {
        email: 'a@b.mx',
        code: '123456',
        purpose: 'email',
      });
    };
    await expect(run(403)).resolves.toEqual({ ok: false, reason: 'invalid' });
    await expect(run(429)).resolves.toEqual({ ok: false, reason: 'rate_limited' });
    await expect(run(500)).resolves.toEqual({ ok: false, reason: 'failed' });
  });
});

describe('requestDeviceCode y requestPasswordReset', () => {
  it('el código de equipo nuevo nunca crea una cuenta', async () => {
    const signInWithOtp = vi.fn().mockResolvedValue({ error: null });
    await requestDeviceCode(authStub({ signInWithOtp }), {
      email: 'a@b.mx',
      redirectTo: 'https://x.mx/',
    });
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: 'a@b.mx',
      options: { shouldCreateUser: false, emailRedirectTo: 'https://x.mx/' },
    });
  });
  it('el código de equipo nuevo y el reenvío distinguen el tope de correos por hora', async () => {
    const limited = vi.fn().mockResolvedValue(failure(429, 'over_email_send_rate_limit'));
    await expect(
      requestDeviceCode(authStub({ signInWithOtp: limited }), {
        email: 'a@b.mx',
        redirectTo: 'https://x.mx/',
      }),
    ).resolves.toEqual({ ok: false, reason: 'email_rate_limited' });
    await expect(
      resendSignupCode(authStub({ resend: limited }), {
        email: 'a@b.mx',
        redirectTo: 'https://x.mx/',
      }),
    ).resolves.toEqual({ ok: false, reason: 'email_rate_limited' });
    const attempts = vi.fn().mockResolvedValue(failure(429, 'over_request_rate_limit'));
    await expect(
      resendSignupCode(authStub({ resend: attempts }), {
        email: 'a@b.mx',
        redirectTo: 'https://x.mx/',
      }),
    ).resolves.toEqual({ ok: false, reason: 'rate_limited' });
  });
  it('recuperar contesta ok y traduce el límite', async () => {
    const ok = vi.fn().mockResolvedValue({ error: null });
    await expect(
      requestPasswordReset(authStub({ resetPasswordForEmail: ok }), {
        email: 'a@b.mx',
        redirectTo: 'https://x.mx/',
      }),
    ).resolves.toEqual({ ok: true });
    const limited = vi.fn().mockResolvedValue(failure(429));
    await expect(
      requestPasswordReset(authStub({ resetPasswordForEmail: limited }), {
        email: 'a@b.mx',
        redirectTo: 'https://x.mx/',
      }),
    ).resolves.toEqual({ ok: false, reason: 'rate_limited' });
  });
});

describe('updatePassword y changePassword', () => {
  it('traduce los códigos de updateUser', async () => {
    const run = async (code: string, status = 422) => {
      const updateUser = vi.fn().mockResolvedValue(failure(status, code));
      return updatePassword(authStub({ updateUser }), 'clave-nueva-1');
    };
    await expect(run('weak_password')).resolves.toEqual({ ok: false, reason: 'weak_password' });
    await expect(run('same_password')).resolves.toEqual({ ok: false, reason: 'same_password' });
    await expect(run('reauthentication_needed')).resolves.toEqual({
      ok: false,
      reason: 'needs_recent_login',
    });
    await expect(run('', 429)).resolves.toEqual({ ok: false, reason: 'rate_limited' });
  });
  it('comprueba la contraseña actual antes de cambiarla', async () => {
    const updateUser = vi.fn().mockResolvedValue({ error: null });
    const wrong = vi.fn().mockResolvedValue({ data: {}, ...failure(400, 'invalid_credentials') });
    await expect(
      changePassword(authStub({ signInWithPassword: wrong, updateUser }), {
        email: 'a@b.mx',
        current: 'mal',
        next: 'clave-nueva-1',
      }),
    ).resolves.toEqual({ ok: false, reason: 'wrong_current' });
    expect(updateUser).not.toHaveBeenCalled();

    const right = vi.fn().mockResolvedValue({ data: {}, error: null });
    await expect(
      changePassword(authStub({ signInWithPassword: right, updateUser }), {
        email: 'a@b.mx',
        current: 'bien',
        next: 'clave-nueva-1',
      }),
    ).resolves.toEqual({ ok: true });
    expect(updateUser).toHaveBeenCalledWith({ password: 'clave-nueva-1' });
  });
});
