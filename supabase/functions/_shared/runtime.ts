// Arma las dependencias de las funciones desde el entorno de Deno. Es lo único que lee el entorno,
// para que el resto se pueda probar sin él.
import type {
  CancelSubscriptionDeps,
  FunctionEnv,
  MercadoPagoWebhookDeps,
} from './billingTypes.ts';
import type { CourseCheckoutDeps } from './courseCheckout.ts';
import type { CoursePaymentRecheckDeps } from './coursePaymentRecheck.ts';
import type { CourseRefundDeps } from './courseRefund.ts';
import type { PlanCheckoutDeps } from './coursePlans.ts';
import type { CheckoutDeps, PortalDeps, StripeWebhookDeps } from './payments.ts';
import { corsHeaders } from './http.ts';
import { resolveSupabaseKeys, serviceHeaders } from './keys.ts';
import {
  adminSessionOkViaRest,
  analyticsTickOkViaRest,
  applyChargeViaRest,
  applySubscriptionStateViaRest,
  authenticateUser,
  bankSyncApplyViaRest,
  bankSyncAuthorizeViaRest,
  bankSyncBeginViaRest,
  bankSyncCronOkViaRest,
  bankSyncFinishViaRest,
  bankSyncVersionsContentViaRest,
  checkoutContextViaRest,
  claimAnalyticsBatchViaRest,
  claimBillingActionsViaRest,
  claimEmailBatchViaRest,
  emailRecipientsViaRest,
  waitlistEmailRecipientsViaRest,
  emailTickOkViaRest,
  emailUnsubscribeViaRest,
  finishAnalyticsBatchViaRest,
  finishBillingActionViaRest,
  finishEmailViaRest,
  linkCustomerViaRest,
  noteTrialWillEndViaRest,
  releaseEmailViaRest,
  userOfCustomerViaRest,
  type SupabaseEnv,
} from './supabase.ts';
import type { AnalyticsFlushDeps } from './analyticsFlush.ts';
import { captureException } from './monitoring.ts';
import { monitoringDeps } from './monitoringRuntime.ts';
import type { MonitoringTestDeps } from './monitoringTest.ts';
import { rateLimitRpc, type RateLimitSource } from './rateLimit.ts';
import type { LessonFileUploadDeps } from './lessonFileUpload.ts';
import { createResendSender } from './resend.ts';
import { rpcBody } from './rpcBody.ts';
import type { SendEmailsDeps } from './sendEmails.ts';
import type { UnsubscribeDeps } from './unsubscribe.ts';
import type { VideoSweepDeps } from './videoSweep.ts';
import { createGoogleClient } from './bank/google.ts';
import {
  LESSON_FILES_BUCKET,
  type LessonFileDeps,
  type RpcResult,
  type VideoDeps,
} from './video.ts';
import {
  parseApplyResults,
  parseBegin,
  parseVersionsContent,
  type BankSyncDeps,
  type BankSyncStore,
} from './bank/sync.ts';

/** Los nombres de 2.6 del diseño. Lo que no esté aquí no llega a las funciones */
const NAMES = [
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_PRICE_FOUNDER',
  'STRIPE_PRICE_FOUNDER_ANNUAL',
  'STRIPE_PRICE_MONTHLY',
  'STRIPE_PRICE_ANNUAL',
  'STRIPE_PRICE_PASS_MONTHLY',
  'STRIPE_PRICE_PASS_ANNUAL',
  'STRIPE_PORTAL_CONFIG_FOUNDER',
  'STRIPE_PORTAL_CONFIG_REGULAR',
  'STRIPE_PORTAL_CONFIG_COURSE_PLAN',
  'STRIPE_AUTOMATIC_TAX',
  'MERCADOPAGO_ACCESS_TOKEN',
  'MERCADOPAGO_WEBHOOK_SECRET',
  'COURSE_STRIPE_HOSTED',
  'APP_URL',
  'APP_ORIGINS',
  'FUNCTIONS_URL',
] as const satisfies readonly (keyof FunctionEnv)[];

