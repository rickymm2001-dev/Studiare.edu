import { describe, expect, it } from 'vitest';
import { BRAND } from '../../../src/config/brand.ts';
import {
  EMAIL_BRAND,
  EMAIL_KINDS,
  WAITLIST_EMAIL_KINDS,
  createNoopSender,
  renderEmail,
  type EmailContext,
  type EmailKind,
} from './email.ts';

const ctx: EmailContext = {
  appUrl: 'https://app.ejemplo.mx/Studiare-ENARM/',
  supportEmail: null,
  alias: 'Dra. Luna',
};

/** La ficha de baja de un alumno de prueba, 36 caracteres hexadecimales como la deja la base */
const TOKEN = '0123456789abcdef0123456789abcdef0123';

/** El contexto del recordatorio, con el enlace de baja de la página de la app y el de un clic de la función */
const reminderCtx: EmailContext = {
  ...ctx,
  unsubscribeUrl: `https://app.ejemplo.mx/Studiare-ENARM/correo/baja?t=${TOKEN}`,
  oneClickUrl: `https://proyecto.supabase.co/functions/v1/email-unsubscribe?t=${TOKEN}`,
};

const ORDER = '0b8f5f8e-1d6a-4c55-9e8e-7f3c2a1b0c9d';
const WELCOME_LINK =
  'https://app.ejemplo.mx/Studiare-ENARM/bienvenida/crear-contrasena?token_hash=abc123&type=recovery';

/** Los datos como los deja la base en email_outbox, con las fechas como las manda PostgREST */
const samples: Record<EmailKind, Record<string, unknown>> = {
  trial_ending: { trialEnd: '2026-10-21T16:00:00+00:00', plan: 'founder', amountMxn: 79 },
  pass_expiring: { passEnd: '2026-11-13T05:59:59+00:00', plan: 'monthly' },
  invoice_requested: { requestId: '0b8f5f8e-1d6a-4c55-9e8e-7f3c2a1b0c9d', amountMxn: 1499 },
  content_report: { questionKey: 'GO-0001', reason: 'wrong_key', openReports: 1 },
  distractor_flags: { flags: 3, questionKeys: ['GO-0001', 'MI-0420'] },
  daily_review_reminder: { due: 37, newAvailable: 10, day: '2026-10-20' },
  course_purchase: { title: 'Mediastino', amountMxn: 120, accessEnd: '2027-01-12T18:00:00+00:00' },
  course_payment_pending: {
    orderId: ORDER,
    title: 'Mediastino',
    amountMxn: 120,
    method: 'oxxo',
    expiresAt: '2026-12-14T05:59:59+00:00',
  },
  course_payment_expired: {
    orderId: ORDER,
    title: 'Mediastino',
    amountMxn: 120,
    method: 'oxxo',
    expiredAt: '2026-12-14T05:59:59+00:00',
  },
  course_access_expiring: {
    titles: ['Anatomía'],
    count: 1,
    accessEnd: '2027-02-10T18:00:00+00:00',
    stage: 30,
    slug: 'anatomia',
  },
  course_refund_resolved: { title: 'Mediastino', decision: 'approved', route: 'card' },
  course_refund_done: { title: 'Mediastino', route: 'card' },
  course_access_granted: {
    scope: 'subject',
    title: 'Anatomía',
    accessEnd: '2027-06-30T05:59:59+00:00',
  },
  migration_welcome: {},
  waitlist_early_code: {
    title: 'Investigación',
    slug: 'investigacion',
    code: 'CODIGO-DE-PRUEBA',
    discountPct: 15,
    codeLimit: 50,
  },
  waitlist_course_open: {
    title: 'Investigación',
    slug: 'investigacion-clinica',
    code: 'CODIGO-DE-PRUEBA',
    discountPct: 15,
  },
  instructor_profile_request: { part: 'bio' },
  course_deletion_notice: { outcome: 'approved', title: 'Anatomía', note: null },
  security_alert: { alert: 'role_changed' },
};

/** El contexto de cada tipo: el recordatorio necesita su enlace de baja y los demás no */
const ctxOf = (kind: EmailKind): EmailContext =>
  kind === 'daily_review_reminder'
    ? reminderCtx
    : kind === 'migration_welcome'
      ? { ...ctx, actionUrl: WELCOME_LINK }
      : ctx;

/** El texto sin direcciones web, que sí llevan dos puntos */
const withoutUrls = (value: string) => value.replace(/https?:\/\/\S+/g, '');

