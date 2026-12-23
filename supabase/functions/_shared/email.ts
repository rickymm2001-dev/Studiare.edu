// Correos de la plataforma (B10 y B15 del plan del cambio, 4 del diseño de B10 y 3 del de B15).
//
// Aquí viven las plantillas y la interfaz del envío. La base deja cada correo en la cola email_outbox
// (migración 20261022000001) con su tipo y unos pocos datos, fechas, montos y plan, nunca correos ni RFC.
// La función send-emails (B15) toma la cola con claim_email_batch, resuelve el destinatario con la llave de
// servicio, arma el correo con renderEmail, lo manda con ResendSender (resend.ts) y lo cierra con
// finish_email. Sin llaves de Resend queda noopSender, que no manda nada. No depende de Deno, así se prueba
// con Vitest (D-096).
//
// Los tipos de correo viven en la tabla email_kinds. La tabla ya trae content_report, cuya plantilla
// suma B11 (4.6 del plan de B11), distractor_flags, cuya plantilla suma B14 (3.5 del plan de B14), y
// daily_review_reminder, el recordatorio diario de repaso de B15 (3.2), el único que se puede dejar de
// recibir. Los demás son correos de servicio y no llevan baja.
//
// M3 de pregrado suma tres correos de servicio, con la marca de Studiare en el HTML. course_purchase confirma
// una compra y el acceso, y lo encola un disparador de la base al dar el acceso (20261222000001).
// course_payment_pending lleva a ver cómo pagar una ficha de OXXO o unos datos de SPEI, y lo encola la base
// cuando Stripe avisa que la ficha ya salió. course_payment_expired avisa que la ficha de OXXO o el pago por SPEI
// venció sin pago, y lo encola un disparador de la base cuando la orden pendiente se cierra (20270122000004).
// migration_welcome es el de la migración de alumnos. Ese no pasa por la cola, porque su enlace es un secreto de un
// solo uso: lo manda el script scripts/migration/send-migration-email.ts con el mismo envío de Resend
//
// waitlist_early_code lleva el código de descuento del registro anticipado de un curso próximo (migración
// 20270108000001). Va a quien se registró, que quizá no tiene cuenta, así que no saluda por nombre: el nombre lo
// escribió quien llenó el formulario y la dirección no está verificada
//
// instructor_profile_request le pide al instructor una semblanza o una foto nueva para su página (20270110000003). La
// cola solo lleva cuál de las dos es
//
// course_deletion_notice le dice al instructor qué pasó con su curso, si se eliminó, si se rechazó su solicitud o si se
// restauró, con la nota del administrador (20270208000001). Nace en pausa. Ningún alumno lo recibe
//
// course_access_expiring avisa que un acceso comprado está por vencer, a los 30 y a los 7 días (20270121000008). La
// base lo encola solo con el ajuste course_expiry_emails prendido, que nace apagado, y nunca a quien se dio de baja.
// La cola lleva los títulos, cuántos accesos son, el día en que vencen y, si todos son del mismo curso, su ficha
//
// Los correos al alumno de 20270122000004. course_refund_resolved dice que su solicitud de devolución se aprobó o se
// rechazó, con el motivo que escribió el equipo si fue rechazo, y qué sigue. course_refund_done dice que la devolución
// quedó hecha, que su acceso terminó y por qué vía regresa el dinero, sin prometer plazos ni repetir montos.
// course_access_granted avisa de un acceso que el equipo dio a mano, solo si el admin marcó la casilla.
// waitlist_course_open avisa a quien se registró antes que su curso ya abrió, con el enlace a su ficha y su código si
// le tocó. Va a un registro anticipado, como waitlist_early_code, y tampoco saluda por nombre
//
// security_alert le avisa a la cuenta del ajuste alert_emails que hay una alerta nueva (20270203000002). La cola solo
// lleva el tipo de alerta. El detalle se ve dentro de la página
import { PLAN_PRICES_MXN, isPaidPlan, type PaidPlan } from './billingTypes.ts';
import { subscriptionUrl } from './http.ts';
import { GUARANTEE_DAYS } from './stripe.ts';

export type EmailKind =
  | 'trial_ending'
  | 'pass_expiring'
  | 'invoice_requested'
  | 'content_report'
  | 'distractor_flags'
  | 'daily_review_reminder'
  | 'course_purchase'
  | 'course_payment_pending'
  | 'course_payment_expired'
  | 'course_access_expiring'
  | 'course_refund_resolved'
  | 'course_refund_done'
  | 'course_access_granted'
  | 'migration_welcome'
  | 'waitlist_early_code'
  | 'waitlist_course_open'
  | 'instructor_profile_request'
  | 'course_deletion_notice'
  | 'security_alert';

export const EMAIL_KINDS: readonly EmailKind[] = [
  'trial_ending',
  'pass_expiring',
  'invoice_requested',
  'content_report',
  'distractor_flags',
  'daily_review_reminder',
  'course_purchase',
  'course_payment_pending',
  'course_payment_expired',
  'course_access_expiring',
  'course_refund_resolved',
  'course_refund_done',
  'course_access_granted',
  'migration_welcome',
  'waitlist_early_code',
  'waitlist_course_open',
  'instructor_profile_request',
  'course_deletion_notice',
  'security_alert',
];

/** La marca en el HTML de los correos de pregrado. El color es el de src/config/brand.ts, que vigila una prueba */
export const EMAIL_BRAND = { name: 'Studiare', color: '#01337a' } as const;

/**
 * Los correos que van a un registro anticipado y no a una cuenta. Su destinatario sale de
 * waitlist_email_recipients, nunca de email_recipients, que los tomaría por correos del equipo
 */
export const WAITLIST_EMAIL_KINDS: readonly EmailKind[] = [
  'waitlist_early_code',
  'waitlist_course_open',
];

export const isEmailKind = (value: unknown): value is EmailKind =>
  typeof value === 'string' && (EMAIL_KINDS as readonly string[]).includes(value);

/** Lo que se pide a la base y a los encabezados de un correo que se puede dejar de recibir (RFC 8058) */
export const LIST_UNSUBSCRIBE_POST = 'List-Unsubscribe=One-Click';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** El dedupe_key de la cola, para el encabezado Idempotency-Key de Resend */
  idempotencyKey: string;
  tags: { name: string; value: string }[];
  /** Encabezados del correo, como List-Unsubscribe. Solo los lleva el recordatorio */
  headers?: Record<string, string>;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<{ id: string }>;
}

