// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  APP_ENVS,
  FEATURE_FLAGS,
  FEATURE_FLAG_NAMES,
  FLAGS_KEY,
  RELOAD_FREE_FLAGS,
  StoredFlagsSchema,
  changedEffectiveFlags,
  changedFlagNames,
  isFeatureEnabled,
  readAppEnv,
  readStoredFlags,
  resolveFlag,
  writeStoredFlags,
  type FlagDef,
} from './featureFlags';

afterEach(() => {
  localStorage.clear();
});

describe('entorno de la app', () => {
  it('toma VITE_APP_ENV cuando es uno de los tres entornos', () => {
    for (const env of APP_ENVS) {
      expect(readAppEnv({ VITE_APP_ENV: ` ${env} `, PROD: true })).toBe(env);
    }
  });

  it('sin la variable, un build de producción es la demo publicada y lo demás es desarrollo', () => {
    expect(readAppEnv({ PROD: true })).toBe('demo');
    expect(readAppEnv({ PROD: false })).toBe('development');
    expect(readAppEnv({})).toBe('development');
    expect(readAppEnv({ VITE_APP_ENV: 'otra cosa', PROD: true })).toBe('demo');
  });
});

describe('banderas de lanzamiento', () => {
  it('cada bandera trae un valor para los tres entornos y una descripción', () => {
    expect(FEATURE_FLAG_NAMES.length).toBeGreaterThan(0);
    for (const name of FEATURE_FLAG_NAMES) {
      const flag = FEATURE_FLAGS[name];
      expect(flag.description.length).toBeGreaterThan(10);
      expect(Object.keys(flag.defaults).sort()).toEqual([...APP_ENVS].sort());
    }
  });

  it('las herramientas de demostración se ven en desarrollo y en la demo, y no en producción (5.4)', () => {
    expect(isFeatureEnabled('demoTools', { appEnv: 'development', stored: null })).toBe(true);
    expect(isFeatureEnabled('demoTools', { appEnv: 'demo', stored: null })).toBe(true);
    expect(isFeatureEnabled('demoTools', { appEnv: 'production', stored: null })).toBe(false);
    // El aviso de Versión de demostración sigue prendido en producción hasta que llegue el banco real (B11)
    expect(
      isFeatureEnabled('demoBank', { appEnv: 'production', stored: null, audience: 'enarm' }),
    ).toBe(true);
  });

  it('el aviso de Versión de demostración no existe en pregrado, que no usa el banco de muestra', () => {
    for (const appEnv of ['development', 'demo', 'production'] as const) {
      expect(
        isFeatureEnabled('demoBank', { appEnv, stored: null, audience: 'pregrado' }),
        appEnv,
      ).toBe(false);
      // Ni siquiera una copia del servidor que lo prenda
      expect(
        isFeatureEnabled('demoBank', { appEnv, stored: { demoBank: true }, audience: 'pregrado' }),
        appEnv,
      ).toBe(false);
    }
  });

  it('la prueba gratis y los pases en efectivo solo vienen prendidos en desarrollo, y el servidor los prende (B10)', () => {
    for (const flag of ['freeTrial', 'cashPasses'] as const) {
      expect(isFeatureEnabled(flag, { appEnv: 'development', stored: null }), flag).toBe(true);
      expect(isFeatureEnabled(flag, { appEnv: 'demo', stored: null }), flag).toBe(false);
      expect(isFeatureEnabled(flag, { appEnv: 'production', stored: null }), flag).toBe(false);
      expect(isFeatureEnabled(flag, { appEnv: 'production', stored: { [flag]: true } }), flag).toBe(
        true,
      );
    }
  });

  it('Mercado Pago nace apagado en todos lados y el aviso de modo prueba prendido en todos lados (B10)', () => {
    for (const appEnv of APP_ENVS) {
      expect(isFeatureEnabled('mercadoPago', { appEnv, stored: null }), appEnv).toBe(false);
      expect(isFeatureEnabled('paymentsTestMode', { appEnv, stored: null }), appEnv).toBe(true);
    }
    expect(
      isFeatureEnabled('mercadoPago', { appEnv: 'production', stored: { mercadoPago: true } }),
    ).toBe(true);
    // Al pasar a modo real el servidor lo apaga para todos
    expect(
      isFeatureEnabled('paymentsTestMode', {
        appEnv: 'production',
        stored: { paymentsTestMode: false },
      }),
    ).toBe(false);
  });

  it('Apple nace apagado en los tres entornos, sirve a las dos audiencias y lo prende el servidor', () => {
    expect(FEATURE_FLAGS.appleSignIn).not.toHaveProperty('audience');
    expect(FEATURE_FLAGS.googleSignIn).not.toHaveProperty('audience');
    for (const appEnv of APP_ENVS) {
      expect(isFeatureEnabled('appleSignIn', { appEnv, stored: null }), appEnv).toBe(false);
      expect(isFeatureEnabled('appleSignIn', { appEnv, stored: { googleSignIn: true } })).toBe(
        false,
      );
      expect(isFeatureEnabled('appleSignIn', { appEnv, stored: { appleSignIn: true } })).toBe(true);
    }
  });

  it('el segundo factor nace apagado en todos lados y Google solo en producción, y el servidor los cambia (B9)', () => {
    for (const appEnv of APP_ENVS) {
      // Sin la clave, el servidor tampoco pide segundo factor (staff_mfa_required), así que coinciden
      // Google ya está configurado y prendido en el servidor, así que en producción nace prendido como allá
      expect(isFeatureEnabled('googleSignIn', { appEnv, stored: null })).toBe(
        appEnv === 'production',
      );
      expect(isFeatureEnabled('googleSignIn', { appEnv, stored: { googleSignIn: false } })).toBe(
        false,
      );
      expect(isFeatureEnabled('requireMfa', { appEnv, stored: null })).toBe(false);
      expect(isFeatureEnabled('requireMfa', { appEnv, stored: { requireMfa: true } })).toBe(true);
      expect(isFeatureEnabled('googleSignIn', { appEnv, stored: { googleSignIn: true } })).toBe(
        true,
      );
    }
  });

  it('el banco de la nube nace apagado y el catálogo de mazos de la nube solo en producción (B11)', () => {
    for (const appEnv of APP_ENVS) {
      expect(isFeatureEnabled('cloudBank', { appEnv, stored: null }), appEnv).toBe(false);
    }
    // Ricardo abre el banco desde el servidor el día que haya 300 aprobadas (respuesta 68)
    expect(
      isFeatureEnabled('cloudBank', { appEnv: 'production', stored: { cloudBank: true } }),
    ).toBe(true);
    expect(isFeatureEnabled('deckCatalogCloud', { appEnv: 'production', stored: null })).toBe(true);
    expect(isFeatureEnabled('deckCatalogCloud', { appEnv: 'demo', stored: null })).toBe(false);
    expect(isFeatureEnabled('deckCatalogCloud', { appEnv: 'development', stored: null })).toBe(
      false,
    );
  });

  it('las cuatro banderas de B15 valen lo que dice la tabla 5.2 en cada entorno', () => {
    const table = {
      productAnalytics: { development: false, demo: false, production: true },
      errorMonitoring: { development: false, demo: false, production: true },
      guidedTour: { development: true, demo: true, production: true },
      // En producción va prendida igual que en el servidor, que ya la prendió con Resend y el dominio funcionando
      emailReminders: { development: true, demo: false, production: true },
    } as const;
    for (const [flag, expected] of Object.entries(table)) {
      for (const appEnv of APP_ENVS) {
        expect(
          isFeatureEnabled(flag as keyof typeof table, { appEnv, stored: null }),
          `${flag} en ${appEnv}`,
        ).toBe(expected[appEnv]);
      }
    }
    // El servidor puede prender o apagar cualquiera, que es como Ricardo las maneja
    expect(
      isFeatureEnabled('emailReminders', {
        appEnv: 'production',
        stored: { emailReminders: false },
      }),
    ).toBe(false);
    expect(
      isFeatureEnabled('productAnalytics', {
        appEnv: 'production',
        stored: { productAnalytics: false },
      }),
    ).toBe(false);
  });

  it('las billeteras de un toque (expressWallets) nacen apagadas en los tres entornos y se prenden escribiendo feature_flags (B17, 6.6)', () => {
    for (const appEnv of APP_ENVS) {
      expect(isFeatureEnabled('expressWallets', { appEnv, stored: null }), appEnv).toBe(false);
      expect(isFeatureEnabled('expressWallets', { appEnv, stored: {} }), appEnv).toBe(false);
      expect(FEATURE_FLAGS.expressWallets.defaults[appEnv], appEnv).toBe(false);
    }
    // Sin remoteEnable en false, el servidor la puede prender también en producción, que es como Ricardo la maneja
    expect(
      isFeatureEnabled('expressWallets', {
        appEnv: 'production',
        stored: { expressWallets: true },
      }),
    ).toBe(true);
    expect(
      isFeatureEnabled('expressWallets', {
        appEnv: 'development',
        stored: { expressWallets: true },
      }),
    ).toBe(true);
    expect('remoteEnable' in FEATURE_FLAGS.expressWallets).toBe(false);
    // La copia guardada la reconoce y una bandera que no es booleana invalida todo el objeto
    expect(StoredFlagsSchema.safeParse({ expressWallets: true }).success).toBe(true);
    expect(StoredFlagsSchema.safeParse({ expressWallets: 'true' }).success).toBe(false);
  });

  it('lo que dice el servidor manda sobre el valor del entorno', () => {
    expect(isFeatureEnabled('demoTools', { appEnv: 'demo', stored: { demoTools: false } })).toBe(
      false,
    );
    expect(
      isFeatureEnabled('demoTools', { appEnv: 'development', stored: { demoTools: false } }),
    ).toBe(false);
    expect(
      isFeatureEnabled('demoBank', { appEnv: 'production', stored: { demoBank: false } }),
    ).toBe(false);
    // Una copia sin esa bandera deja el valor del entorno
    expect(isFeatureEnabled('demoTools', { appEnv: 'production', stored: {} })).toBe(false);
  });

  it('en producción nadie prende las herramientas de demostración desde su navegador (B7)', () => {
    expect(FEATURE_FLAGS.demoTools.remoteEnable).toBe(false);
    expect(
      isFeatureEnabled('demoTools', { appEnv: 'production', stored: { demoTools: true } }),
    ).toBe(false);
    // Lo mismo con la copia que alguien escribe a mano en localStorage
    localStorage.setItem(FLAGS_KEY, JSON.stringify({ demoTools: true }));
    expect(isFeatureEnabled('demoTools', { appEnv: 'production' })).toBe(false);
    // Fuera de producción la copia sigue mandando en los dos sentidos
    expect(isFeatureEnabled('demoTools', { appEnv: 'demo', stored: { demoTools: true } })).toBe(
      true,
    );
  });

  it('una bandera sin remoteEnable se prende desde el servidor también en producción', () => {
    // Como googleSignIn o requireMfa, que se prenden desde platform_settings el día que toque
    const launch: FlagDef = {
      description: 'Bandera que se prende desde el servidor',
      defaults: { development: false, demo: false, production: false },
    };
    expect(resolveFlag(launch, 'production', true)).toBe(true);
    expect(resolveFlag(launch, 'production', false)).toBe(false);
    expect(resolveFlag(launch, 'production', undefined)).toBe(false);
    // Con remoteEnable en false la copia solo la apaga, aunque el entorno la tenga prendida
    const lockedOn: FlagDef = {
      ...launch,
      defaults: { development: true, demo: true, production: true },
      remoteEnable: false,
    };
    expect(resolveFlag(lockedOn, 'production', false)).toBe(false);
    expect(resolveFlag(lockedOn, 'production', true)).toBe(true);
    expect(resolveFlag({ ...lockedOn, defaults: launch.defaults }, 'production', true)).toBe(false);
  });

  it('sin opciones lee la copia guardada en el navegador', () => {
    expect(writeStoredFlags({ demoTools: false })).toBe(true);
    expect(isFeatureEnabled('demoTools', { appEnv: 'development' })).toBe(false);
    expect(writeStoredFlags(null)).toBe(true);
    expect(readStoredFlags()).toBeNull();
    expect(isFeatureEnabled('demoTools', { appEnv: 'development' })).toBe(true);
  });

  it('una bandera que este build no conoce se ignora y una que no es booleana invalida la copia', () => {
    localStorage.setItem(FLAGS_KEY, JSON.stringify({ demoTools: true, delFuturo: true }));
    expect(readStoredFlags()).toEqual({ demoTools: true });
    for (const raw of ['{ no es json', '[]', JSON.stringify({ demoTools: 'sí' })]) {
      localStorage.setItem(FLAGS_KEY, raw);
      expect(readStoredFlags(), raw).toBeNull();
    }
  });
});