export function readEnv(): { env: FunctionEnv; supabase: SupabaseEnv } {
  const env: FunctionEnv = {};
  for (const name of NAMES) {
    const value = Deno.env.get(name);
    if (value) env[name] = value;
  }
  // Supabase inyecta la dirección y las llaves en toda función. No se piden ni se guardan en ningún otro lado.
  // Las llaves nuevas (sb_secret_ y sb_publishable_) ganan si existen y, si no, siguen las de siempre (B17, 4.2)
  const keys = resolveSupabaseKeys({
    SUPABASE_SECRET_KEYS: Deno.env.get('SUPABASE_SECRET_KEYS'),
    SUPABASE_PUBLISHABLE_KEYS: Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'),
    SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
    SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
  });
  return {
    env,
    supabase: {
      url: Deno.env.get('SUPABASE_URL') ?? '',
      anonKey: keys.anonKey,
      serviceKey: keys.serviceKey,
    },
  };
}

/** Registro de las funciones, sin llaves ni datos del alumno. Se lee en Edge Functions, Logs */
const log = (line: string) => {
  console.error(line);
};

/** Aviso de Stripe (payment-webhook-stripe) */
export function stripeWebhookDeps(): StripeWebhookDeps {
  const { env, supabase } = readEnv();
  return {
    env,
    fetch,
    now: () => Date.now(),
    log,
    applyCharge: (notice) => applyChargeViaRest(supabase, notice),
    applySubscriptionState: (notice) => applySubscriptionStateViaRest(supabase, notice),
    noteTrialWillEnd: (notice) => noteTrialWillEndViaRest(supabase, notice),
    linkCustomer: (link) => linkCustomerViaRest(supabase, link),
    userOfCustomer: (customerId) => userOfCustomerViaRest(supabase, customerId),
    claimBillingActions: (options) => claimBillingActionsViaRest(supabase, options),
    finishBillingAction: (result) => finishBillingActionViaRest(supabase, result),
    courseRpc: (name, args) => rpcAsService(supabase, name, args),
  };
}

/** Crear el pago (create-checkout) */
export function checkoutDeps(): CheckoutDeps {
  const { env, supabase } = readEnv();
  return {
    env,
    fetch,
    now: () => Date.now(),
    log,
    authenticate: (authorization) => authenticateUser(supabase, authorization),
    checkoutContext: (userId) => checkoutContextViaRest(supabase, userId),
    linkCustomer: (link) => linkCustomerViaRest(supabase, link),
  };
}

/** Compra de clases, bloques y materias (create-course-checkout, B1) */
export function courseCheckoutDeps(): CourseCheckoutDeps {
  const { env, supabase } = readEnv();
  return {
    env,
    fetch,
    now: () => Date.now(),
    log,
    authenticate: (authorization) => authenticateUser(supabase, authorization),
    checkoutContext: (userId) => checkoutContextViaRest(supabase, userId),
    linkCustomer: (link) => linkCustomerViaRest(supabase, link),
    rpc: (name, args) => rpcAsService(supabase, name, args),
  };
}

/** Suscripción a un plan Plus, Pro o Premium (create-plan-checkout, B3) */
export function planCheckoutDeps(): PlanCheckoutDeps {
  const { env, supabase } = readEnv();
  return {
    env,
    fetch,
    now: () => Date.now(),
    log,
    authenticate: (authorization) => authenticateUser(supabase, authorization),
    checkoutContext: (userId) => checkoutContextViaRest(supabase, userId),
    linkCustomer: (link) => linkCustomerViaRest(supabase, link),
    rpc: (name, args) => rpcAsService(supabase, name, args),
  };
}

/** Devolver el dinero de un curso (course-refund, B2). Solo con el token del admin, nunca con la llave de servicio */
export function courseRefundDeps(): CourseRefundDeps {
  const { env, supabase } = readEnv();
  return {
    env,
    fetch,
    now: () => Date.now(),
    log,
    authenticate: (authorization) => authenticateUser(supabase, authorization),
    rpc: (authorization, name, args) => rpcAsUser(supabase, authorization, name, args),
  };
}

