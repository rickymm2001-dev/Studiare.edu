// La bandera fileCards. Apagada por omisión en los tres entornos, solo existe en pregrado y el servidor la prende
import { describe, expect, it } from 'vitest';
import { APP_ENVS, FEATURE_FLAGS, isFeatureEnabled, resolveFlag } from './featureFlags';

describe('fileCards', () => {
  it('nace apagada en desarrollo, demo y producción', () => {
    for (const appEnv of APP_ENVS) {
      expect(isFeatureEnabled('fileCards', { appEnv, stored: null, audience: 'pregrado' })).toBe(
        false,
      );
    }
  });

  it('es de pregrado. En la construcción del ENARM no se prende ni con la copia del servidor', () => {
    expect(FEATURE_FLAGS.fileCards.audience).toBe('pregrado');
    expect(resolveFlag(FEATURE_FLAGS.fileCards, 'development', true, 'enarm')).toBe(false);
  });

  it('el servidor la prende y la apaga con la copia de banderas', () => {
    const on = { appEnv: 'production', audience: 'pregrado', stored: { fileCards: true } } as const;
    expect(isFeatureEnabled('fileCards', on)).toBe(true);
    expect(isFeatureEnabled('fileCards', { ...on, stored: { fileCards: false } })).toBe(false);
  });
});