export interface EmailContext {
  /** Dirección pública de la app (APP_URL) */
  appUrl: string;
  /** Correo de ayuda que se muestra al pie, o null para no mostrar ninguno */
  supportEmail: string | null;
  /** El alias del alumno para el saludo, o null para saludar sin nombre */
  alias: string | null;
  /**
   * La página de la app donde el alumno confirma que se da de baja, con su ficha. Es el enlace del pie del
   * recordatorio, y abre con GET sin dar de baja a nadie, así los revisores de enlaces del correo no lo
   * hacen (3.6). Sin ella el recordatorio no sale
   */
  unsubscribeUrl?: string;
  /**
   * La dirección de la función email-unsubscribe con la ficha. Va en el encabezado List-Unsubscribe, a la
   * que el correo de Gmail o de Yahoo hace POST para la baja de un clic. Sin ella el recordatorio sale solo
   * con el enlace del pie
   */
  oneClickUrl?: string;
  /** Ajustes del repaso en la sección de recordatorios. Si falta se arma desde appUrl */
  settingsUrl?: string;
  /**
   * El enlace de un solo uso que lleva el correo de migración, con el que el alumno crea su contraseña. Lo
   * arma el script a partir de lo que pide a Supabase y nunca pasa por la cola. Sin él ese correo no sale
   */
  actionUrl?: string;
}

export type RenderedEmail = Pick<EmailMessage, 'subject' | 'text' | 'html' | 'tags' | 'headers'>;

/** Nombre de cada plan como lo ve el alumno, igual que en la app */
const PLAN_NAMES: Record<PaidPlan, string> = {
  founder: 'Mensual Fundador',
  founder_annual: 'Anual Fundador',
  monthly: 'Mensual',
  annual: 'Anual',
};

const longDate = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'long',
  timeZone: 'America/Mexico_City',
});

const pesos = (amount: number) =>
  `$${amount.toLocaleString('es-MX', { maximumFractionDigits: 2 })} MXN`;

/** Un dato que no viene o no se entiende. B15 deja el correo en failed con este motivo */
class MissingEmailData extends Error {
  constructor(kind: EmailKind, field: string) {
    super(`Falta ${field} para el correo ${kind}`);
    this.name = 'MissingEmailData';
  }
}

function dateOf(kind: EmailKind, data: Record<string, unknown>, field: string): string {
  const value = data[field];
  const time = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  if (Number.isNaN(time)) throw new MissingEmailData(kind, field);
  return longDate.format(new Date(time));
}

function amountOf(data: Record<string, unknown>): number | null {
  const value = data.amountMxn;
  const amount =
    typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/** Una compra en 0, que el alumno cubrió completa con sus créditos (20270204000001). Un monto que falta no es un 0 */
const paidWithCredits = (data: Record<string, unknown>): boolean =>
  data.amountMxn === 0 || (typeof data.amountMxn === 'string' && /^0(\.0+)?$/.test(data.amountMxn));

function planOf(kind: EmailKind, data: Record<string, unknown>): PaidPlan {
  if (!isPaidPlan(data.plan)) throw new MissingEmailData(kind, 'plan');
  return data.plan;
}

/** El motivo de un reporte dentro de la frase, igual que las opciones de Reportar un error */
const REPORT_REASONS = new Map<unknown, string>([
  ['clinical_error', 'un error clínico'],
  ['wrong_key', 'que la respuesta marcada no es la correcta'],
  ['typo', 'una errata'],
  ['outdated', 'información desactualizada'],
  ['other', 'otro problema'],
]);

const QUESTION_KEY = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;

/** La clave de la pregunta en el Sheet, como GO-0001. Nunca el texto de la pregunta */
function questionKeyOf(kind: EmailKind, data: Record<string, unknown>): string {
  const value = data.questionKey;
  if (typeof value !== 'string' || !QUESTION_KEY.test(value)) {
    throw new MissingEmailData(kind, 'questionKey');
  }
  return value;
}

/** Las claves de pregunta de un resumen, de 1 a 10. Nunca el texto de las preguntas */
function questionKeysOf(kind: EmailKind, data: Record<string, unknown>): string[] {
  const value = data.questionKeys;
  if (!Array.isArray(value) || value.length < 1 || value.length > 10) {
    throw new MissingEmailData(kind, 'questionKeys');
  }
  const keys: string[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== 'string' || !QUESTION_KEY.test(item)) {
      throw new MissingEmailData(kind, 'questionKeys');
    }
    keys.push(item);
  }
  return keys;
}

/** Un conteo entero de 1 o más, como las marcas de un resumen */
function countOf(kind: EmailKind, data: Record<string, unknown>, field: string): number {
  const value = data[field];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new MissingEmailData(kind, field);
  }
  return value;
}

/** Una pantalla de la app bajo APP_URL, como /medico/reportes */
function appPage(appUrl: string, path: string): string {
  const target = new URL(appUrl);
  target.pathname = `${target.pathname.replace(/\/+$/, '')}${path}`;
  return target.toString();
}

/** Una pantalla de la app con su consulta, como /repasar?ajustes=recordatorios */
function appLink(appUrl: string, path: string, params: Record<string, string> = {}): string {
  const target = new URL(appPage(appUrl, path));
  for (const [name, value] of Object.entries(params)) target.searchParams.set(name, value);
  return target.toString();
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** El saludo con el alias, que escribe el alumno y por eso se limpia */
function greeting(alias: string | null): string {
  const clean = (alias ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return clean === '' ? 'Hola.' : `Hola, ${clean}.`;
}

interface Template {
  subject: string;
  /** Párrafos del cuerpo, en texto plano */
  paragraphs: string[];
  /** El botón del correo */
  link: { label: string; url: string };
  /** Enlaces del pie, como cambiar los recordatorios o darse de baja */
  footerLinks?: { label: string; url: string }[];
  /** El pie propio de un correo que se puede dejar de recibir. Los de servicio usan el de siempre */
  footer?: string;
  /** Encabezados del correo */
  headers?: Record<string, string>;
  /** Con la marca de Studiare arriba y el botón en su color. Solo los correos de pregrado */
  branded?: boolean;
  /** El texto de vista previa que algunos programas de correo muestran junto al asunto. Solo con branded */
  preheader?: string;
}

/** Un conteo entero de 0 o más que puede venir como null o no venir */
function optionalCountOf(
  kind: EmailKind,
  data: Record<string, unknown>,
  field: string,
): number | null {
  const value = data[field];
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new MissingEmailData(kind, field);
  }
  return value;
}

const cards = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * El recordatorio diario de repaso (3.2). Dice cuántas tarjetas vencen si la foto del alumno es reciente y,
 * si no, que su repaso lo espera. Lleva el botón a Repasar, el enlace para cambiar los recordatorios y el de
 * baja, y los encabezados de la baja de un clic. Sin el enlace de baja no sale
 */
function reminderTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  const due = optionalCountOf(kind, data, 'due');
  const fresh = optionalCountOf(kind, data, 'newAvailable') ?? 0;
  if (!ctx.unsubscribeUrl) throw new MissingEmailData(kind, 'unsubscribeUrl');
  const subject =
    due === null
      ? 'Tu repaso de hoy te espera'
      : due === 0
        ? 'Hoy no tienes tarjetas vencidas en Studiare'
        : `Hoy ${due === 1 ? 'te toca' : 'te tocan'} ${cards(due, 'tarjeta', 'tarjetas')} en Studiare`;
  const main =
    due === null
      ? 'Tu repaso de hoy te espera. Repasar a tiempo es lo que hace que no se te olvide lo que ya estudiaste.'
      : due === 0
        ? 'Hoy no tienes tarjetas vencidas. Es un buen momento para estudiar tarjetas nuevas o practicar preguntas.'
        : due === 1
          ? 'Hoy te toca 1 tarjeta. Repasarla a tiempo es lo que hace que no se te olvide.'
          : `Hoy te tocan ${due} tarjetas. Repasarlas a tiempo es lo que hace que no se te olviden.`;
  const headers: Record<string, string> | undefined = ctx.oneClickUrl
    ? { 'List-Unsubscribe': `<${ctx.oneClickUrl}>`, 'List-Unsubscribe-Post': LIST_UNSUBSCRIBE_POST }
    : undefined;
  return {
    subject,
    paragraphs: [
      greeting(ctx.alias),
      main,
      ...(fresh > 0 ? [`Además tienes ${cards(fresh, 'tarjeta nueva', 'tarjetas nuevas')}.`] : []),
    ],
    link: { label: 'Repasar ahora', url: appLink(ctx.appUrl, '/repasar') },
    footerLinks: [
      {
        label: 'Cambiar mis recordatorios',
        url: ctx.settingsUrl ?? appLink(ctx.appUrl, '/repasar', { ajustes: 'recordatorios' }),
      },
      { label: 'Darme de baja', url: ctx.unsubscribeUrl },
    ],
    footer:
      'Recibes este correo porque prendiste los recordatorios en Ajustes del repaso. Ahí cambias la hora y los días.',
    ...(headers ? { headers } : {}),
  };
}

