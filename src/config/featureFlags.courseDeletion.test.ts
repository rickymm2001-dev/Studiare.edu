// La bandera courseDeletion. Prendida en desarrollo y demo, apagada en producción hasta aplicar su migración, y solo de pregrado
import { describe, expect, it } from 'vitest';
import { APP_ENVS, FEATURE_FLAGS, isFeatureEnabled, resolveFlag } from './featureFlags';

describe('courseDeletion', () => {
  it('nace apagada solo en producción', () => {
    for (const appEnv of APP_ENVS) {
      expect(
        isFeatureEnabled('courseDeletion', { appEnv, stored: null, audience: 'pregrado' }),
      ).toBe(appEnv !== 'production');
    }
  });

  it('es de pregrado. En la construcción del ENARM no se prende ni con la copia del servidor', () => {
    expect(FEATURE_FLAGS.courseDeletion.audience).toBe('pregrado');
    expect(resolveFlag(FEATURE_FLAGS.courseDeletion, 'development', true, 'enarm')).toBe(false);
  });

  it('el servidor la prende y la apaga con la copia de banderas', () => {
    const on = {
      appEnv: 'production',
      audience: 'pregrado',
      stored: { courseDeletion: true },
    } as const;
    expect(isFeatureEnabled('courseDeletion', on)).toBe(true);
    expect(isFeatureEnabled('courseDeletion', { ...on, stored: { courseDeletion: false } })).toBe(
      false,
    );
  });
});