/**
 * Volver a consultar el pago de una compra pendiente (course-payment-recheck). El permiso y la bitácora van con el token
 * del admin. La lectura de la compra y la liquidación, con la llave de servicio, como en los avisos
 */
export function coursePaymentRecheckDeps(): CoursePaymentRecheckDeps {
  const { env, supabase } = readEnv();
  return {
    env,
    fetch,
    now: () => Date.now(),
    log,
    authenticate: (authorization) => authenticateUser(supabase, authorization),
    rpc: (authorization, name, args) => rpcAsUser(supabase, authorization, name, args),
    serviceRpc: (name, args) => rpcAsService(supabase, name, args),
  };
}

/** Portal de Stripe (create-portal-session) */
export function portalDeps(): PortalDeps {
  const { env, supabase } = readEnv();
  return {
    env,
    fetch,
    now: () => Date.now(),
    log,
    authenticate: (authorization) => authenticateUser(supabase, authorization),
    checkoutContext: (userId) => checkoutContextViaRest(supabase, userId),
    coursePlanRpc: (name, args) => rpcAsService(supabase, name, args),
  };
}

/** Aviso de Mercado Pago (payment-webhook-mercadopago, paquete C, y los pagos del carrito de cursos) */
export function mercadoPagoWebhookDeps(): MercadoPagoWebhookDeps {
  const { env, supabase } = readEnv();
  return {
    env,
    fetch,
    now: () => Date.now(),
    log,
    applyCharge: (notice) => applyChargeViaRest(supabase, notice),
    applySubscriptionState: (notice) => applySubscriptionStateViaRest(supabase, notice),
    claimBillingActions: (limit) =>
      claimBillingActionsViaRest(supabase, { limit, provider: 'mercadopago' }),
    finishBillingAction: (result) => finishBillingActionViaRest(supabase, result),
    courseRpc: (name, args) => rpcAsService(supabase, name, args),
  };
}

/** Cancelar la suscripción de Mercado Pago desde la app (cancel-subscription, paquete C) */
export function cancelSubscriptionDeps(): CancelSubscriptionDeps {
  const { env, supabase } = readEnv();
  return {
    env,
    fetch,
    now: () => Date.now(),
    log,
    authenticate: (authorization) => authenticateUser(supabase, authorization),
    checkoutContext: (userId) => checkoutContextViaRest(supabase, userId),
    applySubscriptionState: (notice) => applySubscriptionStateViaRest(supabase, notice),
  };
}

/** Las funciones de la base de la sincronización del banco, con la llave de servicio (B11) */
function restBankSyncStore(supabase: SupabaseEnv): BankSyncStore {
  return {
    begin: async (trigger, target, actorId) =>
      parseBegin(await bankSyncBeginViaRest(supabase, { trigger, target, actorId })),
    versionsContent: async (versionIds) =>
      parseVersionsContent(await bankSyncVersionsContentViaRest(supabase, versionIds)),
    apply: async (runId, rows, forceDryRun) =>
      parseApplyResults(await bankSyncApplyViaRest(supabase, { runId, rows, forceDryRun })),
    finish: async (runId, input) => {
      await bankSyncFinishViaRest(supabase, { runId, ...input });
    },
  };
}

/**
 * Sincronización del banco con el Google Sheet (bank-sync, B11). Lee del entorno solo la llave de la
 * cuenta de servicio y los ID de los Sheets, que pone Ricardo como secretos de las Edge Functions. Nunca
 * se registran
 */