/** El título de lo que compró el alumno, en una línea. Lo deja la base, nunca lo escribe el alumno */
function titleOf(kind: EmailKind, data: Record<string, unknown>): string {
  const value = typeof data.title === 'string' ? data.title.replace(/\s+/g, ' ').trim() : '';
  if (value === '' || value.length > 200) throw new MissingEmailData(kind, 'title');
  return value;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * La pantalla de resultado de la compra, con su orden en la consulta. Una compra del carrito (checkoutId) lleva
 * a la misma pantalla con carrito en lugar de orden
 */
function orderResultUrl(kind: EmailKind, data: Record<string, unknown>, appUrl: string): string {
  const checkout = data.checkoutId;
  if (checkout !== undefined && checkout !== null) {
    if (typeof checkout !== 'string' || !UUID.test(checkout)) {
      throw new MissingEmailData(kind, 'checkoutId');
    }
    return appLink(appUrl, '/compra/resultado', { carrito: checkout.toLowerCase() });
  }
  const order = data.orderId;
  if (typeof order !== 'string' || !UUID.test(order)) throw new MissingEmailData(kind, 'orderId');
  return appLink(appUrl, '/compra/resultado', { orden: order.toLowerCase() });
}

/**
 * Compra confirmada y acceso activado, en un solo correo. Dice qué compró, cuánto pagó y hasta cuándo tiene
 * acceso, con el botón a Mis cursos. Si no pagó dinero lo dice, sin hablar de un pago recibido. El monto y las fechas salen de la orden y del acceso, nunca del código
 */
function coursePurchaseTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  const title = titleOf(kind, data);
  const amount = amountOf(data);
  const free = paidWithCredits(data);
  if (amount === null && !free) throw new MissingEmailData(kind, 'amountMxn');
  const until = dateOf(kind, data, 'accessEnd');
  return {
    subject: 'Tu compra en Studiare está lista',
    paragraphs: [
      greeting(ctx.alias),
      amount === null
        ? `Tus créditos cubrieron toda tu compra. No se cobró nada y ya activamos tu acceso a ${title}.`
        : `Recibimos tu pago de ${pesos(amount)} y ya activamos tu acceso a ${title}.`,
      // Una compra de varios cursos dice cuándo vence el primero de sus accesos
      typeof data.itemCount === 'number' && data.itemCount > 1
        ? `El primero de tus accesos en vencer dura hasta el ${until}.`
        : `Tu acceso dura hasta el ${until}.`,
      'Entra a Mis cursos para empezar. Si algo no se ve como esperas, escríbenos y lo revisamos.',
    ],
    link: { label: 'Ir a Mis cursos', url: appPage(ctx.appUrl, '/mis-cursos') },
    branded: true,
    preheader: `Ya tienes acceso a ${title}. Entra a Mis cursos para empezar.`,
  };
}

/**
 * La ficha de OXXO o los datos de SPEI ya salieron y falta el pago. No repite la referencia bancaria. La da
 * Stripe en su pantalla de pago y la app no la guarda, y repetirla aquí obligaría a dejarla en la cola. El
 * correo dice cuánto, hasta cuándo y lleva a ver cómo pagar
 */
function coursePendingTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  const title = titleOf(kind, data);
  const amount = amountOf(data);
  if (amount === null) throw new MissingEmailData(kind, 'amountMxn');
  const method = data.method;
  if (method !== 'oxxo' && method !== 'spei') throw new MissingEmailData(kind, 'method');
  const url = voucherUrlOf(data) ?? orderResultUrl(kind, data, ctx.appUrl);
  const deadline =
    method === 'oxxo' && data.expiresAt !== null && data.expiresAt !== undefined
      ? dateOf(kind, data, 'expiresAt')
      : null;
  const how =
    method === 'oxxo'
      ? `Paga ${pesos(amount)} con la ficha de OXXO${deadline === null ? '' : ` antes del ${deadline}`}.`
      : `Haz una transferencia SPEI por ${pesos(amount)} con los datos que te mostramos al terminar tu compra.`;
  return {
    subject:
      method === 'oxxo'
        ? 'Tu ficha de OXXO para pagar en Studiare'
        : 'Tu transferencia SPEI en Studiare está pendiente',
    paragraphs: [
      greeting(ctx.alias),
      `Tu compra de ${title} espera tu pago. ${how}`,
      'Cuando llegue el pago, tu acceso se activa solo y te avisamos por otro correo.',
      'Por seguridad no repetimos aquí la referencia de pago. La ves de nuevo en la pantalla del botón.',
    ],
    link: { label: 'Ver cómo pagar', url },
    branded: true,
    preheader:
      method === 'oxxo'
        ? `Paga ${pesos(amount)} en OXXO${deadline === null ? '' : ` antes del ${deadline}`} para activar tu acceso.`
        : `Haz tu transferencia SPEI por ${pesos(amount)} para activar tu acceso.`,
  };
}

/**
 * La ficha de OXXO o el pago por SPEI venció sin pago. No se cobró nada y el acceso no se activó. Dice qué pasó y
 * cómo volver a comprar. No lleva referencia ni datos de pago. Sin forma de pago en la cola se toma por OXXO
 */
function courseExpiredTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  const title = titleOf(kind, data);
  const amount = amountOf(data);
  if (amount === null) throw new MissingEmailData(kind, 'amountMxn');
  const method = data.method ?? 'oxxo';
  if (method !== 'oxxo' && method !== 'spei') throw new MissingEmailData(kind, 'method');
  const expired =
    data.expiredAt === null || data.expiredAt === undefined
      ? null
      : dateOf(kind, data, 'expiredAt');
  const when = expired === null ? '' : ` el ${expired}`;
  if (method === 'spei') {
    return {
      subject: 'Tu pago por SPEI en Studiare venció',
      paragraphs: [
        greeting(ctx.alias),
        `El plazo para pagar ${title} (${pesos(amount)}) por transferencia SPEI venció${when}. No recibimos el pago y tu acceso no se activó.`,
        'Si todavía quieres el curso, haz la compra otra vez y te damos datos nuevos para tu transferencia.',
        'Si ya hiciste la transferencia antes de que venciera, escríbenos con tu comprobante y lo revisamos.',
      ],
      link: { label: 'Volver a la tienda', url: appPage(ctx.appUrl, '/tienda') },
      branded: true,
      preheader: 'Tu acceso no se activó. Puedes comprar otra vez y pedir datos nuevos.',
    };
  }
  return {
    subject: 'Tu ficha de OXXO en Studiare venció',
    paragraphs: [
      greeting(ctx.alias),
      `La ficha de OXXO para pagar ${title} (${pesos(amount)}) venció${when}. No se cobró nada y tu acceso no se activó.`,
      'Si todavía quieres el curso, haz la compra otra vez y te damos una ficha nueva.',
      'Si ya pagaste en OXXO antes de que venciera, escríbenos con tu comprobante y lo revisamos.',
    ],
    link: { label: 'Volver a la tienda', url: appPage(ctx.appUrl, '/tienda') },
    branded: true,
    preheader: 'No se cobró nada. Puedes comprar otra vez y pedir una ficha nueva.',
  };
}

/**
 * La vía por la que regresa el dinero de una devolución. La decide la base con la solicitud y la forma de pago. credits es
 * una compra que se pagó solo con créditos, y regresan los créditos y no dinero
 */
const REFUND_ROUTES = ['card', 'original', 'transfer', 'mercadopago', 'credits'] as const;
type RefundRoute = (typeof REFUND_ROUTES)[number];

function refundRouteOf(kind: EmailKind, data: Record<string, unknown>): RefundRoute {
  const route = REFUND_ROUTES.find((value) => value === data.route);
  if (route === undefined) throw new MissingEmailData(kind, 'route');
  return route;
}

/**
 * La compra se pagó con dinero y también con créditos (20270204000002). El dinero va por su vía y los créditos regresan al
 * saldo. Sin el dato, como en los correos que ya estaban en la cola, no se menciona
 */
const alsoCredits = (data: Record<string, unknown>, line: string): string[] =>
  data.withCredits === true ? [line] : [];

const purchasesLink = (appUrl: string) => ({
  label: 'Ver mis compras',
  url: appPage(appUrl, '/cuenta/compras'),
});

/** Qué sigue con el dinero de una devolución aprobada, según la vía */
const REFUND_NEXT: Record<RefundRoute, string> = {
  card: 'El dinero regresa a la tarjeta con la que pagaste.',
  original: 'El dinero regresa por el mismo medio con el que pagaste.',
  transfer:
    'Tu forma de pago no admite una devolución automática, así que el dinero regresa por transferencia bancaria. Si todavía no nos das la cuenta donde quieres recibirlo, escríbenos.',
  mercadopago:
    'Pagaste con Mercado Pago, así que la devolución la hace el equipo a mano. Si quieres saber cómo va, escríbenos.',
  credits: 'Pagaste solo con créditos, así que tus créditos regresan a tu saldo.',
};

/**
 * La solicitud de devolución se resolvió (20270122000004). Aprobada dice por qué vía regresa el dinero y que el acceso
 * sigue hasta que la devolución quede hecha. Rechazada lleva el motivo que escribió el equipo, el mismo que el alumno
 * ve en Mis compras, y dice que su acceso sigue. Sin montos ni plazos
 */
function refundResolvedTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  const title = titleOf(kind, data);
  if (data.decision === 'approved') {
    const route = refundRouteOf(kind, data);
    return {
      subject: 'Aprobamos tu devolución en Studiare',
      paragraphs: [
        greeting(ctx.alias),
        `Aprobamos la devolución de ${title}.`,
        REFUND_NEXT[route],
        ...alsoCredits(data, 'Los créditos que usaste en esa compra también regresan a tu saldo.'),
        'Tu acceso sigue activo mientras tanto y termina cuando la devolución quede hecha. Cuando eso pase te avisamos por otro correo.',
      ],
      link: purchasesLink(ctx.appUrl),
      branded: true,
      preheader: `La devolución de ${title} quedó aprobada.`,
    };
  }
  if (data.decision !== 'rejected') throw new MissingEmailData(kind, 'decision');
  const note =
    typeof data.note === 'string' ? data.note.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
  return {
    subject: 'Revisamos tu solicitud de devolución en Studiare',
    paragraphs: [
      greeting(ctx.alias),
      `Revisamos tu solicitud de devolución de ${title} y no la pudimos aprobar.`,
      ...(note === '' ? [] : [`El motivo es este. ${note}`]),
      'Tu acceso sigue activo como antes. Si crees que hay un error, escríbenos y lo revisamos.',
    ],
    link: purchasesLink(ctx.appUrl),
    branded: true,
    preheader: `No pudimos aprobar la devolución de ${title}. Tu acceso sigue activo.`,
  };
}

/** Por dónde regresó el dinero de una devolución ya hecha, según la vía. Sin plazos */
const REFUND_DONE: Record<RefundRoute, string> = {
  card: 'El dinero regresa a la tarjeta con la que pagaste. Cuándo lo ves reflejado depende de tu banco.',
  original:
    'El dinero regresa por el mismo medio con el que pagaste. Cuándo lo ves reflejado depende de tu banco.',
  transfer: 'Te regresamos el dinero por transferencia bancaria, a la cuenta que nos diste.',
  mercadopago:
    'La devolución de un pago de Mercado Pago la hace el equipo a mano. Si no la encuentras, escríbenos y te decimos por dónde salió.',
  credits:
    'Pagaste solo con créditos, así que ya regresaron a tu saldo. Conservan la fecha de vencimiento que tenían.',
};

/**
 * La devolución quedó hecha y el acceso terminó (20270122000004). Dice por qué vía regresa el dinero, sin prometer
 * plazos ni repetir el monto
 */
function refundDoneTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  const title = titleOf(kind, data);
  const route = refundRouteOf(kind, data);
  return {
    subject: 'Tu devolución en Studiare quedó hecha',
    paragraphs: [
      greeting(ctx.alias),
      `Ya hicimos la devolución de ${title}. Tu acceso a ese contenido terminó.`,
      REFUND_DONE[route],
      ...alsoCredits(
        data,
        'Los créditos que usaste en esa compra ya regresaron a tu saldo. Conservan la fecha de vencimiento que tenían.',
      ),
      'Si algo no cuadra, escríbenos y lo revisamos.',
    ],
    link: purchasesLink(ctx.appUrl),
    branded: true,
    preheader: `La devolución de ${title} quedó hecha y tu acceso terminó.`,
  };
}