describe('banderas de asesorías y reseñas (G3)', () => {
  it('las asesorías nacen apagadas en todos lados y las reseñas solo prendidas en producción de pregrado', () => {
    for (const appEnv of APP_ENVS) {
      expect(FEATURE_FLAGS.courseBooking.defaults[appEnv], appEnv).toBe(false);
      // Las reseñas ya están prendidas en el servidor, y quien llega por primera vez ve lo mismo
      expect(FEATURE_FLAGS.courseReviews.defaults[appEnv], appEnv).toBe(appEnv === 'production');
      for (const audience of ['pregrado', 'enarm'] as const) {
        expect(isFeatureEnabled('courseBooking', { appEnv, stored: null, audience })).toBe(false);
        expect(isFeatureEnabled('courseReviews', { appEnv, stored: null, audience })).toBe(
          appEnv === 'production' && audience === 'pregrado',
        );
      }
    }
  });

  it('el servidor las prende solo en la construcción de pregrado', () => {
    for (const name of ['courseReviews', 'courseBooking'] as const) {
      const stored = { [name]: true };
      expect(isFeatureEnabled(name, { appEnv: 'production', stored, audience: 'pregrado' })).toBe(
        true,
      );
      expect(isFeatureEnabled(name, { appEnv: 'production', stored, audience: 'enarm' })).toBe(
        false,
      );
      expect(StoredFlagsSchema.safeParse({ [name]: 'si' }).success).toBe(false);
    }
  });
});