export function bankSyncDeps(onRun?: (runId: string | null) => void): BankSyncDeps {
  const { supabase } = readEnv();
  return {
    env: {
      appUrl: Deno.env.get('APP_URL'),
      appOrigins: Deno.env.get('APP_ORIGINS'),
      serviceAccountKey: Deno.env.get('GOOGLE_SA_KEY'),
      sheetId: Deno.env.get('GOOGLE_BANK_SHEET_ID'),
      testSheetId: Deno.env.get('GOOGLE_BANK_TEST_SHEET_ID'),
    },
    log,
    authorizeAdmin: (authorization) => bankSyncAuthorizeViaRest(supabase, authorization),
    cronOk: (token) => bankSyncCronOkViaRest(supabase, token),
    store: restBankSyncStore(supabase),
    google: (key) =>
      createGoogleClient(key, {
        fetch,
        now: () => Date.now(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      }),
    waitUntil: (work) => {
      EdgeRuntime.waitUntil(work);
    },
    ...(onRun ? { onRun } : {}),
  };
}

// ---------------------------------------------------------------------------------------------
// Correos, analítica y alertas de B15 (5.3 del plan de B15). Nada de esto manda algo sin sus llaves: sin
// RESEND_API_KEY y EMAIL_FROM no hay envío de correos, sin POSTHOG_PROJECT_KEY y POSTHOG_HOST no hay
// analítica del servidor y sin SENTRY_DSN no hay alertas. Las llaves las pone Ricardo como secretos de las
// Edge Functions y nunca se registran

/** Los nombres de 5.3 del plan de B15. Lo que no esté aquí no llega a las funciones nuevas */
const ENGAGEMENT_NAMES = [
  'APP_URL',
  'APP_ORIGINS',
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'SUPPORT_EMAIL',
  'SENTRY_DSN',
  'POSTHOG_PROJECT_KEY',
  'POSTHOG_HOST',
] as const;
export type EngagementEnv = Partial<Record<(typeof ENGAGEMENT_NAMES)[number], string>>;

export function readEngagementEnv(): { env: EngagementEnv; supabase: SupabaseEnv } {
  const env: EngagementEnv = {};
  for (const name of ENGAGEMENT_NAMES) {
    const value = Deno.env.get(name)?.trim();
    if (value) env[name] = value;
  }
  return { env, supabase: readEnv().supabase };
}

/** Envío de correos con Resend (send-emails). Sin las llaves de Resend el envío queda en null */
export function sendEmailsDeps(): SendEmailsDeps {
  const { env, supabase } = readEngagementEnv();
  return {
    env: {
      appUrl: env.APP_URL,
      supabaseUrl: supabase.url === '' ? undefined : supabase.url,
      supportEmail: env.SUPPORT_EMAIL,
    },
    sender:
      env.RESEND_API_KEY && env.EMAIL_FROM
        ? createResendSender({
            apiKey: env.RESEND_API_KEY,
            from: env.EMAIL_FROM,
            replyTo: env.SUPPORT_EMAIL,
            fetch,
          })
        : null,
    tickOk: (token) => emailTickOkViaRest(supabase, token),
    claim: (limit) => claimEmailBatchViaRest(supabase, limit),
    recipients: (ids) => emailRecipientsViaRest(supabase, ids),
    waitlistRecipients: (ids) => waitlistEmailRecipientsViaRest(supabase, ids),
    finish: (result) => finishEmailViaRest(supabase, result),
    release: (id) => releaseEmailViaRest(supabase, id),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    log,
    waitUntil: (work) => {
      EdgeRuntime.waitUntil(work);
    },
    // Un error del trabajo en segundo plano ya no lo ve la envoltura de la función, y se avisa aquí
    onError: (error) => {
      void captureException(monitoringDeps, 'send-emails', error);
    },
  };
}

/** La baja de los recordatorios (email-unsubscribe) */
export function emailUnsubscribeDeps(): UnsubscribeDeps {
  const { env, supabase } = readEngagementEnv();
  return {
    appUrl: env.APP_URL,
    appOrigins: env.APP_ORIGINS,
    unsubscribe: (token) => emailUnsubscribeViaRest(supabase, token),
    log,
  };
}

/** El envío de los eventos de dinero a PostHog (analytics-flush). Sin la llave y el host no manda nada */
export function analyticsFlushDeps(): AnalyticsFlushDeps {
  const { env, supabase } = readEngagementEnv();
  return {
    env: { projectKey: env.POSTHOG_PROJECT_KEY, host: env.POSTHOG_HOST },
    fetch,
    tickOk: (token) => analyticsTickOkViaRest(supabase, token),
    claim: (limit) => claimAnalyticsBatchViaRest(supabase, limit),
    finish: (ids, status) => finishAnalyticsBatchViaRest(supabase, ids, status),
    log,
  };
}

/** La prueba de alertas del admin (monitoring-test). Comprueba la sesión con admin_email_overview */
export function monitoringTestDeps(): MonitoringTestDeps {
  const { env, supabase } = readEngagementEnv();
  return {
    appUrl: env.APP_URL,
    appOrigins: env.APP_ORIGINS,
    adminOk: (authorization) => adminSessionOkViaRest(supabase, authorization),
    monitoring: monitoringDeps(),
  };
}

// ---------------------------------------------------------------------------------------------
// Video de las clases (C1, docs/VIDEO.md). Los tres secretos de Bunny los pone Ricardo como secretos de las
// Edge Functions y nunca se registran. Las funciones de la base se llaman con el token de quien pidió, no con
// la llave de servicio, para que auth.uid() sea esa persona y la base revise dispositivo y acceso

/** Llama a una función de la base con el token de la persona. Nunca lanza, devuelve el código si falla */
async function rpcAsUser(
  supabase: SupabaseEnv,
  authorization: string,
  name: string,
  args: Record<string, unknown>,
): Promise<RpcResult> {
  try {
    const reply = await fetch(`${supabase.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: supabase.anonKey, authorization, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (reply.ok) return { ok: true, data: await reply.json() };
    let code = '';
    try {
      const body: unknown = await reply.json();
      const raw = (body as { code?: unknown } | null)?.code;
      code = typeof raw === 'string' ? raw : '';
    } catch {
      // El cuerpo no era JSON. Queda el estado
    }
    return { ok: false, status: reply.status, code };
  } catch {
    return { ok: false, status: 0, code: 'network' };
  }
}

/** Llama a una función de la base con la llave de servicio. Nunca lanza, devuelve el código si falla */
async function rpcAsService(
  supabase: SupabaseEnv,
  name: string,
  args: Record<string, unknown>,
): Promise<RpcResult> {
  try {
    const reply = await fetch(`${supabase.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { ...serviceHeaders(supabase.serviceKey), 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (reply.ok) return { ok: true, data: await rpcBody(reply) };
    let code = '';
    try {
      const body: unknown = await reply.json();
      const raw = (body as { code?: unknown } | null)?.code;
      code = typeof raw === 'string' ? raw : '';
    } catch {
      // El cuerpo no era JSON. Queda el estado
    }
    return { ok: false, status: reply.status, code };
  } catch {
    return { ok: false, status: 0, code: 'network' };
  }
}

/** lesson-playback, lesson-progress y lesson-video-upload */
export function videoDeps(): VideoDeps {
  const { env, supabase } = readEnv();
  return {
    env: {
      APP_URL: env.APP_URL,
      APP_ORIGINS: env.APP_ORIGINS,
      STUDIARE_BUNNY_LIBRARY_ID: Deno.env.get('STUDIARE_BUNNY_LIBRARY_ID'),
      STUDIARE_BUNNY_API_KEY: Deno.env.get('STUDIARE_BUNNY_API_KEY'),
      STUDIARE_BUNNY_TOKEN_KEY: Deno.env.get('STUDIARE_BUNNY_TOKEN_KEY'),
    },
    fetch,
    now: () => Date.now(),
    log,
    authenticate: (authorization) => authenticateUser(supabase, authorization),
    rpc: (authorization, name, args) => rpcAsUser(supabase, authorization, name, args),
    serviceRpc: (name, args) => rpcAsService(supabase, name, args),
  };
}

/** La revisión de los videos que llama Cron (lesson-video-sweep). Solo la llave de servicio, sin sesión de nadie */
export function videoSweepDeps(): VideoSweepDeps {
  const { env, fetch: call, log: write, serviceRpc } = videoDeps();
  return {
    env,
    fetch: call,
    log: write,
    serviceRpc,
    waitUntil: (work) => {
      EdgeRuntime.waitUntil(work);
    },
    onError: (error) => {
      void captureException(monitoringDeps, 'lesson-video-sweep', error);
    },
  };
}

/**
 * lesson-file. Firma con la llave de servicio una dirección de Storage de 60 segundos. La respuesta de Storage trae
 * la ruta relativa con el token (signedURL), y se le agrega el nombre de descarga
 */
export function lessonFileDeps(): LessonFileDeps {
  const { supabase } = readEnv();
  return {
    ...videoDeps(),
    signFile: async (path, expiresIn, downloadName) => {
      if (supabase.url === '' || supabase.serviceKey === '') {
        return { ok: false, reason: 'not_configured' };
      }
      try {
        const encoded = path.split('/').map(encodeURIComponent).join('/');
        const reply = await fetch(
          `${supabase.url}/storage/v1/object/sign/${LESSON_FILES_BUCKET}/${encoded}`,
          {
            method: 'POST',
            headers: { ...serviceHeaders(supabase.serviceKey), 'content-type': 'application/json' },
            body: JSON.stringify({ expiresIn }),
          },
        );
        if (!reply.ok) return { ok: false, reason: 'failed' };
        const body: unknown = await reply.json();
        const signedUrl = (body as { signedURL?: unknown } | null)?.signedURL;
        if (typeof signedUrl !== 'string' || signedUrl === '')
          return { ok: false, reason: 'failed' };
        const url = new URL(`${supabase.url}/storage/v1${signedUrl}`);
        url.searchParams.set('download', downloadName);
        return { ok: true, url: url.toString() };
      } catch {
        return { ok: false, reason: 'failed' };
      }
    },
  };
}

/**
 * lesson-file-upload. Sube y borra objetos del bucket privado con la llave de servicio. La ruta ya viene armada por la
 * función, que la valida antes de llamar aquí
 */
export function lessonFileUploadDeps(): LessonFileUploadDeps {
  const { supabase } = readEnv();
  const objectUrl = (path: string): string =>
    `${supabase.url}/storage/v1/object/${LESSON_FILES_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
  return {
    ...videoDeps(),
    putFile: async (path, bytes, contentType) => {
      if (supabase.url === '' || supabase.serviceKey === '') return false;
      try {
        const reply = await fetch(objectUrl(path), {
          method: 'POST',
          headers: {
            ...serviceHeaders(supabase.serviceKey),
            'content-type': contentType,
            'x-upsert': 'false',
          },
          body: bytes as unknown as BodyInit,
        });
        return reply.ok;
      } catch {
        return false;
      }
    },
    removeFile: async (path) => {
      if (supabase.url === '' || supabase.serviceKey === '') return false;
      try {
        const reply = await fetch(objectUrl(path), {
          method: 'DELETE',
          headers: serviceHeaders(supabase.serviceKey),
        });
        return reply.ok || reply.status === 404;
      } catch {
        return false;
      }
    },
  };
}

/** El tope de peticiones de las funciones que llama el navegador (withRateLimit). ai-proxy arma el suyo en su index.ts */
export function rateLimitDeps(): RateLimitSource {
  const { env, supabase } = readEnv();
  return {
    rpc: rateLimitRpc(supabase, fetch),
    log,
    cors: (origin) => corsHeaders(env, origin),
  };
}

// Las demás funciones siguen importándolo de aquí. Vive en monitoringRuntime.ts para que las de IA no carguen este archivo
export { monitoringDeps } from './monitoringRuntime.ts';