/**
 * El equipo dio un acceso a mano y el admin pidió avisar (20270122000004). Dice qué se abrió y hasta cuándo, con el
 * botón a Mis cursos. Un curso, una unidad o una clase llevan su título. Las herramientas y todos los cursos no
 */
function accessGrantedTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  const until = dateOf(kind, data, 'accessEnd');
  const scope = data.scope;
  let what: string;
  if (scope === 'tools') what = 'las herramientas de estudio';
  else if (scope === 'all_courses') what = 'todos los cursos';
  else if (scope === 'lesson' || scope === 'block' || scope === 'subject') {
    what = titleOf(kind, data);
  } else throw new MissingEmailData(kind, 'scope');
  return {
    subject:
      scope === 'tools' || scope === 'all_courses'
        ? `Ya tienes acceso a ${what} de Studiare`
        : 'Ya tienes un acceso nuevo en Studiare',
    paragraphs: [
      greeting(ctx.alias),
      `El equipo de Studiare te dio acceso a ${what}.`,
      `Tu acceso dura hasta el ${until}.`,
      scope === 'tools'
        ? 'Entra a Studiare para usarlas. Si algo no se ve como esperas, escríbenos y lo revisamos.'
        : 'Entra a Mis cursos para empezar. Si algo no se ve como esperas, escríbenos y lo revisamos.',
    ],
    link: { label: 'Ir a Mis cursos', url: appPage(ctx.appUrl, '/mis-cursos') },
    branded: true,
    preheader: `Tienes acceso a ${what} hasta el ${until}.`,
  };
}

/** Los títulos de lo que vence, de 1 a 5, cada uno en una línea. Los deja la base, nunca los escribe el alumno */
function titlesOf(kind: EmailKind, data: Record<string, unknown>): string[] {
  const value = data.titles;
  if (!Array.isArray(value) || value.length < 1 || value.length > 5) {
    throw new MissingEmailData(kind, 'titles');
  }
  return (value as unknown[]).map((item) => {
    const title = typeof item === 'string' ? item.replace(/\s+/g, ' ').trim() : '';
    if (title === '' || title.length > 200) throw new MissingEmailData(kind, 'titles');
    return title;
  });
}

/**
 * Un acceso comprado está por vencer. Dice qué vence y qué día, y lleva a la ficha del curso para comprarlo otra vez.
 * Si lo que vence es de varios cursos lleva a Mis cursos. No dice precios ni promete nada sobre lo que el alumno
 * guardó. Es un aviso que se puede dejar de recibir escribiendo al equipo, y la base no lo encola a quien se dio de baja.
 * Lleva el pie de todos los correos de la cuenta, con el correo de ayuda si existe
 */
function courseExpiringTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  const titles = titlesOf(kind, data);
  const count = typeof data.count === 'number' ? data.count : titles.length;
  if (!Number.isInteger(count) || count < titles.length) throw new MissingEmailData(kind, 'count');
  const date = dateOf(kind, data, 'accessEnd');
  const slug = typeof data.slug === 'string' && COURSE_SLUG.test(data.slug) ? data.slug : null;
  const [first = ''] = titles;
  const rest = count - titles.length;
  const list = `${titles.join(', ')}${rest > 0 ? ` y ${rest} más` : ''}`;
  const single = count === 1;
  return {
    subject: single
      ? `Tu acceso a ${first} vence el ${date}`
      : `${count} de tus accesos en Studiare vencen el ${date}`,
    paragraphs: [
      greeting(ctx.alias),
      single
        ? `Tu acceso a ${first} vence el ${date}. Después de ese día ya no podrás abrir sus clases ni sus materiales.`
        : `El ${date} vencen ${count} de tus accesos (${list}). Después de ese día ya no podrás abrir sus clases ni sus materiales.`,
      slug === null
        ? 'Si quieres seguir con ellos, en Mis cursos ves cuáles son. Cuando venzan podrás comprarlos otra vez desde su página.'
        : 'Si quieres seguir, cuando venza podrás comprarlo otra vez desde la página del curso.',
      'Si no quieres recibir estos avisos, escríbenos y los apagamos.',
    ],
    link:
      slug === null
        ? { label: 'Ir a Mis cursos', url: appPage(ctx.appUrl, '/mis-cursos') }
        : { label: 'Ver el curso', url: appPage(ctx.appUrl, `/cursos/${slug}`) },
    branded: true,
    preheader: single
      ? `Vence el ${date}. Puedes comprarlo otra vez desde su página.`
      : `Vencen el ${date}. En Mis cursos ves cuáles son.`,
  };
}

/** El enlace de la ficha o de los datos de pago que aloja Stripe, si la base lo dejó en la cola. Solo https */
function voucherUrlOf(data: Record<string, unknown>): string | null {
  const value = data.voucherUrl;
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Tu cuenta ya está en la nueva Studiare. Lleva el enlace de un solo uso para crear la contraseña, que pone
 * quien manda el correo en el contexto. Debe ser una dirección https
 */
function migrationTemplate(kind: EmailKind, ctx: EmailContext): Template {
  let action: URL;
  try {
    action = new URL(ctx.actionUrl ?? '');
  } catch {
    throw new MissingEmailData(kind, 'actionUrl');
  }
  const local = action.protocol === 'http:' && action.hostname === 'localhost';
  if (action.protocol !== 'https:' && !local) throw new MissingEmailData(kind, 'actionUrl');
  return {
    subject: 'Tu cuenta ya está en la nueva Studiare',
    paragraphs: [
      greeting(ctx.alias),
      'Studiare estrenó casa y tu cuenta ya está en la versión nueva. Tus cursos y tu acceso siguen contigo.',
      'Para entrar, crea tu contraseña con el botón de abajo. Solo lo haces una vez.',
      'El enlace sirve una sola vez y vence en poco tiempo. Si ya venció, la misma página te deja pedir uno nuevo.',
    ],
    link: { label: 'Crear mi contraseña', url: action.toString() },
    branded: true,
    preheader: 'Crea tu contraseña para entrar a la nueva Studiare. Solo lo haces una vez.',
  };
}

const EARLY_CODE = /^[A-Z0-9-]{4,32}$/;
const COURSE_SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** Un entero de la base dentro de un rango, como el porcentaje o el tope de usos */
function intOf(
  kind: EmailKind,
  data: Record<string, unknown>,
  field: string,
  min: number,
  max: number,
): number {
  const value = data[field];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new MissingEmailData(kind, field);
  }
  return value;
}

