// La bandera alumniReviews. Apagada en desarrollo y demo y prendida en producción como en el servidor, que es el que
// manda. Solo existe en pregrado
import { describe, expect, it } from 'vitest';
import { APP_ENVS, FEATURE_FLAGS, isFeatureEnabled, resolveFlag } from './featureFlags';

describe('alumniReviews', () => {
  it('nace apagada en desarrollo y demo, prendida en producción, y el servidor la cambia', () => {
    for (const appEnv of APP_ENVS) {
      const base = { appEnv, audience: 'pregrado' } as const;
      expect(isFeatureEnabled('alumniReviews', { ...base, stored: null })).toBe(
        appEnv === 'production',
      );
    }
    const demo = { appEnv: 'demo', audience: 'pregrado' } as const;
    expect(isFeatureEnabled('alumniReviews', { ...demo, stored: { alumniReviews: true } })).toBe(
      true,
    );
    const on = { appEnv: 'production', audience: 'pregrado' } as const;
    expect(isFeatureEnabled('alumniReviews', { ...on, stored: { alumniReviews: false } })).toBe(
      false,
    );
  });

  it('en la construcción del ENARM no se prende ni con la copia del servidor', () => {
    expect(resolveFlag(FEATURE_FLAGS.alumniReviews, 'development', true, 'enarm')).toBe(false);
  });
});
