import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  endPasswordRecovery,
  hasRecoveryLink,
  isPasswordRecoveryActive,
  isRecoveryLinkUrl,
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
