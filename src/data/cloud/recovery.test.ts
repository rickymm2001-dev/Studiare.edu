import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  endPasswordRecovery,
  hasRecoveryLink,
  isPasswordRecoveryActive,
  isFailedLinkUrl,
  isRecentRecoverySession,
  isRecoveryLinkUrl,
  hasRecoveryArrival,
  markRecoveryLink,
  noteRecoveryLinkInUrl,
  subscribeRecoveryLink,
} from './recovery';

afterEach(() => {
  endPasswordRecovery();
});

describe('isRecoveryLinkUrl', () => {
  it('reconoce el regreso del enlace de recuperación en el fragmento', () => {
    expect(
      isRecoveryLinkUrl('https://studiare.com.mx/#access_token=abc&refresh_token=d&type=recovery'),
    ).toBe(true);
  });
  it('no confunde otros enlaces ni direcciones normales', () => {
    expect(isRecoveryLinkUrl('https://studiare.com.mx/#access_token=abc&type=magiclink')).toBe(
      false,
    );
    expect(isRecoveryLinkUrl('https://studiare.com.mx/#type=recovery')).toBe(false);
    expect(isRecoveryLinkUrl('https://studiare.com.mx/acceso/entrar')).toBe(false);
    expect(isRecoveryLinkUrl('no es una dirección')).toBe(false);
  });
});

describe('marca de llegada por enlace', () => {
  it('la dirección con type=recovery pone las dos marcas y avisa a quien escucha', () => {
    const listener = vi.fn();
    const stop = subscribeRecoveryLink(listener);
    noteRecoveryLinkInUrl('https://studiare.com.mx/#access_token=abc&type=recovery');
    expect(hasRecoveryLink()).toBe(true);
    expect(isPasswordRecoveryActive()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    // Marcar dos veces no avisa dos veces
    markRecoveryLink();
    expect(listener).toHaveBeenCalledTimes(1);
    endPasswordRecovery();
    expect(hasRecoveryLink()).toBe(false);
    expect(isPasswordRecoveryActive()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });
  it('una dirección normal no marca nada', () => {
    noteRecoveryLinkInUrl('https://studiare.com.mx/');
    expect(hasRecoveryLink()).toBe(false);
    expect(isPasswordRecoveryActive()).toBe(false);
  });
});

function token(amr: unknown): string {
  const encode = (value: unknown) =>
    btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return [encode({ alg: 'HS256' }), encode({ sub: 'u', amr }), 'firma'].join('.');
}

describe('isRecentRecoverySession', () => {
  const now = 1_800_000_000_000;
  const seconds = now / 1000;
  it('acepta una sesión nacida hace poco de un enlace o código del correo', () => {
    expect(
      isRecentRecoverySession(token([{ method: 'recovery', timestamp: seconds - 60 }]), now),
    ).toBe(true);
    expect(isRecentRecoverySession(token([{ method: 'otp', timestamp: seconds - 60 }]), now)).toBe(
      true,
    );
  });
  it('rechaza una sesión normal, una vieja o un token que no se entiende', () => {
    expect(
      isRecentRecoverySession(token([{ method: 'password', timestamp: seconds - 60 }]), now),
    ).toBe(false);
    expect(
      isRecentRecoverySession(token([{ method: 'recovery', timestamp: seconds - 7200 }]), now),
    ).toBe(false);
    expect(isRecentRecoverySession(token([{ method: 'recovery' }]), now)).toBe(false);
    expect(isRecentRecoverySession(token(undefined), now)).toBe(false);
    expect(isRecentRecoverySession('basura', now)).toBe(false);
    expect(isRecentRecoverySession(null, now)).toBe(false);
  });
});

describe('enlace vencido', () => {
  it('se reconoce por el error de la dirección y lleva a recuperar sin frenar al puente', () => {
    const href = 'https://studiare.com.mx/#error=access_denied&error_code=otp_expired';
    expect(isFailedLinkUrl(href)).toBe(true);
    noteRecoveryLinkInUrl(href);
    expect(hasRecoveryArrival()).toBe(true);
    expect(hasRecoveryLink()).toBe(false);
    expect(isPasswordRecoveryActive()).toBe(false);
  });
});