/**
 * El código de descuento del registro anticipado. El código, el porcentaje, el tope de usos y el título del curso
 * salen de la base (upcoming_courses), nunca del código. Dice dónde vale, que cada cuenta lo usa una vez, que se
 * puede compartir y cuándo deja de servir. codeLimit es a cuántas personas se les manda y maxUses cuántas veces sirve.
 * Sin maxUses vale codeLimit para las dos cosas, y con los dos vacíos el correo no menciona ningún tope. No saluda por nombre y explica qué hacer si la persona no se registró
 */
function waitlistCodeTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  const title = titleOf(kind, data);
  const code = typeof data.code === 'string' ? data.code : '';
  if (!EARLY_CODE.test(code)) throw new MissingEmailData(kind, 'code');
  const pct = intOf(kind, data, 'discountPct', 1, 99);
  const limit = data.codeLimit === null ? null : intOf(kind, data, 'codeLimit', 1, 100000);
  const maxUses =
    data.maxUses === null || data.maxUses === undefined
      ? limit
      : intOf(kind, data, 'maxUses', 1, 100000);
  const slug = typeof data.slug === 'string' && COURSE_SLUG.test(data.slug) ? data.slug : null;
  return {
    subject: `Tu código de descuento para ${title}`,
    paragraphs: [
      greeting(null),
      limit === null
        ? `Gracias por registrarte al curso de ${title} de Studiare. Este es tu código de descuento.`
        : `Gracias por registrarte al curso de ${title} de Studiare. Alcanzaste uno de los lugares con descuento y este es tu código.`,
      code,
      `Te da ${pct} % de descuento en el curso de ${title}. Lo podrás usar cuando el curso abra, y ese día te avisamos por correo.`,
      maxUses === null
        ? 'Cada cuenta lo puede usar una sola vez. Puedes compartirlo con tus amigos.'
        : `Cada cuenta lo puede usar una sola vez. Puedes compartirlo con tus amigos, pero deja de servir cuando se haya usado ${maxUses} veces.`,
      'Registrarte no te obliga a comprar nada.',
    ],
    link: {
      label: 'Ver el curso',
      url: appPage(ctx.appUrl, slug === null ? '/cursos' : `/proximamente/${slug}`),
    },
    footer:
      'Recibes este correo porque esta dirección se registró en el registro anticipado de Studiare. Si no fuiste tú o quieres darte de baja, escríbenos y borramos tu registro.',
    branded: true,
    preheader: `Tu código de ${pct} % de descuento para ${title}.`,
  };
}

/** El slug de una materia publicada, como lo guarda la base (subjects.slug) */
const SUBJECT_SLUG = /^(?=.{1,80}$)[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * El curso de un registro anticipado ya abrió (20270122000004). Lo pide el admin desde el panel, para un curso. Lleva
 * a la ficha del curso abierto y, si a ese registro le tocó descuento, su código. La base no lo encola si el cupón de
 * ese código no existe. Va a quien se registró, que quizá no tiene cuenta, así que no saluda por nombre. Sin el enlace
 * a la ficha no sale
 */
function waitlistOpenTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  const title = titleOf(kind, data);
  if (typeof data.slug !== 'string' || !SUBJECT_SLUG.test(data.slug)) {
    throw new MissingEmailData(kind, 'slug');
  }
  const withCode = data.code !== undefined && data.code !== null;
  const code = typeof data.code === 'string' ? data.code : '';
  if (withCode && !EARLY_CODE.test(code)) throw new MissingEmailData(kind, 'code');
  const pct = withCode ? intOf(kind, data, 'discountPct', 1, 99) : null;
  return {
    subject: withCode
      ? `Ya abrió ${title}, con tu código de descuento`
      : `Ya abrió el curso de ${title} en Studiare`,
    paragraphs: [
      greeting(null),
      `El curso de ${title} de Studiare ya abrió. Te avisamos porque te registraste antes de que abriera.`,
      ...(pct === null
        ? []
        : [
            'Este es tu código de descuento.',
            code,
            `Te da ${pct} % de descuento en el curso de ${title}. Escríbelo donde dice cupón al pagar. Cada cuenta lo puede usar una sola vez.`,
          ]),
      'Registrarte no te obliga a comprar nada.',
    ],
    link: { label: 'Ver el curso', url: appPage(ctx.appUrl, `/cursos/${data.slug}`) },
    footer:
      'Recibes este correo porque esta dirección se registró en el registro anticipado de Studiare. Si no fuiste tú o ya no quieres recibir avisos, escríbenos y borramos tu registro.',
    branded: true,
    preheader:
      pct === null
        ? `El curso de ${title} ya está abierto.`
        : `El curso de ${title} ya está abierto y tienes ${pct} % de descuento.`,
  };
}

/**
 * Un administrador le pide al instructor una semblanza o una foto nueva (20270110000003). No saluda por nombre ni dice
 * nada de su ficha, solo qué parte falta y dónde se cambia
 */
function profileRequestTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  if (data.part !== 'bio' && data.part !== 'photo') throw new MissingEmailData(kind, 'part');
  const what = data.part === 'bio' ? 'una semblanza nueva' : 'una foto nueva';
  return {
    subject: `Te pedimos ${what} para tu perfil de Studiare`,
    paragraphs: [
      greeting(null),
      `Un administrador de Studiare te pide ${what} para tu perfil de instructor.`,
      'La puedes cambiar en Panel del instructor, Mi perfil. Cuando la guardes la revisamos, y mientras tanto tu página sigue como está.',
    ],
    link: { label: 'Abrir mi perfil', url: appPage(ctx.appUrl, '/instructor/perfil') },
    branded: true,
    preheader: `Necesitamos ${what} para tu página de instructor.`,
  };
}

/** Lo que dice el correo de cada desenlace. El asunto no lleva el título, que puede ser largo */
const DELETION_LINES = {
  approved: {
    subject: 'Se eliminó tu curso, como lo pediste',
    line: (title: string) => `Se autorizó tu solicitud y ${title} ya no se ve ni se vende.`,
  },
  removed: {
    subject: 'Un administrador eliminó uno de tus cursos',
    line: (title: string) => `Un administrador eliminó tu curso ${title}. Ya no se ve ni se vende.`,
  },
  rejected: {
    subject: 'No se autorizó eliminar tu curso',
    line: (title: string) => `No se autorizó eliminar ${title}. El curso sigue como estaba.`,
  },
  restored: {
    subject: 'Se restauró uno de tus cursos',
    line: (title: string) => `Un administrador restauró tu curso ${title}. Regresó como estaba.`,
  },
} as const;

/** Lo que decidió el administrador sobre eliminar un curso (20270208000001). La nota la escribió una persona */
function courseDeletionTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  const { outcome } = data;
  if (
    outcome !== 'approved' &&
    outcome !== 'removed' &&
    outcome !== 'rejected' &&
    outcome !== 'restored'
  ) {
    throw new MissingEmailData(kind, 'outcome');
  }
  const title = titleOf(kind, data);
  const { subject, line } = DELETION_LINES[outcome];
  const note = typeof data.note === 'string' ? data.note.trim() : '';
  const gone = outcome === 'approved' || outcome === 'removed';
  return {
    subject,
    paragraphs: [
      greeting(null),
      line(title),
      ...(note === '' ? [] : ['Esto escribió el administrador.', note]),
      ...(gone ? ['Tus alumnos con acceso lo conservan hasta que venza.'] : []),
    ],
    link: { label: 'Ver mis cursos', url: appPage(ctx.appUrl, '/instructor') },
    branded: true,
    preheader: line(title),
  };
}