describe('plantillas de correo', () => {
  it('fin de la prueba con la fecha de Ciudad de México, el monto, el plan y la garantía', () => {
    const email = renderEmail('trial_ending', samples.trial_ending, ctx);
    expect(email.subject).toBe('Tu prueba gratis de Studiare termina el 21 de octubre de 2026');
    expect(email.text).toContain('Hola, Dra. Luna.');
    expect(email.text).toContain(
      'Tu prueba gratis termina el 21 de octubre de 2026. Ese día se cobran $79 MXN a tu tarjeta y tu plan Mensual Fundador sigue sin cortes.',
    );
    expect(email.text).toContain(
      'cancela antes en Studiare, Suscripción, Administrar suscripción. Después del primer cobro tienes 7 días de garantía.',
    );
    expect(email.text).toContain(
      'Ver mi suscripción en https://app.ejemplo.mx/Studiare-ENARM/suscripcion',
    );
  });

  it('sin monto usa el precio del plan', () => {
    const email = renderEmail(
      'trial_ending',
      { trialEnd: '2026-10-21T16:00:00Z', plan: 'annual' },
      ctx,
    );
    expect(email.text).toContain('se cobran $1,499 MXN a tu tarjeta y tu plan Anual sigue');
  });

  it('el pase que vence dice si es de 1 mes o de 1 año y cómo seguir', () => {
    const month = renderEmail('pass_expiring', samples.pass_expiring, ctx);
    // 05:59:59 UTC del 13 es el 12 a las 23:59:59 en Ciudad de México
    expect(month.subject).toBe('Tu pase de Studiare vence el 12 de noviembre de 2026');
    expect(month.text).toContain('Tu pase de 1 mes vence el 12 de noviembre de 2026.');
    expect(month.text).toContain(
      'paga otro periodo con OXXO o SPEI, o cámbiate a tarjeta con renovación automática en Suscripción.',
    );
    const year = renderEmail('pass_expiring', { ...samples.pass_expiring, plan: 'annual' }, ctx);
    expect(year.text).toContain('Tu pase de 1 año vence');
  });

  it('la solicitud de factura va al equipo con el monto y sin datos fiscales', () => {
    const email = renderEmail('invoice_requested', samples.invoice_requested, ctx);
    expect(email.subject).toBe('Nueva solicitud de factura');
    expect(email.text).toContain(
      'Hay una solicitud de factura nueva por $1,499 MXN.\n\nRevísala en Studiare, Administración, Pagos.',
    );
    expect(email.text).not.toContain('Hola');
    expect(email.text).not.toMatch(/RFC|0b8f5f8e/);
  });

  it('el reporte avisa al médico con la clave y el motivo, sin el alumno ni la pregunta', () => {
    const email = renderEmail('content_report', samples.content_report, ctx);
    expect(email.subject).toBe('Nuevo reporte en una pregunta que revisas');
    expect(email.text).toBe(
      [
        'Hola, Dra. Luna.',
        'Un alumno reportó que la respuesta marcada no es la correcta en la pregunta GO-0001. Revísala en Studiare, Médico, Reportes.',
        'Ver los reportes en https://app.ejemplo.mx/Studiare-ENARM/medico/reportes',
        'Recibes este correo por tu cuenta de Studiare.',
      ].join('\n\n'),
    );
    const many = renderEmail(
      'content_report',
      { questionKey: 'MI-0420', reason: 'clinical_error', openReports: 3 },
      { ...ctx, alias: null },
    );
    expect(many.text).toContain(
      'Hola.\n\nUn alumno reportó un error clínico en la pregunta MI-0420. Revísala en Studiare, Médico, Reportes.\n\nLa pregunta tiene 3 reportes abiertos.',
    );
    for (const [reason, phrase] of [
      ['typo', 'una errata'],
      ['outdated', 'información desactualizada'],
      ['other', 'otro problema'],
    ] as const) {
      expect(renderEmail('content_report', { questionKey: 'GO-0001', reason }, ctx).text).toContain(
        `Un alumno reportó ${phrase} en la pregunta GO-0001.`,
      );
    }
  });

  it('el reporte no sale sin clave o con un motivo que no existe', () => {
    expect(() => renderEmail('content_report', { reason: 'typo' }, ctx)).toThrow(
      'Falta questionKey para el correo content_report',
    );
    expect(() =>
      renderEmail('content_report', { questionKey: '<b>GO</b>', reason: 'typo' }, ctx),
    ).toThrow('Falta questionKey');
    expect(() =>
      renderEmail('content_report', { questionKey: 'GO-0001', reason: 'toString' }, ctx),
    ).toThrow('Falta reason para el correo content_report');
  });

  it('el resumen de opciones que casi nadie elige va al médico con las claves y sin texto ni alumnos', () => {
    const email = renderEmail('distractor_flags', samples.distractor_flags, ctx);
    expect(email.subject).toBe('Opciones por revisar en tus preguntas');
    expect(email.text).toBe(
      [
        'Hola, Dra. Luna.',
        'La calibración de anoche encontró 3 opciones que casi nadie elige en preguntas que revisas (GO-0001, MI-0420). Revísalas en Studiare, Médico, Reportes.',
        'Ver los reportes en https://app.ejemplo.mx/Studiare-ENARM/medico/reportes',
        'Recibes este correo por tu cuenta de Studiare.',
      ].join('\n\n'),
    );
    const one = renderEmail(
      'distractor_flags',
      { flags: 1, questionKeys: ['GO-0001'] },
      { ...ctx, alias: null },
    );
    expect(one.text).toContain(
      'Hola.\n\nLa calibración de anoche encontró 1 opción que casi nadie elige en preguntas que revisas (GO-0001).',
    );
  });

  it('el resumen de opciones no sale sin conteo, sin claves o con claves que no lo son', () => {
    expect(() => renderEmail('distractor_flags', { questionKeys: ['GO-0001'] }, ctx)).toThrow(
      'Falta flags para el correo distractor_flags',
    );
    expect(() =>
      renderEmail('distractor_flags', { flags: 0, questionKeys: ['GO-0001'] }, ctx),
    ).toThrow('Falta flags');
    expect(() =>
      renderEmail('distractor_flags', { flags: 2.5, questionKeys: ['GO-0001'] }, ctx),
    ).toThrow('Falta flags');
    expect(() => renderEmail('distractor_flags', { flags: 2 }, ctx)).toThrow(
      'Falta questionKeys para el correo distractor_flags',
    );
    expect(() => renderEmail('distractor_flags', { flags: 2, questionKeys: [] }, ctx)).toThrow(
      'Falta questionKeys',
    );
    expect(() =>
      renderEmail('distractor_flags', { flags: 2, questionKeys: ['<b>GO</b>'] }, ctx),
    ).toThrow('Falta questionKeys');
    expect(() =>
      renderEmail(
        'distractor_flags',
        { flags: 2, questionKeys: Array.from({ length: 11 }, (_, i) => `GO-${i + 1}`) },
        ctx,
      ),
    ).toThrow('Falta questionKeys');
  });

  it('ningún correo lleva dos puntos en sus frases, correos de personas ni RFC, y trata de tú', () => {
    for (const kind of EMAIL_KINDS) {
      const email = renderEmail(kind, samples[kind], ctxOf(kind));
      expect(withoutUrls(email.subject)).not.toContain(':');
      expect(withoutUrls(email.text)).not.toContain(':');
      expect(`${email.text} ${email.html.replace(/<style>[\s\S]*?<\/style>/, '')}`).not.toContain(
        '@',
      );
      expect(email.text).not.toMatch(/\busted\b|\bsu cuenta\b/i);
      expect(email.tags).toEqual([
        { name: 'app', value: 'studiare' },
        { name: 'kind', value: kind },
      ]);
    }
  });

  it('el correo de ayuda va al pie solo si existe', () => {
    const email = renderEmail('pass_expiring', samples.pass_expiring, {
      ...ctx,
      supportEmail: ' ayuda@studiare.mx ',
    });
    expect(email.text).toContain('Si tienes dudas, escríbenos a ayuda@studiare.mx.');
    expect(email.html).toContain('escríbenos a ayuda@studiare.mx.');
  });

  it('el HTML limpia el alias y saluda sin nombre si no hay', () => {
    const email = renderEmail('trial_ending', samples.trial_ending, {
      ...ctx,
      alias: '<b>Luna</b> & "Sol"',
    });
    expect(email.html).toContain('<p>Hola, &lt;b&gt;Luna&lt;/b&gt; &amp; &quot;Sol&quot;.</p>');
    expect(email.html).not.toContain('<b>Luna</b>');
    expect(email.html).toContain(
      '<a href="https://app.ejemplo.mx/Studiare-ENARM/suscripcion">Ver mi suscripción</a>',
    );
    expect(renderEmail('trial_ending', samples.trial_ending, { ...ctx, alias: '  ' }).text).toMatch(
      /^Hola\.\n/,
    );
  });

  it('lanza con el dato que falta, para que el correo no salga a medias', () => {
    expect(() => renderEmail('trial_ending', { plan: 'monthly' }, ctx)).toThrow(
      'Falta trialEnd para el correo trial_ending',
    );
    expect(() =>
      renderEmail('trial_ending', { trialEnd: '2026-10-21T16:00:00Z', plan: 'free' }, ctx),
    ).toThrow('Falta plan para el correo trial_ending');
    expect(() => renderEmail('pass_expiring', { passEnd: 'mañana', plan: 'monthly' }, ctx)).toThrow(
      'Falta passEnd',
    );
    expect(() => renderEmail('invoice_requested', { amountMxn: 0 }, ctx)).toThrow(
      'Falta amountMxn para el correo invoice_requested',
    );
  });
});