describe('banderas por audiencia (D-152)', () => {
  it('enarmArea solo se prende en la construcción ENARM, aunque la copia del servidor diga que sí', () => {
    const flag = FEATURE_FLAGS.enarmArea;
    expect(resolveFlag(flag, 'production', undefined, 'enarm')).toBe(true);
    expect(resolveFlag(flag, 'production', undefined, 'pregrado')).toBe(false);
    expect(resolveFlag(flag, 'development', true, 'pregrado')).toBe(false);
  });

  it('isFeatureEnabled respeta la audiencia que se le pasa', () => {
    expect(
      isFeatureEnabled('enarmArea', { appEnv: 'production', stored: null, audience: 'enarm' }),
    ).toBe(true);
    expect(
      isFeatureEnabled('enarmArea', { appEnv: 'production', stored: null, audience: 'pregrado' }),
    ).toBe(false);
  });

  it('una bandera sin audiencia no cambia con ella', () => {
    expect(resolveFlag(FEATURE_FLAGS.guidedTour, 'production', undefined, 'pregrado')).toBe(true);
  });
});

describe('banderas que cambiaron entre dos copias (D-154)', () => {
  it('nombra solo las que difieren, y una bandera sin valor cuenta igual que una copia vacía', () => {
    expect(changedFlagNames(null, null)).toEqual([]);
    expect(changedFlagNames(null, {})).toEqual([]);
    expect(changedFlagNames(null, { googleSignIn: true })).toEqual(['googleSignIn']);
    expect(changedFlagNames({ googleSignIn: true }, { googleSignIn: true })).toEqual([]);
    expect(
      changedFlagNames({ googleSignIn: true, demoTools: false }, { appleSignIn: true }).sort(),
    ).toEqual(['appleSignIn', 'demoTools', 'googleSignIn']);
  });

  it('las que se aplican sin recargar son solo las de los botones de acceso', () => {
    expect([...RELOAD_FREE_FLAGS].sort()).toEqual(['appleSignIn', 'googleSignIn']);
  });
});

