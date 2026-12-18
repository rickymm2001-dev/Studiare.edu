// Cambiar el correo de la cuenta con Supabase Auth. Comprueba la contraseña actual antes de pedir el cambio y traduce
// cada respuesta a un motivo. Nunca lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { changeEmail } from './password';

const INPUT = {
  email: 'ana@x.mx',
  current: 'clave-actual-1',
  next: 'nueva@x.mx',
  redirectTo: 'https://app.ejemplo.mx/',
};

function stub(
  update: unknown = { data: { user: { email: 'ana@x.mx', new_email: 'nueva@x.mx' } }, error: null },
  signIn: unknown = { error: null },
) {
  const auth = {
    signInWithPassword: vi.fn(() => Promise.resolve(signIn)),
    updateUser: vi.fn(() =>
      update instanceof Error ? Promise.reject(update) : Promise.resolve(update),
    ),
  };
  return { cloud: { auth } as unknown as SupabaseClient, auth };
}

describe('changeEmail', () => {
  it('comprueba la contraseña actual y pide el cambio con el enlace de regreso. Queda pendiente de confirmar', async () => {
    const { cloud, auth } = stub();
    expect(await changeEmail(cloud, INPUT)).toEqual({ ok: true, pending: true });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'ana@x.mx',
      password: 'clave-actual-1',
    });
    expect(auth.updateUser).toHaveBeenCalledWith(
      { email: 'nueva@x.mx' },
      { emailRedirectTo: 'https://app.ejemplo.mx/' },
    );
  });

  it('si el proyecto no pide confirmar, el cambio ya entró', async () => {
    const { cloud } = stub({ data: { user: { email: 'nueva@x.mx' } }, error: null });
    expect(await changeEmail(cloud, INPUT)).toEqual({ ok: true, pending: false });
  });

  it('con la contraseña mal no pide el cambio', async () => {
    const { cloud, auth } = stub(undefined, {
      error: { status: 400, code: 'invalid_credentials' },
    });
    expect(await changeEmail(cloud, INPUT)).toEqual({ ok: false, reason: 'wrong_current' });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('con el mismo correo no le pide nada al servidor', async () => {
    const { cloud, auth } = stub();
    expect(await changeEmail(cloud, { ...INPUT, next: ' ANA@x.mx ' })).toEqual({
      ok: false,
      reason: 'same_email',
    });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: 422, code: 'email_exists' }, 'email_taken'],
    [{ status: 400, code: 'email_address_invalid' }, 'invalid_email'],
    [{ status: 400, code: 'email_address_not_authorized' }, 'invalid_email'],
    [{ status: 429, code: 'over_email_send_rate_limit' }, 'email_rate_limited'],
    [{ status: 429, code: 'over_request_rate_limit' }, 'rate_limited'],
    [{ status: 401, code: 'insufficient_aal' }, 'needs_mfa'],
    [{ status: 400, code: 'reauthentication_needed' }, 'needs_recent_login'],
    [{ status: 500, code: 'unexpected_failure' }, 'failed'],
  ])('traduce %o a %s', async (error, reason) => {
    const { cloud } = stub({ data: { user: null }, error });
    expect(await changeEmail(cloud, INPUT)).toEqual({ ok: false, reason });
  });

  it('una falla de red no lanza', async () => {
    const { cloud } = stub(new Error('sin red'));
    expect(await changeEmail(cloud, INPUT)).toEqual({ ok: false, reason: 'failed' });
  });
});
