import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  confirmRecoveryLink,
  endPasswordRecovery,
  hasPendingRecoveryLink,
  hasRecoveryArrival,
  hasRecoveryLapsed,
  hasRecoveryLink,
  isPasswordRecoveryActive,
  isRecentRecoverySession,
  isRecoveryLinkUrl,
  lapsePendingRecovery,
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

describe('precedencia de parámetros', () => {
  it('la consulta pisa al fragmento y type se combina, como en el SDK', () => {
    expect(isRecoveryLinkUrl('https://x.mx/?type=recovery#access_token=abc')).toBe(true);
    expect(isRecoveryLinkUrl('https://x.mx/?type=signup#access_token=abc&type=recovery')).toBe(
      false,
    );
  });
});

describe('token pendiente del enlace', () => {
  const href = 'https://studiare.com.mx/#access_token=abc&type=recovery';
  it('la dirección solo deja un token pendiente. Frena el reclamo pero no marca verificado', () => {
    const listener = vi.fn();
    const stop = subscribeRecoveryLink(listener);
    noteRecoveryLinkInUrl(href);
    expect(hasPendingRecoveryLink()).toBe(true);
    expect(hasRecoveryLink()).toBe(false);
    expect(hasRecoveryArrival()).toBe(false);
    expect(isPasswordRecoveryActive()).toBe(true);
    // Anotar el mismo token otra vez no avisa dos veces
    noteRecoveryLinkInUrl(href);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });
  it('solo se verifica con el mismo token, comparado de forma estricta', () => {
    expect(confirmRecoveryLink('abc')).toBe(false);
    noteRecoveryLinkInUrl(href);
    expect(confirmRecoveryLink(undefined)).toBe(false);
    expect(confirmRecoveryLink('')).toBe(false);
    expect(confirmRecoveryLink('otro')).toBe(false);
    expect(hasRecoveryLink()).toBe(false);
    expect(confirmRecoveryLink('abc')).toBe(true);
    expect(hasRecoveryLink()).toBe(true);
    expect(hasRecoveryArrival()).toBe(true);
  });
  it('si nunca se verifica, se descarta y queda como vencido', () => {
    noteRecoveryLinkInUrl(href);
    lapsePendingRecovery();
    expect(hasPendingRecoveryLink()).toBe(false);
    expect(hasRecoveryLapsed()).toBe(true);
    expect(hasRecoveryArrival()).toBe(true);
    expect(isPasswordRecoveryActive()).toBe(false);
    // Ya verificado no se descarta
    endPasswordRecovery();
    noteRecoveryLinkInUrl(href);
    confirmRecoveryLink('abc');
    lapsePendingRecovery();
    expect(hasRecoveryLapsed()).toBe(false);
    expect(hasRecoveryLink()).toBe(true);
  });
  it('endPasswordRecovery limpia pendiente y verificado', () => {
    noteRecoveryLinkInUrl(href);
    confirmRecoveryLink('abc');
    endPasswordRecovery();
    expect(hasRecoveryLink()).toBe(false);
    expect(hasPendingRecoveryLink()).toBe(false);
    expect(confirmRecoveryLink('abc')).toBe(false);
  });
  it('una dirección normal no marca nada', () => {
    noteRecoveryLinkInUrl('https://studiare.com.mx/');
    expect(hasPendingRecoveryLink()).toBe(false);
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