describe('bandera del seguimiento por WhatsApp y Meet', () => {
  it('prendida en los tres entornos, como en el servidor, y solo en pregrado', () => {
    expect(FEATURE_FLAGS.courseSupport.defaults).toEqual({
      development: true,
      demo: true,
      production: true,
    });
    expect(
      isFeatureEnabled('courseSupport', {
        appEnv: 'production',
        stored: null,
        audience: 'pregrado',
      }),
    ).toBe(true);
    expect(
      isFeatureEnabled('courseSupport', {
        appEnv: 'production',
        stored: { courseSupport: false },
        audience: 'pregrado',
      }),
    ).toBe(false);
    expect(
      isFeatureEnabled('courseSupport', { appEnv: 'development', stored: null, audience: 'enarm' }),
    ).toBe(false);
  });
});

describe('primera visita, sin copia de banderas (nuevo-banderas-primera-visita)', () => {
  // Lo que guarda el servidor en platform_settings, clave feature_flags, el 25 de diciembre de 2026
  const SERVER_FLAGS = {
    blog: false,
    fileCards: false,
    courseCart: true,
    appleSignIn: false,
    partialExam: false,
    googleSignIn: true,
    alumniReviews: true,
    courseReviews: true,
    courseSupport: true,
    courseWallets: true,
    courseDeletion: true,
    courseWaitlist: true,
    emailReminders: true,
    referralRewards: true,
    lessonTranscript: false,
    courseMercadoPago: true,
    courseStripeHosted: true,
    instructorProfiles: true,
    landingInstructors: true,
  } as const;
  const production = { appEnv: 'production', audience: 'pregrado' } as const;

  it('quien llega sin copia ve en producción lo mismo que dice el servidor', () => {
    expect(StoredFlagsSchema.safeParse(SERVER_FLAGS).success).toBe(true);
    for (const [name, value] of Object.entries(SERVER_FLAGS)) {
      expect(
        isFeatureEnabled(name as keyof typeof SERVER_FLAGS, { ...production, stored: null }),
        name,
      ).toBe(value);
    }
    // Así la primera copia del servidor no cambia nada en pantalla
    expect(changedEffectiveFlags(null, SERVER_FLAGS, production)).toEqual([]);
  });

  it('un buscador, que nunca tiene la copia, ve la tienda nueva con el carrito (tienda-vista-por-buscadores)', () => {
    expect(FEATURE_FLAGS.courseCart.defaults.production).toBe(true);
    expect(isFeatureEnabled('courseCart', { ...production, stored: null })).toBe(true);
  });

  it('lo que el servidor tiene apagado sigue apagado sin copia', () => {
    for (const [name, value] of Object.entries(SERVER_FLAGS)) {
      if (value) continue;
      expect(FEATURE_FLAGS[name as keyof typeof SERVER_FLAGS].defaults.production, name).toBe(
        false,
      );
    }
  });

  it('las que cambian de valor se comparan con lo que usa la app, no con lo guardado', () => {
    // Una copia que repite el valor del entorno no cambia nada, aunque la copia guardada sí cambie
    expect(changedEffectiveFlags(null, { demoTools: true }, { appEnv: 'development' })).toEqual([]);
    expect(changedFlagNames(null, { demoTools: true })).toEqual(['demoTools']);
    expect(changedEffectiveFlags(null, { demoTools: false }, { appEnv: 'development' })).toEqual([
      'demoTools',
    ]);
    // Una bandera de la otra audiencia no cambia con ninguna copia
    expect(
      changedEffectiveFlags(
        null,
        { courseCart: false },
        { appEnv: 'production', audience: 'enarm' },
      ),
    ).toEqual([]);
    expect(changedEffectiveFlags(null, { courseCart: false }, production)).toEqual(['courseCart']);
  });
});
