// La bandera alumniReviews. Apagada por omisión en los tres entornos, solo existe en pregrado y el servidor la prende
import { describe, expect, it } from 'vitest';
import { APP_ENVS, FEATURE_FLAGS, isFeatureEnabled, resolveFlag } from './featureFlags';

describe('alumniReviews', () => {
  it('nace apagada en desarrollo, demo y producción, y el servidor la prende', () => {
    for (const appEnv of APP_ENVS) {
      const base = { appEnv, audience: 'pregrado' } as const;
      expect(isFeatureEnabled('alumniReviews', { ...base, stored: null })).toBe(false);
    }
    const on = { appEnv: 'production', audience: 'pregrado' } as const;
    expect(isFeatureEnabled('alumniReviews', { ...on, stored: { alumniReviews: true } })).toBe(
      true,
    );
  });

  it('en la construcción del ENARM no se prende ni con la copia del servidor', () => {
    expect(resolveFlag(FEATURE_FLAGS.alumniReviews, 'development', true, 'enarm')).toBe(false);
  });
});