/** Lo que dice el correo de cada alerta delicada. Las demás llevan un texto general */
const ALERT_LINES = new Map<unknown, string>([
  ['role_changed', 'Cambió el rol de una cuenta.'],
  ['account_email_changed', 'Una cuenta cambió su correo por fuera de la página.'],
  ['price_changed', 'Cambió el precio de un producto.'],
  ['access_batch_given', 'Se dieron accesos a varias personas a la vez.'],
  ['feature_flags_changed', 'Se prendió o se apagó una función de la página.'],
  ['alert_recipient_changed', 'Cambió la cuenta que recibe estas alertas por correo.'],
]);

function securityAlertTemplate(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): Template {
  if (typeof data.alert !== 'string' || !/^[a-z][a-z0-9_]{2,39}$/.test(data.alert)) {
    throw new MissingEmailData(kind, 'alert');
  }
  return {
    subject: 'Hay una alerta nueva en Studiare',
    paragraphs: [
      ALERT_LINES.get(data.alert) ?? 'Hay un aviso nuevo por revisar.',
      'Revísala en Studiare, Administración, Avisos. Si no reconoces el cambio, entra hoy mismo y cambia tu contraseña.',
      'De cada tipo de alerta llega a lo más un correo por hora, así que puede haber más de una.',
    ],
    link: { label: 'Ver los avisos', url: `${appPage(ctx.appUrl, '/admin')}#avisos` },
  };
}

function template(kind: EmailKind, data: Record<string, unknown>, ctx: EmailContext): Template {
  switch (kind) {
    case 'trial_ending': {
      const date = dateOf(kind, data, 'trialEnd');
      const plan = planOf(kind, data);
      const amount = pesos(amountOf(data) ?? PLAN_PRICES_MXN[plan]);
      return {
        subject: `Tu prueba gratis de Studiare termina el ${date}`,
        paragraphs: [
          greeting(ctx.alias),
          `Tu prueba gratis termina el ${date}. Ese día se cobran ${amount} a tu tarjeta y tu plan ${PLAN_NAMES[plan]} sigue sin cortes.`,
          `Si no quieres continuar, cancela antes en Studiare, Suscripción, Administrar suscripción. Después del primer cobro tienes ${GUARANTEE_DAYS} días de garantía.`,
        ],
        link: { label: 'Ver mi suscripción', url: subscriptionUrl(ctx.appUrl) },
      };
    }
    case 'pass_expiring': {
      const date = dateOf(kind, data, 'passEnd');
      const plan = planOf(kind, data);
      const length = plan === 'annual' || plan === 'founder_annual' ? '1 año' : '1 mes';
      return {
        subject: `Tu pase de Studiare vence el ${date}`,
        paragraphs: [
          greeting(ctx.alias),
          `Tu pase de ${length} vence el ${date}.`,
          'Para no perder tu plan, paga otro periodo con OXXO o SPEI, o cámbiate a tarjeta con renovación automática en Suscripción.',
        ],
        link: { label: 'Ir a Suscripción', url: subscriptionUrl(ctx.appUrl) },
      };
    }
    case 'invoice_requested': {
      const amount = amountOf(data);
      if (amount === null) throw new MissingEmailData(kind, 'amountMxn');
      // Para el equipo. Sin RFC ni datos fiscales, que se ven solo dentro de la app
      return {
        subject: 'Nueva solicitud de factura',
        paragraphs: [
          `Hay una solicitud de factura nueva por ${pesos(amount)}.`,
          'Revísala en Studiare, Administración, Pagos.',
        ],
        link: { label: 'Abrir Studiare', url: new URL(ctx.appUrl).toString() },
      };
    }
    case 'content_report': {
      // Para el médico asignado o para el equipo. Sin el alumno ni el texto de la pregunta (4.6)
      const key = questionKeyOf(kind, data);
      const reason = REPORT_REASONS.get(data.reason);
      if (reason === undefined) throw new MissingEmailData(kind, 'reason');
      const open = typeof data.openReports === 'number' ? Math.floor(data.openReports) : 0;
      return {
        subject: 'Nuevo reporte en una pregunta que revisas',
        paragraphs: [
          greeting(ctx.alias),
          `Un alumno reportó ${reason} en la pregunta ${key}. Revísala en Studiare, Médico, Reportes.`,
          ...(open > 1 ? [`La pregunta tiene ${open} reportes abiertos.`] : []),
        ],
        link: { label: 'Ver los reportes', url: appPage(ctx.appUrl, '/medico/reportes') },
      };
    }
    case 'distractor_flags': {
      // Para el médico asignado. Cuántas opciones y hasta 10 claves de pregunta, sin texto ni alumnos
      const flags = countOf(kind, data, 'flags');
      const keys = questionKeysOf(kind, data);
      const options =
        flags === 1 ? '1 opción que casi nadie elige' : `${flags} opciones que casi nadie elige`;
      return {
        subject: 'Opciones por revisar en tus preguntas',
        paragraphs: [
          greeting(ctx.alias),
          `La calibración de anoche encontró ${options} en preguntas que revisas (${keys.join(', ')}). Revísalas en Studiare, Médico, Reportes.`,
        ],
        link: { label: 'Ver los reportes', url: appPage(ctx.appUrl, '/medico/reportes') },
      };
    }
    case 'daily_review_reminder':
      return reminderTemplate(kind, data, ctx);
    case 'course_purchase':
      return coursePurchaseTemplate(kind, data, ctx);
    case 'course_payment_pending':
      return coursePendingTemplate(kind, data, ctx);
    case 'course_payment_expired':
      return courseExpiredTemplate(kind, data, ctx);
    case 'course_access_expiring':
      return courseExpiringTemplate(kind, data, ctx);
    case 'course_refund_resolved':
      return refundResolvedTemplate(kind, data, ctx);
    case 'course_refund_done':
      return refundDoneTemplate(kind, data, ctx);
    case 'course_access_granted':
      return accessGrantedTemplate(kind, data, ctx);
    case 'migration_welcome':
      return migrationTemplate(kind, ctx);
    case 'waitlist_early_code':
      return waitlistCodeTemplate(kind, data, ctx);
    case 'waitlist_course_open':
      return waitlistOpenTemplate(kind, data, ctx);
    case 'instructor_profile_request':
      return profileRequestTemplate(kind, data, ctx);
    case 'course_deletion_notice':
      return courseDeletionTemplate(kind, data, ctx);
    case 'security_alert':
      return securityAlertTemplate(kind, data, ctx);
  }
}

interface HtmlParts {
  paragraphs: string[];
  link: { label: string; url: string };
  footerLinks: { label: string; url: string }[];
  footer: string;
}

