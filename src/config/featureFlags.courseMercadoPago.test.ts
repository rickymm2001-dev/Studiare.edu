// La bandera courseMercadoPago. Apagada en desarrollo y demo y prendida en producción como en el servidor, que la puede
// apagar. Solo existe en pregrado
import { describe, expect, it } from 'vitest';
import { APP_ENVS, FEATURE_FLAGS, isFeatureEnabled, resolveFlag } from './featureFlags';

describe('courseMercadoPago', () => {
  it('nace apagada en desarrollo y demo, y prendida en producción como en el servidor', () => {
    expect(FEATURE_FLAGS.courseMercadoPago.description).toBe('Cobro de cursos con Mercado Pago');
    for (const appEnv of APP_ENVS) {
      expect(FEATURE_FLAGS.courseMercadoPago.defaults[appEnv], appEnv).toBe(
        appEnv === 'production',
      );
      expect(
        isFeatureEnabled('courseMercadoPago', { appEnv, stored: null, audience: 'pregrado' }),
        appEnv,
      ).toBe(appEnv === 'production');
    }
  });

  it('es de pregrado. En la construcción del ENARM no se prende ni con la copia del servidor', () => {
    expect(FEATURE_FLAGS.courseMercadoPago.audience).toBe('pregrado');
    expect(resolveFlag(FEATURE_FLAGS.courseMercadoPago, 'production', true, 'enarm')).toBe(false);
  });

  it('el servidor la prende y la apaga con la copia de banderas, sin depender de courseCart', () => {
    const on = {
      appEnv: 'production',
      audience: 'pregrado',
      stored: { courseMercadoPago: true, courseCart: false },
    } as const;
    expect(isFeatureEnabled('courseMercadoPago', on)).toBe(true);
    expect(isFeatureEnabled('courseCart', on)).toBe(false);
    expect(
      isFeatureEnabled('courseMercadoPago', { ...on, stored: { courseMercadoPago: false } }),
    ).toBe(false);
  });
});

describe('courseWallets', () => {
  it('nace apagada en desarrollo y demo, prendida en producción como en el servidor, y es solo de pregrado', () => {
    expect(FEATURE_FLAGS.courseWallets.description).toBe(
      'Apple Pay y Google Pay en la compra de cursos',
    );
    for (const appEnv of APP_ENVS) {
      expect(FEATURE_FLAGS.courseWallets.defaults[appEnv], appEnv).toBe(appEnv === 'production');
    }
    expect(FEATURE_FLAGS.courseWallets.audience).toBe('pregrado');
    expect(resolveFlag(FEATURE_FLAGS.courseWallets, 'production', true, 'enarm')).toBe(false);
  });
});

describe('courseStripeHosted', () => {
  it('nace apagada en desarrollo y demo, prendida en producción como en el servidor, y es solo de pregrado', () => {
    for (const appEnv of APP_ENVS) {
      expect(FEATURE_FLAGS.courseStripeHosted.defaults[appEnv], appEnv).toBe(
        appEnv === 'production',
      );
    }
    expect(FEATURE_FLAGS.courseStripeHosted.audience).toBe('pregrado');
    // Prender las billeteras no abre la página de Stripe
    expect(
      isFeatureEnabled('courseStripeHosted', {
        appEnv: 'demo',
        audience: 'pregrado',
        stored: { courseWallets: true },
      }),
    ).toBe(false);
    // Y el servidor la apaga aunque producción la traiga prendida
    expect(
      isFeatureEnabled('courseStripeHosted', {
        appEnv: 'production',
        audience: 'pregrado',
        stored: { courseStripeHosted: false },
      }),
    ).toBe(false);
  });
});
