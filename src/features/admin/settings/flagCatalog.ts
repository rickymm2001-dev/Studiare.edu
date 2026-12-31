// Las funciones (banderas de lanzamiento) que el administrador prende y apaga desde el panel. Es la misma lista cerrada
// que la base tiene en admin_panel_flags, que es quien manda. Nació en 20270121000005_admin_settings_panel.sql y cada
// bandera nueva la vuelve a definir en su migración. flagCatalog.test.ts lee la última y avisa si esta copia no coincide. Cada bandera de la app está aquí o en
// HIDDEN_FLAGS con su razón, así una bandera nueva no se queda sin clasificar
import { AUDIENCE, type Audience } from '@/config/audience';
import {
  FEATURE_FLAGS,
  readAppEnv,
  resolveFlag,
  type AppEnv,
  type FeatureFlag,
  type FlagDef,
  type StoredFlags,
} from '@/config/featureFlags';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';

const copy = adminSettingsText.flags;

export type PanelFlag = keyof typeof copy.items;
export type FlagGroup = keyof typeof copy.groups;

/** En el orden en que salen. Primero lo que ve quien llega, al final lo que no ve nadie */
export const PANEL_FLAG_GROUPS = [
  { group: 'access', flags: ['googleSignIn', 'appleSignIn', 'guidedTour'] },
  {
    group: 'store',
    flags: [
      'courseArea',
      'coursePlans',
      'courseCart',
      'courseMercadoPago',
      'courseWallets',
      'courseDeletion',
    ],
  },
  {
    group: 'study',
    flags: ['lessonTranscript', 'partialExam', 'fileCards', 'studentDates', 'deckCatalogCloud'],
  },
  {
    group: 'community',
    flags: [
      'instructorProfiles',
      'landingInstructors',
      'courseReviews',
      'courseBooking',
      'courseSupport',
      'alumniReviews',
      'courseWaitlist',
      'blog',
    ],
  },
  { group: 'invites', flags: ['inviteArea', 'referralRewards'] },
  { group: 'service', flags: ['emailReminders', 'productAnalytics', 'errorMonitoring'] },
] as const satisfies readonly { group: FlagGroup; flags: readonly (PanelFlag & FeatureFlag)[] }[];

export const PANEL_FLAGS: readonly PanelFlag[] = PANEL_FLAG_GROUPS.flatMap((entry) => [
  ...entry.flags,
]);

/**
 * Las que no salen en el panel y por qué. owner solo la cambia el dueño, demo abre la demostración, enarm es de la
 * construcción del ENARM y building esconde algo que todavía se está construyendo. El tipo obliga a clasificar cada bandera que no esté en el panel
 */
export const HIDDEN_FLAGS: Record<
  Exclude<FeatureFlag, PanelFlag>,
  'owner' | 'demo' | 'enarm' | 'building'
> = {
  requireMfa: 'owner',
  // Cambiar el correo de la cuenta. Queda fuera del panel mientras el servidor no lo soporte completo (el cliente de
  // Stripe, las invitaciones y la atribución siguen al correo viejo). La prende Ricardo cuando eso esté resuelto
  accountEmailChange: 'owner',
  // La página de Stripe con tarjeta, OXXO y SPEI. Ricardo decidió cobrar con Stripe solo por Apple Pay y Google Pay. Fuera
  // del panel para que no se prenda por error, y además necesita COURSE_STRIPE_HOSTED en el servidor
  courseStripeHosted: 'owner',
  // Rediseño de interiores. Pasan al panel cuando su pantalla esté completa y admin_panel_flags las conozca
  studyHub: 'building',
  reviewEventsV2: 'building',
  examBiasTags: 'building',
  demoTools: 'demo',
  demoBank: 'enarm',
  enarmArea: 'enarm',
  freeTrial: 'enarm',
  cashPasses: 'enarm',
  mercadoPago: 'enarm',
  paymentsTestMode: 'enarm',
  expressWallets: 'enarm',
  cloudBank: 'enarm',
  medicalEnglish: 'enarm',
};

/**
 * Las que el servidor lee por su cuenta de platform_settings, sin pasar por la app. Ahí una bandera sin valor guardado
 * cuenta como apagada, diga lo que diga el valor de la app. courseMercadoPago y referralRewards las lee billing_flag
 * (20261022000002_billing_plans.sql), coursePlans la lee course_plans_enabled (20261228000001), courseWaitlist la lee
 * course_waitlist_enabled (20270101000001), alumniReviews la lee alumni_reviews_enabled (20270113000001) y
 * studentDates la lee student_dates_enabled (20270205000001).
 * flagCatalog.test.ts busca esas lecturas en las migraciones y avisa si esta lista deja de coincidir
 */
export const SERVER_READ_FLAGS: readonly PanelFlag[] = [
  'coursePlans',
  'courseMercadoPago',
  'referralRewards',
  'courseWaitlist',
  'alumniReviews',
  'studentDates',
];

export interface FlagRow {
  flag: PanelFlag;
  name: string;
  what: string;
  /** Lo que se avisa antes de cambiar una que toca cobros, correos o la tienda */
  warning: string | null;
  enabled: boolean;
  /** false es que el servidor no tiene un valor guardado y vale el de la app */
  stored: boolean;
  /**
   * El servidor la lee por su cuenta y no tiene un valor guardado, así que para él está apagada aunque la app la
   * muestre prendida. Se dice tal cual y lo que se ofrece es prenderla, que es guardarla
   */
  serverUnsaved: boolean;
}

export interface FlagGroupRows {
  group: FlagGroup;
  title: string;
  rows: FlagRow[];
}

/**
 * Las funciones del panel con su estado, por grupo. El estado es el que ve un alumno, lo guardado en el servidor o, sin
 * eso, el valor de la app en este entorno. Una bandera de otra audiencia no sale
 */
export function flagRows(
  stored: StoredFlags | null,
  options: { appEnv?: AppEnv; audience?: Audience } = {},
): FlagGroupRows[] {
  const appEnv = options.appEnv ?? readAppEnv();
  const audience = options.audience ?? AUDIENCE;
  return PANEL_FLAG_GROUPS.map((entry) => ({
    group: entry.group,
    title: copy.groups[entry.group],
    rows: entry.flags
      .filter((flag) => {
        const def: FlagDef = FEATURE_FLAGS[flag];
        return def.audience === undefined || def.audience === audience;
      })
      .map((flag): FlagRow => {
        const item: { name: string; what: string; warning?: string } = copy.items[flag];
        const value = stored?.[flag];
        return {
          flag,
          name: item.name,
          what: item.what,
          warning: item.warning ?? null,
          enabled: resolveFlag(FEATURE_FLAGS[flag], appEnv, value, audience),
          stored: typeof value === 'boolean',
          serverUnsaved: typeof value !== 'boolean' && SERVER_READ_FLAGS.includes(flag),
        };
      }),
  })).filter((entry) => entry.rows.length > 0);
}