describe('recordatorio diario de repaso', () => {
  it('dice cuántas tarjetas vencen, las nuevas, y lleva el botón, el cambio de ajustes y la baja', () => {
    const email = renderEmail('daily_review_reminder', samples.daily_review_reminder, reminderCtx);
    expect(email.subject).toBe('Hoy te tocan 37 tarjetas en Studiare');
    expect(email.text).toBe(
      [
        'Hola, Dra. Luna.',
        'Hoy te tocan 37 tarjetas. Repasarlas a tiempo es lo que hace que no se te olviden.',
        'Además tienes 10 tarjetas nuevas.',
        'Repasar ahora en https://app.ejemplo.mx/Studiare-ENARM/repasar',
        'Cambiar mis recordatorios en https://app.ejemplo.mx/Studiare-ENARM/repasar?ajustes=recordatorios',
        `Darme de baja en https://app.ejemplo.mx/Studiare-ENARM/correo/baja?t=${TOKEN}`,
        'Recibes este correo porque prendiste los recordatorios en Ajustes del repaso. Ahí cambias la hora y los días.',
      ].join('\n\n'),
    );
    expect(email.html).toContain(
      '<a href="https://app.ejemplo.mx/Studiare-ENARM/repasar">Repasar ahora</a>',
    );
    expect(email.html).toContain(
      `<a href="https://app.ejemplo.mx/Studiare-ENARM/correo/baja?t=${TOKEN}">Darme de baja</a>`,
    );
    expect(email.html).toContain(
      '<a href="https://app.ejemplo.mx/Studiare-ENARM/repasar?ajustes=recordatorios">Cambiar mis recordatorios</a>',
    );
  });

  it('sin conteo conocido dice que el repaso espera y no inventa un número', () => {
    const email = renderEmail(
      'daily_review_reminder',
      { due: null, newAvailable: 0, day: '2026-10-20' },
      reminderCtx,
    );
    expect(email.subject).toBe('Tu repaso de hoy te espera');
    expect(email.text).toContain('Tu repaso de hoy te espera. Repasar a tiempo');
    expect(email.text).not.toMatch(/\d+ tarjeta|Además/);
    // El conteo ausente cuenta igual que null
    expect(renderEmail('daily_review_reminder', { day: '2026-10-20' }, reminderCtx).subject).toBe(
      'Tu repaso de hoy te espera',
    );
  });

  it('cuida el singular, el cero y las nuevas', () => {
    const one = renderEmail(
      'daily_review_reminder',
      { due: 1, newAvailable: 1, day: '2026-10-20' },
      reminderCtx,
    );
    expect(one.subject).toBe('Hoy te toca 1 tarjeta en Studiare');
    expect(one.text).toContain(
      'Hoy te toca 1 tarjeta. Repasarla a tiempo es lo que hace que no se te olvide.',
    );
    expect(one.text).toContain('Además tienes 1 tarjeta nueva.');
    const zero = renderEmail(
      'daily_review_reminder',
      { due: 0, newAvailable: 3, day: '2026-10-20' },
      reminderCtx,
    );
    expect(zero.subject).toBe('Hoy no tienes tarjetas vencidas en Studiare');
    expect(zero.text).toContain('Hoy no tienes tarjetas vencidas.');
    expect(zero.text).toContain('Además tienes 3 tarjetas nuevas.');
  });

  it('la baja de un clic va en los encabezados List-Unsubscribe y List-Unsubscribe-Post', () => {
    const email = renderEmail('daily_review_reminder', samples.daily_review_reminder, reminderCtx);
    expect(email.headers).toEqual({
      'List-Unsubscribe': `<https://proyecto.supabase.co/functions/v1/email-unsubscribe?t=${TOKEN}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    // El enlace del pie va a la página de la app y no a la función, para que un revisor de enlaces no dé de baja
    expect(email.text).not.toContain('functions/v1');
    expect(email.html).not.toContain('functions/v1');
    // Sin la dirección de un clic sale solo con el enlace del pie
    const { oneClickUrl: _omitted, ...withoutOneClick } = reminderCtx;
    expect(
      renderEmail('daily_review_reminder', samples.daily_review_reminder, withoutOneClick).headers,
    ).toBeUndefined();
  });

  it('solo el recordatorio lleva baja. Los correos de servicio no traen encabezados ni enlace', () => {
    for (const kind of EMAIL_KINDS.filter((item) => item !== 'daily_review_reminder')) {
      const email = renderEmail(kind, samples[kind], { ...reminderCtx, actionUrl: WELCOME_LINK });
      expect(email.headers, kind).toBeUndefined();
      expect(email.text, kind).not.toMatch(/Darme de baja|baja\?t=/);
      // Los correos de un registro anticipado van a alguien que quizá no tiene cuenta, y su pie lo dice
      if (!WAITLIST_EMAIL_KINDS.includes(kind)) {
        expect(email.text, kind).toContain('Recibes este correo por tu cuenta de Studiare.');
      }
    }
  });

  it('no sale sin el enlace de baja ni con un conteo que no se entiende', () => {
    expect(() => renderEmail('daily_review_reminder', samples.daily_review_reminder, ctx)).toThrow(
      'Falta unsubscribeUrl para el correo daily_review_reminder',
    );
    for (const due of [-1, 2.5, '3', {}]) {
      expect(() =>
        renderEmail('daily_review_reminder', { due, newAvailable: 0 }, reminderCtx),
      ).toThrow('Falta due para el correo daily_review_reminder');
    }
    expect(() =>
      renderEmail('daily_review_reminder', { due: 3, newAvailable: 'muchas' }, reminderCtx),
    ).toThrow('Falta newAvailable');
  });

  it('trata de tú, limpia el alias y suma el correo de ayuda al pie del recordatorio', () => {
    const email = renderEmail('daily_review_reminder', samples.daily_review_reminder, {
      ...reminderCtx,
      alias: '<b>Luna</b>',
      supportEmail: 'ayuda@studiare.mx',
    });
    expect(email.html).toContain('<p>Hola, &lt;b&gt;Luna&lt;/b&gt;.</p>');
    expect(email.text).toMatch(
      /Ajustes del repaso\. Ahí cambias la hora y los días\. Si tienes dudas, escríbenos a ayuda@studiare\.mx\.$/,
    );
    expect(email.text).not.toMatch(/\busted\b|\bsu cuenta\b/i);
  });

  it('un ajuste de la consulta del enlace no se cuela. La ficha se pone como viene', () => {
    const email = renderEmail('daily_review_reminder', samples.daily_review_reminder, {
      ...reminderCtx,
      settingsUrl: 'https://app.ejemplo.mx/Studiare-ENARM/repasar?ajustes=recordatorios&x=1',
    });
    expect(email.text).toContain(
      'Cambiar mis recordatorios en https://app.ejemplo.mx/Studiare-ENARM/repasar?ajustes=recordatorios&x=1',
    );
    expect(email.html).toContain('ajustes=recordatorios&amp;x=1');
  });
});

describe('envío sin llaves', () => {
  it('no manda nada y deja una línea sin destinatario, alias ni clave', async () => {
    const lines: string[] = [];
    const sender = createNoopSender((line) => lines.push(line));
    const rendered = renderEmail('trial_ending', samples.trial_ending, ctx);
    const result = await sender.send({
      ...rendered,
      to: 'alumna@ejemplo.mx',
      idempotencyKey: 'trial_ending:sub_1:2026-10-21',
    });
    expect(result).toEqual({ id: 'noop' });
    expect(lines).toEqual([
      'Correo trial_ending sin enviar. El envío de correos no está configurado',
    ]);
    expect(lines.join(' ')).not.toMatch(/alumna|Luna|sub_1/);
  });
});

describe('correos de pregrado, compra y migración', () => {
  it('la compra dice qué compró, el monto de la orden y hasta cuándo, con el botón a Mis cursos', () => {
    const email = renderEmail('course_purchase', samples.course_purchase, ctx);
    expect(email.subject).toBe('Tu compra en Studiare está lista');
    expect(email.text).toContain(
      'Recibimos tu pago de $120 MXN y ya activamos tu acceso a Mediastino.',
    );
    expect(email.text).toContain('Tu acceso dura hasta el 12 de enero de 2027.');
    expect(email.text).toContain(
      'Ir a Mis cursos en https://app.ejemplo.mx/Studiare-ENARM/mis-cursos',
    );
    expect(email.html).toContain(EMAIL_BRAND.name);
  });

  it('la compra no sale sin monto, título o fecha de fin', () => {
    const base = samples.course_purchase;
    for (const amountMxn of [undefined, null, '', -1, 'x']) {
      expect(() => renderEmail('course_purchase', { ...base, amountMxn }, ctx)).toThrow(
        'Falta amountMxn',
      );
    }
    expect(() => renderEmail('course_purchase', { ...base, title: ' ' }, ctx)).toThrow(
      'Falta title',
    );
    expect(() => renderEmail('course_purchase', { ...base, accessEnd: 'ayer' }, ctx)).toThrow(
      'Falta accessEnd',
    );
  });

  it('una compra cubierta con créditos dice que no se cobró nada', () => {
    for (const amountMxn of [0, '0', '0.00']) {
      const email = renderEmail('course_purchase', { ...samples.course_purchase, amountMxn }, ctx);
      expect(email.text).toContain(
        'Tus créditos cubrieron toda tu compra. No se cobró nada y ya activamos tu acceso a Mediastino.',
      );
      expect(email.text).not.toMatch(/Recibimos tu pago|\$/);
    }
  });

  it('la ficha de OXXO lleva la fecha límite y el enlace a ver cómo pagar, sin referencia', () => {
    const email = renderEmail('course_payment_pending', samples.course_payment_pending, ctx);
    expect(email.subject).toBe('Tu ficha de OXXO para pagar en Studiare');
    expect(email.text).toContain(
      'Paga $120 MXN con la ficha de OXXO antes del 13 de diciembre de 2026.',
    );
    expect(email.text).toContain(
      `Ver cómo pagar en https://app.ejemplo.mx/Studiare-ENARM/compra/resultado?orden=${ORDER}`,
    );
    expect(email.text).toContain('no repetimos aquí la referencia');
  });

  it('SPEI no lleva fecha límite y una orden mal escrita no sale', () => {
    const base = samples.course_payment_pending;
    const spei = renderEmail(
      'course_payment_pending',
      { ...base, method: 'spei', expiresAt: null },
      ctx,
    );
    expect(spei.subject).toBe('Tu transferencia SPEI en Studiare está pendiente');
    expect(spei.text).toContain('transferencia SPEI por $120 MXN');
    expect(spei.text).not.toContain(' antes del ');
    expect(() => renderEmail('course_payment_pending', { ...base, orderId: 'x' }, ctx)).toThrow(
      'Falta orderId',
    );
    expect(() => renderEmail('course_payment_pending', { ...base, method: 'card' }, ctx)).toThrow(
      'Falta method',
    );
  });

  it('una compra del carrito lleva a la pantalla con carrito y dice cuándo vence el primer acceso', () => {
    const checkout = '1c8f5f8e-1d6a-4c55-9e8e-7f3c2a1b0c9e';
    const { orderId: _order, ...withoutOrder } = samples.course_payment_pending;
    const pending = renderEmail(
      'course_payment_pending',
      { ...withoutOrder, checkoutId: checkout.toUpperCase(), title: 'Mediastino y 2 cursos más' },
      ctx,
    );
    expect(pending.text).toContain(
      `Ver cómo pagar en https://app.ejemplo.mx/Studiare-ENARM/compra/resultado?carrito=${checkout}`,
    );
    expect(pending.text).not.toContain('orden=');
    expect(() =>
      renderEmail('course_payment_pending', { ...withoutOrder, checkoutId: 'x' }, ctx),
    ).toThrow('Falta checkoutId');
    const paid = renderEmail(
      'course_purchase',
      { ...samples.course_purchase, checkoutId: checkout, itemCount: 3 },
      ctx,
    );
    expect(paid.text).toContain(
      'El primero de tus accesos en vencer dura hasta el 12 de enero de 2027.',
    );
  });

  it('la migración lleva el enlace de crear contraseña y exige una dirección segura', () => {
    const email = renderEmail('migration_welcome', {}, { ...ctx, actionUrl: WELCOME_LINK });
    expect(email.subject).toBe('Tu cuenta ya está en la nueva Studiare');
    expect(email.text).toContain(`Crear mi contraseña en ${WELCOME_LINK}`);
    expect(() => renderEmail('migration_welcome', {}, ctx)).toThrow('Falta actionUrl');
    expect(() =>
      renderEmail('migration_welcome', {}, { ...ctx, actionUrl: 'http://otro.mx/x' }),
    ).toThrow('Falta actionUrl');
  });

  it('la alerta dice qué cambió, lleva a los avisos y no sale sin su tipo', () => {
    const email = renderEmail('security_alert', { alert: 'role_changed' }, ctx);
    expect(email.text).toContain('Cambió el rol de una cuenta.');
    expect(email.text).toContain('/admin#avisos');
    // Un tipo que la función todavía no conoce sale con un texto general, sin el nombre técnico
    const other = renderEmail('security_alert', { alert: 'tipo_nuevo' }, ctx).text;
    expect(other).toContain('Hay un aviso nuevo por revisar.');
    expect(other).not.toContain('tipo_nuevo');
    for (const alert of [undefined, 7, '<b>x</b>']) {
      expect(() => renderEmail('security_alert', { alert }, ctx)).toThrow('Falta alert');
    }
  });

  it('ningún correo de pregrado nombra el examen de residencias', () => {
    for (const kind of [
      'course_purchase',
      'course_payment_pending',
      'course_payment_expired',
      'course_access_expiring',
      'course_refund_resolved',
      'course_refund_done',
      'course_access_granted',
      'waitlist_course_open',
      'migration_welcome',
      'instructor_profile_request',
      'course_deletion_notice',
    ] as const) {
      const email = renderEmail(kind, samples[kind], ctxOf(kind));
      expect(withoutUrls(`${email.subject} ${email.text}`)).not.toMatch(
        /enarm|residencia|especialidad/i,
      );
    }
  });

  it('el código del registro anticipado dice dónde vale, un uso por cuenta y el tope, sin saludar por nombre', () => {
    const data = samples.waitlist_early_code;
    const email = renderEmail('waitlist_early_code', data, { ...ctx, alias: 'Nombre ajeno' });
    expect(email.subject).toBe('Tu código de descuento para Investigación');
    expect(email.subject.length).toBeLessThan(60);
    expect(email.text).toContain('\n\nCODIGO-DE-PRUEBA\n\n');
    expect(email.text).toContain('Te da 15 % de descuento en el curso de Investigación.');
    expect(email.text).toContain('Cada cuenta lo puede usar una sola vez.');
    expect(email.text).toContain('deja de servir cuando se haya usado 50 veces');
    expect(email.text).toContain(
      'Ver el curso en https://app.ejemplo.mx/Studiare-ENARM/proximamente/investigacion',
    );
    // La dirección no está verificada y el nombre lo escribió quien llenó el formulario. No viaja al correo
    expect(email.text).not.toContain('Nombre ajeno');
    expect(email.text).toContain('Si no fuiste tú o quieres darte de baja');
    expect(email.text).not.toContain('por tu cuenta de Studiare');
    expect(email.html).toContain('max-width: 600px');
    expect(withoutUrls(email.text)).not.toContain(':');
    for (const bad of [
      { ...data, code: 'con espacios' },
      { ...data, code: undefined },
      { ...data, discountPct: 0 },
      { ...data, discountPct: '15' },
      { ...data, codeLimit: 0 },
      { ...data, title: '' },
    ]) {
      expect(() => renderEmail('waitlist_early_code', bad, ctx)).toThrow(/^Falta /);
    }
    // Sin la dirección del curso lleva al catálogo
    expect(renderEmail('waitlist_early_code', { ...data, slug: '../x' }, ctx).text).toContain(
      'Ver el curso en https://app.ejemplo.mx/Studiare-ENARM/cursos',
    );
  });

  it('el código del registro anticipado sin tope no menciona lugares ni veces', () => {
    const data = { ...samples.waitlist_early_code, codeLimit: null };
    const email = renderEmail('waitlist_early_code', data, ctx);
    expect(email.text).toContain('Este es tu código de descuento.');
    expect(email.text).toContain(
      'Cada cuenta lo puede usar una sola vez. Puedes compartirlo con tus amigos.',
    );
    expect(email.text).not.toMatch(/lugares|veces|null/);
    // Que falte el dato no es lo mismo que no tener tope
    expect(() =>
      renderEmail('waitlist_early_code', { ...data, codeLimit: undefined }, ctx),
    ).toThrow('Falta codeLimit');
  });

  it('el código sin tope de envíos pero con tope de usos dice cuántas veces sirve y no habla de lugares', () => {
    const data = { ...samples.waitlist_early_code, codeLimit: null, maxUses: 30 };
    const email = renderEmail('waitlist_early_code', data, ctx);
    expect(email.text).toContain('Este es tu código de descuento.');
    expect(email.text).toContain('deja de servir cuando se haya usado 30 veces');
    expect(email.text).not.toMatch(/lugares|null/);
    expect(() => renderEmail('waitlist_early_code', { ...data, maxUses: 0 }, ctx)).toThrow(
      'Falta maxUses',
    );
  });

  it('la solicitud al instructor dice qué parte falta y dónde cambiarla, sin nada de su ficha', () => {
    const bio = renderEmail('instructor_profile_request', { part: 'bio' }, ctx);
    expect(bio.subject).toBe('Te pedimos una semblanza nueva para tu perfil de Studiare');
    expect(bio.subject.length).toBeLessThan(60);
    expect(bio.text).toContain(
      'Abrir mi perfil en https://app.ejemplo.mx/Studiare-ENARM/instructor/perfil',
    );
    expect(bio.text).not.toContain('Luna');
    const photo = renderEmail('instructor_profile_request', { part: 'photo' }, ctx);
    expect(photo.text).toContain('te pide una foto nueva para tu perfil de instructor');
    expect(photo.text).not.toContain('semblanza');
    for (const bad of [{}, { part: 'birth_date' }, { part: null }]) {
      expect(() => renderEmail('instructor_profile_request', bad, ctx)).toThrow('Falta part');
    }
  });

  it('el aviso de un curso eliminado dice qué pasó, con la nota, y no promete nada a los alumnos', () => {
    const send = (data: Record<string, unknown>) =>
      renderEmail('course_deletion_notice', { title: 'Anatomía', note: null, ...data }, ctx);
    const removed = send({ outcome: 'removed', note: 'Se junta con Fisiología' });
    expect(removed.text).toContain('Un administrador eliminó tu curso Anatomía.');
    expect(removed.text).toContain('Se junta con Fisiología');
    expect(removed.text).toContain('lo conservan hasta que venza');
    expect(removed.text).toContain('/instructor');
    const rejected = send({ outcome: 'rejected' });
    expect(rejected.text).toContain('El curso sigue como estaba.');
    expect(rejected.text).not.toMatch(/Esto escribió|conservan|null/);
    for (const outcome of ['approved', 'removed', 'rejected', 'restored']) {
      expect(send({ outcome }).subject.length).toBeLessThan(60);
    }
    expect(() => send({ outcome: 'otro' })).toThrow('Falta outcome');
    expect(() => send({ outcome: 'approved', title: undefined })).toThrow('Falta title');
  });

  it('la ficha vencida dice que no se cobró nada y lleva a la tienda, sin referencia', () => {
    const email = renderEmail('course_payment_expired', samples.course_payment_expired, ctx);
    expect(email.subject).toBe('Tu ficha de OXXO en Studiare venció');
    expect(email.subject.length).toBeLessThan(60);
    expect(email.text).toContain(
      'La ficha de OXXO para pagar Mediastino ($120 MXN) venció el 13 de diciembre de 2026. No se cobró nada y tu acceso no se activó.',
    );
    expect(email.text).toContain(
      'Volver a la tienda en https://app.ejemplo.mx/Studiare-ENARM/tienda',
    );
    expect(email.text).not.toMatch(/referencia|CLABE/i);
    const base = samples.course_payment_expired;
    expect(renderEmail('course_payment_expired', { ...base, expiredAt: null }, ctx).text).toContain(
      'venció. No se cobró nada',
    );
    expect(() => renderEmail('course_payment_expired', { ...base, amountMxn: 0 }, ctx)).toThrow(
      'Falta amountMxn',
    );
  });

  it('la ficha vencida de SPEI habla de la transferencia y no de una ficha de OXXO', () => {
    const data = { ...samples.course_payment_expired, method: 'spei' };
    const email = renderEmail('course_payment_expired', data, ctx);
    expect(email.subject).toBe('Tu pago por SPEI en Studiare venció');
    expect(email.text).toContain(
      'El plazo para pagar Mediastino ($120 MXN) por transferencia SPEI venció el 13 de diciembre de 2026. No recibimos el pago y tu acceso no se activó.',
    );
    expect(email.text).toContain(
      'Volver a la tienda en https://app.ejemplo.mx/Studiare-ENARM/tienda',
    );
    expect(email.text).not.toMatch(/OXXO|referencia|CLABE/i);
    // Una compra del carrito trae checkoutId en lugar de orderId, y el correo no lo necesita
    const cart = { ...data, orderId: undefined, checkoutId: ORDER };
    expect(renderEmail('course_payment_expired', cart, ctx).subject).toBe(email.subject);
    // Sin forma de pago se toma por OXXO, como los correos que ya estaban en la cola. Otra forma no sale
    expect(renderEmail('course_payment_expired', { ...data, method: undefined }, ctx).subject).toBe(
      'Tu ficha de OXXO en Studiare venció',
    );
    expect(() => renderEmail('course_payment_expired', { ...data, method: 'card' }, ctx)).toThrow(
      'Falta method',
    );
  });

  it('la devolución aprobada dice por qué vía regresa el dinero y que el acceso sigue, sin montos', () => {
    const base = samples.course_refund_resolved;
    const email = renderEmail('course_refund_resolved', base, ctx);
    expect(email.subject).toBe('Aprobamos tu devolución en Studiare');
    expect(email.subject.length).toBeLessThan(60);
    expect(email.text).toContain('Hola, Dra. Luna.');
    expect(email.text).toContain('Aprobamos la devolución de Mediastino.');
    expect(email.text).toContain('El dinero regresa a la tarjeta con la que pagaste.');
    expect(email.text).toContain(
      'Tu acceso sigue activo mientras tanto y termina cuando la devolución quede hecha.',
    );
    expect(email.text).toContain(
      'Ver mis compras en https://app.ejemplo.mx/Studiare-ENARM/cuenta/compras',
    );
    const next: Record<string, string> = {
      original: 'El dinero regresa por el mismo medio con el que pagaste.',
      transfer: 'el dinero regresa por transferencia bancaria',
      mercadopago: 'la devolución la hace el equipo a mano',
    };
    for (const [route, phrase] of Object.entries(next)) {
      const text = renderEmail('course_refund_resolved', { ...base, route }, ctx).text;
      expect(text, route).toContain(phrase);
      expect(text, route).not.toContain('tarjeta');
    }
    // La nota del admin de una aprobación es interna. Aunque llegara en la cola, no se escribe
    const noted = renderEmail('course_refund_resolved', { ...base, note: 'Nota interna' }, ctx);
    expect(noted.text).not.toContain('Nota interna');
    for (const route of Object.keys({ card: 1, ...next })) {
      const text = renderEmail('course_refund_resolved', { ...base, route }, ctx).text;
      // Ni montos ni plazos prometidos
      expect(text, route).not.toMatch(/\$|MXN|\d+ días|hábiles/);
    }
    for (const bad of [
      { ...base, route: 'paypal' },
      { ...base, route: undefined },
      { ...base, decision: 'refunded' },
      { ...base, decision: undefined },
      { ...base, title: '' },
    ]) {
      expect(() => renderEmail('course_refund_resolved', bad, ctx)).toThrow(/^Falta /);
    }
  });

  it('la devolución rechazada lleva el motivo del equipo y dice que el acceso sigue', () => {
    const data = {
      title: 'Mediastino',
      decision: 'rejected',
      note: '  Ya viste la clase\ncompleta  ',
    };
    const email = renderEmail('course_refund_resolved', data, ctx);
    expect(email.subject).toBe('Revisamos tu solicitud de devolución en Studiare');
    expect(email.subject.length).toBeLessThan(60);
    expect(email.text).toContain(
      'Revisamos tu solicitud de devolución de Mediastino y no la pudimos aprobar.',
    );
    expect(email.text).toContain('El motivo es este. Ya viste la clase completa');
    expect(email.text).toContain('Tu acceso sigue activo como antes.');
    expect(email.text).toContain(
      'Ver mis compras en https://app.ejemplo.mx/Studiare-ENARM/cuenta/compras',
    );
    expect(email.text).not.toMatch(/\$|MXN|regresa/);
    // Sin motivo no inventa uno, y un rechazo no necesita la vía del dinero
    const bare = renderEmail('course_refund_resolved', { ...data, note: undefined }, ctx);
    expect(bare.text).not.toContain('El motivo es este');
    // El motivo lo escribe una persona. En el HTML va escapado
    const html = renderEmail('course_refund_resolved', { ...data, note: '<b>x</b>' }, ctx).html;
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('<b>x</b>');
  });

  it('la devolución hecha dice que el acceso terminó y por dónde regresa el dinero, sin plazos ni montos', () => {
    const base = samples.course_refund_done;
    const email = renderEmail('course_refund_done', base, ctx);
    expect(email.subject).toBe('Tu devolución en Studiare quedó hecha');
    expect(email.subject.length).toBeLessThan(60);
    expect(email.text).toContain(
      'Ya hicimos la devolución de Mediastino. Tu acceso a ese contenido terminó.',
    );
    expect(email.text).toContain(
      'El dinero regresa a la tarjeta con la que pagaste. Cuándo lo ves reflejado depende de tu banco.',
    );
    expect(email.text).toContain(
      'Ver mis compras en https://app.ejemplo.mx/Studiare-ENARM/cuenta/compras',
    );
    const done: Record<string, string> = {
      card: 'a la tarjeta con la que pagaste',
      original: 'por el mismo medio con el que pagaste',
      transfer: 'por transferencia bancaria, a la cuenta que nos diste',
      mercadopago: 'la hace el equipo a mano',
      credits: 'ya regresaron a tu saldo',
    };
    for (const [route, phrase] of Object.entries(done)) {
      const text = renderEmail('course_refund_done', { ...base, route }, ctx).text;
      expect(text, route).toContain(phrase);
      expect(text, route).not.toMatch(/\$|MXN|\d+ días|hábiles/);
    }
    for (const bad of [{ ...base, route: 'x' }, { title: 'Mediastino' }, { route: 'card' }]) {
      expect(() => renderEmail('course_refund_done', bad, ctx)).toThrow(/^Falta /);
    }
  });

  it('si la compra llevó dinero y créditos, los dos correos dicen que también regresan los créditos', () => {
    const cases = [
      ['course_refund_resolved', samples.course_refund_resolved, 'también regresan a tu saldo'],
      ['course_refund_done', samples.course_refund_done, 'ya regresaron a tu saldo'],
    ] as const;
    for (const [kind, sample, phrase] of cases) {
      const data = { ...sample, decision: 'approved', route: 'card' };
      const mixed = renderEmail(kind, { ...data, withCredits: true }, ctx).text;
      expect(mixed, kind).toContain('El dinero regresa a la tarjeta');
      expect(mixed, kind).toContain(phrase);
      expect(mixed, kind).not.toMatch(/\$|MXN|\d+ días|hábiles/);
      expect(renderEmail(kind, data, ctx).text, kind).not.toContain('créditos');
    }
  });

  it('el acceso dado a mano dice qué se abrió y hasta cuándo, con el botón a Mis cursos', () => {
    const base = samples.course_access_granted;
    const email = renderEmail('course_access_granted', base, ctx);
    expect(email.subject).toBe('Ya tienes un acceso nuevo en Studiare');
    expect(email.text).toContain('Hola, Dra. Luna.');
    expect(email.text).toContain('El equipo de Studiare te dio acceso a Anatomía.');
    expect(email.text).toContain('Tu acceso dura hasta el 29 de junio de 2027.');
    expect(email.text).toContain(
      'Ir a Mis cursos en https://app.ejemplo.mx/Studiare-ENARM/mis-cursos',
    );
    expect(email.text).not.toMatch(/\$|MXN/);
    const all = renderEmail('course_access_granted', { ...base, scope: 'all_courses' }, ctx);
    expect(all.subject).toBe('Ya tienes acceso a todos los cursos de Studiare');
    expect(all.text).toContain('te dio acceso a todos los cursos.');
    // Las herramientas y todos los cursos no necesitan título
    const tools = renderEmail(
      'course_access_granted',
      { scope: 'tools', accessEnd: base.accessEnd },
      ctx,
    );
    expect(tools.subject).toBe('Ya tienes acceso a las herramientas de estudio de Studiare');
    expect(tools.text).toContain('Entra a Studiare para usarlas.');
    for (const bad of [
      { ...base, scope: 'ai' },
      { ...base, scope: undefined },
      { ...base, title: undefined },
      { ...base, accessEnd: null },
    ]) {
      expect(() => renderEmail('course_access_granted', bad, ctx)).toThrow(/^Falta /);
    }
  });

  it('el aviso de apertura lleva a la ficha del curso y trae el código, sin saludar por nombre', () => {
    const data = samples.waitlist_course_open;
    const email = renderEmail('waitlist_course_open', data, { ...ctx, alias: 'Nombre ajeno' });
    expect(email.subject).toBe('Ya abrió Investigación, con tu código de descuento');
    expect(email.subject.length).toBeLessThan(60);
    expect(email.text).toMatch(/^Hola\.\n/);
    expect(email.text).not.toContain('Nombre ajeno');
    expect(email.text).toContain('El curso de Investigación de Studiare ya abrió.');
    expect(email.text).toContain('\n\nCODIGO-DE-PRUEBA\n\n');
    expect(email.text).toContain('Te da 15 % de descuento en el curso de Investigación.');
    expect(email.text).toContain(
      'Ver el curso en https://app.ejemplo.mx/Studiare-ENARM/cursos/investigacion-clinica',
    );
    expect(email.text).toContain('Si no fuiste tú o ya no quieres recibir avisos');
    expect(email.text).not.toContain('por tu cuenta de Studiare');
    expect(email.text).not.toMatch(/\$|MXN/);
    for (const bad of [
      { ...data, slug: '../admin?x=1' },
      { ...data, slug: undefined },
      { ...data, code: 'con espacios' },
      { ...data, discountPct: 0 },
      { ...data, discountPct: undefined },
      { ...data, title: '' },
    ]) {
      expect(() => renderEmail('waitlist_course_open', bad, ctx)).toThrow(/^Falta /);
    }
  });

  it('el aviso de apertura sin código no menciona descuento', () => {
    const data = { title: 'Investigación', slug: 'investigacion' };
    const email = renderEmail('waitlist_course_open', data, ctx);
    expect(email.subject).toBe('Ya abrió el curso de Investigación en Studiare');
    expect(email.text).not.toMatch(/código|descuento|cupón|%/);
    expect(email.text).toContain(
      'Ver el curso en https://app.ejemplo.mx/Studiare-ENARM/cursos/investigacion',
    );
    expect(email.text).toContain('Registrarte no te obliga a comprar nada.');
  });

  it('el aviso de vencimiento dice qué vence y qué día, y lleva a la ficha del curso', () => {
    const email = renderEmail('course_access_expiring', samples.course_access_expiring, ctx);
    expect(email.subject).toBe('Tu acceso a Anatomía vence el 10 de febrero de 2027');
    expect(email.text).toContain('Hola, Dra. Luna.');
    expect(email.text).toContain(
      'Tu acceso a Anatomía vence el 10 de febrero de 2027. Después de ese día ya no podrás abrir sus clases ni sus materiales.',
    );
    expect(email.text).toContain(
      'Ver el curso en https://app.ejemplo.mx/Studiare-ENARM/cursos/anatomia',
    );
    expect(email.text).toContain('Si no quieres recibir estos avisos, escríbenos y los apagamos.');
    // Ni precios ni promesas, y sin el signo de dos puntos fuera de los enlaces
    expect(email.text).not.toMatch(/\$|MXN|descuento|gratis/i);
    expect(withoutUrls(`${email.subject} ${email.text}`)).not.toContain(':');
  });

  it('el aviso de varios accesos los nombra, dice cuántos más hay y lleva a Mis cursos', () => {
    const base = samples.course_access_expiring;
    const email = renderEmail(
      'course_access_expiring',
      { ...base, titles: ['Mediastino', 'Unidad 2. Tórax'], count: 4, slug: null, stage: 7 },
      ctx,
    );
    expect(email.subject).toBe('4 de tus accesos en Studiare vencen el 10 de febrero de 2027');
    expect(email.text).toContain(
      'El 10 de febrero de 2027 vencen 4 de tus accesos (Mediastino, Unidad 2. Tórax y 2 más).',
    );
    expect(email.text).toContain(
      'Ir a Mis cursos en https://app.ejemplo.mx/Studiare-ENARM/mis-cursos',
    );
    expect(email.text).not.toContain('/cursos/');
    // Una ficha con otra forma nunca llega al enlace
    expect(
      renderEmail('course_access_expiring', { ...base, slug: '../admin?x=1' }, ctx).text,
    ).toContain('/mis-cursos');
  });

  it('el aviso de vencimiento exige títulos, un conteo que cuadre y la fecha', () => {
    const base = samples.course_access_expiring;
    for (const titles of [undefined, [], ['a', 'b', 'c', 'd', 'e', 'f'], [''], [7], 'Anatomía']) {
      expect(() => renderEmail('course_access_expiring', { ...base, titles }, ctx)).toThrow(
        'Falta titles',
      );
    }
    expect(() =>
      renderEmail('course_access_expiring', { ...base, titles: ['a', 'b'], count: 1 }, ctx),
    ).toThrow('Falta count');
    expect(() => renderEmail('course_access_expiring', { ...base, count: 1.5 }, ctx)).toThrow(
      'Falta count',
    );
    expect(() => renderEmail('course_access_expiring', { ...base, accessEnd: null }, ctx)).toThrow(
      'Falta accessEnd',
    );
    // Un título con marcas no se cuela como HTML
    const html = renderEmail(
      'course_access_expiring',
      { ...base, titles: ['<b>Anatomía</b>'] },
      ctx,
    ).html;
    expect(html).not.toContain('<b>Anatomía</b>');
    expect(html).toContain('&lt;b&gt;Anatomía&lt;/b&gt;');
  });

  it('la ficha pendiente usa el enlace alojado por Stripe si la cola lo trae y solo si es https', () => {
    const base = samples.course_payment_pending;
    const hosted = 'https://example.com/ficha-de-ejemplo';
    expect(
      renderEmail('course_payment_pending', { ...base, voucherUrl: hosted }, ctx).text,
    ).toContain(`Ver cómo pagar en ${hosted}`);
    for (const voucherUrl of [
      'http://example.com/ficha',
      'javascript:alert(1)',
      'no es un enlace',
    ]) {
      expect(renderEmail('course_payment_pending', { ...base, voucherUrl }, ctx).text).toContain(
        '/compra/resultado?orden=',
      );
    }
  });

  it('el HTML de pregrado es de tablas, con vista previa, modo oscuro, 600 px y sin recursos remotos', () => {
    for (const kind of [
      'course_purchase',
      'course_payment_pending',
      'course_payment_expired',
      'course_access_expiring',
      'course_refund_resolved',
      'course_refund_done',
      'course_access_granted',
      'waitlist_course_open',
      'migration_welcome',
      'instructor_profile_request',
      'course_deletion_notice',
    ] as const) {
      const email = renderEmail(kind, samples[kind], ctxOf(kind));
      expect(email.html, kind).toContain('role="presentation"');
      expect(email.html, kind).toContain('max-width: 600px');
      expect(email.html, kind).toContain('prefers-color-scheme: dark');
      expect(email.html, kind).toMatch(/display: none[^>]*>[^<]+<\/div>/);
      expect(email.html, kind).not.toMatch(/<script|<img|<link|@import|url\(|gradient/i);
    }
  });

  it('el color de la marca del correo es el de la marca de la app', () => {
    expect(EMAIL_BRAND.color).toBe(BRAND.themeColor);
    expect(EMAIL_BRAND.name).toBe(BRAND.name);
  });
});