/** El HTML sencillo de los correos de servicio y de los recordatorios, sin la marca */
function plainHtml({ paragraphs, link, footerLinks, footer }: HtmlParts): string {
  return [
    '<!doctype html>',
    '<html lang="es-MX">',
    '<body style="font-family: system-ui, sans-serif; line-height: 1.5; color: #1f2937;">',
    ...paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
    `<p><a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a></p>`,
    ...(footerLinks.length > 0
      ? [
          `<p style="font-size: 12px;">${footerLinks
            .map((item) => `<a href="${escapeHtml(item.url)}">${escapeHtml(item.label)}</a>`)
            .join(' · ')}</p>`,
        ]
      : []),
    `<p style="font-size: 12px; color: #6b7280;">${escapeHtml(footer)}</p>`,
    '</body>',
    '</html>',
  ].join('\n');
}

const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/**
 * El HTML de los correos de pregrado. Tablas con estilos en línea, 600 px de ancho, fuente del sistema, sin
 * scripts ni imágenes ni fuentes remotas, y un bloque de modo oscuro que los programas que no lo entienden
 * ignoran. El texto de vista previa va oculto al inicio. El botón es un enlace con relleno
 */
function brandedHtml({
  subject,
  preheader,
  paragraphs,
  link,
  footerLinks,
  footer,
}: HtmlParts & { subject: string; preheader?: string }): string {
  const color = EMAIL_BRAND.color;
  const [first = '', ...rest] = paragraphs;
  const body = (value: string) =>
    `<p class="text" style="margin: 0 0 16px; font-size: 16px; line-height: 24px; color: #1f2937;">${escapeHtml(value)}</p>`;
  return [
    '<!doctype html>',
    '<html lang="es-MX">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light dark">',
    '<meta name="supported-color-schemes" content="light dark">',
    `<title>${escapeHtml(subject)}</title>`,
    '<style>',
    '@media (prefers-color-scheme: dark) {',
    '  .page { background-color: #0b1220 !important; }',
    '  .card { background-color: #162033 !important; }',
    '  .text { color: #e5e7eb !important; }',
    '  .muted { color: #9ca3af !important; }',
    '  .brand { color: #bfdbfe !important; border-top-color: #93c5fd !important; }',
    '  .button { background-color: #93c5fd !important; color: #0b1b3a !important; }',
    '  .link { color: #bfdbfe !important; }',
    '}',
    '</style>',
    '</head>',
    `<body class="page" style="margin: 0; padding: 0; background-color: #f3f4f6; font-family: ${FONT};">`,
    ...(preheader
      ? [
          `<div style="display: none; max-height: 0; overflow: hidden; opacity: 0; color: transparent; font-size: 1px; line-height: 1px;">${escapeHtml(preheader)}</div>`,
        ]
      : []),
    '<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f3f4f6;">',
    '<tr><td align="center" style="padding: 24px 12px;">',
    '<table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; background-color: #ffffff; border-radius: 8px;">',
    `<tr><td class="brand" style="padding: 20px 28px 12px; border-top: 4px solid ${color}; border-radius: 8px 8px 0 0; font-family: ${FONT}; font-size: 20px; font-weight: 700; color: ${color};">${EMAIL_BRAND.name}</td></tr>`,
    `<tr><td style="padding: 8px 28px 4px; font-family: ${FONT};">`,
    body(first),
    ...rest.map(body),
    '</td></tr>',
    `<tr><td style="padding: 8px 28px 24px; font-family: ${FONT};">`,
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>',
    `<td class="button" bgcolor="${color}" style="border-radius: 6px; background-color: ${color};"><a class="button" href="${escapeHtml(link.url)}" style="display: inline-block; padding: 14px 24px; font-family: ${FONT}; font-size: 16px; font-weight: 700; line-height: 20px; color: #ffffff; text-decoration: none; border-radius: 6px; background-color: ${color};">${escapeHtml(link.label)}</a></td>`,
    '</tr></table>',
    '</td></tr>',
    ...(footerLinks.length > 0
      ? [
          `<tr><td class="muted" style="padding: 0 28px 8px; font-family: ${FONT}; font-size: 13px; line-height: 20px; color: #4b5563;">${footerLinks
            .map(
              (item) =>
                `<a class="link" href="${escapeHtml(item.url)}" style="color: ${color};">${escapeHtml(item.label)}</a>`,
            )
            .join(' · ')}</td></tr>`,
        ]
      : []),
    `<tr><td class="muted" style="padding: 12px 28px 24px; border-top: 1px solid #e5e7eb; font-family: ${FONT}; font-size: 13px; line-height: 20px; color: #4b5563;">${escapeHtml(footer)}</td></tr>`,
    '</table>',
    '</td></tr>',
    '</table>',
    '</body>',
    '</html>',
  ].join('\n');
}

/**
 * Arma el asunto, el texto, el HTML y las etiquetas de un correo de la cola. Lanza si faltan datos,
 * para que el correo quede failed con el motivo y no salga a medias
 */
export function renderEmail(
  kind: EmailKind,
  data: Record<string, unknown>,
  ctx: EmailContext,
): RenderedEmail {
  const {
    subject,
    paragraphs,
    link,
    footerLinks = [],
    footer: ownFooter,
    headers,
    branded = false,
    preheader,
  } = template(kind, data, ctx);
  const support = ctx.supportEmail?.trim() ?? '';
  const baseFooter = ownFooter ?? 'Recibes este correo por tu cuenta de Studiare.';
  const footer =
    support === '' ? baseFooter : `${baseFooter} Si tienes dudas, escríbenos a ${support}.`;
  const text = [
    ...paragraphs,
    `${link.label} en ${link.url}`,
    ...footerLinks.map((item) => `${item.label} en ${item.url}`),
    footer,
  ].join('\n\n');
  const html = branded
    ? brandedHtml({ subject, preheader, paragraphs, link, footerLinks, footer })
    : plainHtml({ paragraphs, link, footerLinks, footer });
  return {
    subject,
    text,
    html,
    // Resend acepta letras, números, guion y guion bajo en las etiquetas
    tags: [
      { name: 'app', value: 'studiare' },
      { name: 'kind', value: kind },
    ],
    ...(headers ? { headers } : {}),
  };
}

/**
 * El envío sin llaves, que no manda nada. Deja una línea en el registro con el tipo de correo, sin
 * destinatario, alias ni clave, y devuelve un id que dice que no salió. Es el de desarrollo y el de las
 * pruebas; en producción el envío real es ResendSender
 */
export function createNoopSender(log: (line: string) => void): EmailSender {
  return {
    send(message) {
      const kind = message.tags.find((tag) => tag.name === 'kind')?.value ?? 'desconocido';
      log(`Correo ${kind} sin enviar. El envío de correos no está configurado`);
      return Promise.resolve({ id: 'noop' });
    },
  };
}

export const noopSender: EmailSender = createNoopSender((line) => {
  console.error(line);
});
