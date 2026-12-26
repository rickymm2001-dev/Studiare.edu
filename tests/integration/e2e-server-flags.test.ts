// La ayuda de las e2e de nube que aplica las banderas del servidor (reloadWithServerFlags) espera la copia que tiene el
// Supabase simulado y no cualquiera. Con una copia vieja de antes, esperar "alguna copia" pasaba al momento y recargaba
// antes de que llegara la nueva, y la prueba seguía con las banderas viejas y el aviso encima. Aquí, sin navegador, que la
// comparación diga lo mismo que la app al copiar las banderas (mirrorRemoteFlags). Todo es simulado
import { describe, expect, it } from 'vitest';
import { storedCopyMatchesServer } from '../e2e/support/serverFlags';

const copy = (flags: Record<string, unknown>) => JSON.stringify(flags);

describe('la copia del navegador frente a las banderas del servidor simulado', () => {
  it('una copia vieja no cuenta como la del servidor', () => {
    const old = copy({ expressWallets: false, freeTrial: true, cashPasses: true });
    expect(
      storedCopyMatchesServer(old, { expressWallets: true, freeTrial: true, cashPasses: true }),
    ).toBe(false);
  });

  it('sin copia todavía no llega', () => {
    expect(storedCopyMatchesServer(null, { cloudBank: true })).toBe(false);
  });

  it('la copia del servidor cuenta, sin importar el orden ni las banderas que este build no conoce', () => {
    const stored = copy({ freeTrial: true, cloudBank: true });
    expect(
      storedCopyMatchesServer(stored, { cloudBank: true, freeTrial: true, bandera_futura: true }),
    ).toBe(true);
  });

  it('sin la clave en el servidor vale no tener copia, igual que con la clave vacía', () => {
    expect(storedCopyMatchesServer(null, undefined)).toBe(true);
    expect(storedCopyMatchesServer(null, {})).toBe(true);
    expect(storedCopyMatchesServer(copy({ cloudBank: true }), undefined)).toBe(false);
  });

  it('un valor del servidor con otro formato nunca llega a la copia, así que nunca coincide', () => {
    expect(storedCopyMatchesServer(copy({ cloudBank: true }), { cloudBank: 'sí' })).toBe(false);
    expect(storedCopyMatchesServer(null, { cloudBank: 'sí' })).toBe(false);
  });

  it('una copia que no se entiende cuenta como ninguna', () => {
    expect(storedCopyMatchesServer('{roto', undefined)).toBe(true);
    expect(storedCopyMatchesServer('{roto', { cloudBank: true })).toBe(false);
  });
});
