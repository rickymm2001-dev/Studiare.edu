// Vistas previas de los correos de Studiare (docs/correo-vistas). Cada correo se rellena con datos de ejemplo
// claramente falsos y se guarda como un .html que se abre con doble clic. Nada se manda a nadie.
//
// Los correos de la compra salen de renderEmail (supabase/functions/_shared/email.ts), el mismo código que usa
// la función send-emails. Los tres de la cuenta salen de supabase/templates, con las variables de Supabase
// cambiadas por datos de ejemplo. Una prueba (scripts/email-previews.test.ts) falla si una vista quedó vieja.
//
// Uso. Regenerar con node scripts/email-previews.ts. Solo comprobar con node scripts/email-previews.ts --check
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  renderEmail,
  type EmailContext,
  type EmailKind,
} from '../supabase/functions/_shared/email.ts';

const ROOT = join(import.meta.dirname, '..');
export const PREVIEW_DIR = join(ROOT, 'docs', 'correo-vistas');
const TEMPLATES_DIR = join(ROOT, 'supabase', 'templates');

export interface Preview {
  /** Nombre del archivo, sin la carpeta */
  file: string;
  title: string;
  subject: string;
  when: string;
  source: string;
  html: string;
}

const EXAMPLE_ORDER = '00000000-0000-4000-8000-000000000000';

const ctx: EmailContext = {
  appUrl: 'https://example.com',
  supportEmail: 'ayuda@example.com',
  alias: 'Alumna de ejemplo',
};

const BANNER = [
  '<div style="margin: 0; padding: 10px 16px; background-color: #fef3c7; color: #78350f; border-bottom: 2px solid #b45309; font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 20px; text-align: center;">',
  'Vista previa con datos de ejemplo. No es un correo real y no se mandó a nadie.',
  '</div>',
].join('');

/** Pone la franja de vista previa justo después de abrir el body */
function withBanner(html: string): string {
  return html.replace(/<body[^>]*>/, (open) => `${open}\n${BANNER}`);
}

function fromApp(
  file: string,
  title: string,
  when: string,
  kind: EmailKind,
  data: Record<string, unknown>,
  extra: Partial<EmailContext> = {},
): Preview {
  const email = renderEmail(kind, data, { ...ctx, ...extra });
  return {
    file,
    title,
    subject: email.subject,
    when,
    source: `renderEmail('${kind}') en supabase/functions/_shared/email.ts`,
    html: withBanner(email.html),
  };
}

/** Cambia las variables de Supabase Auth por datos de ejemplo */
function fillAuth(html: string): string {
  return html
    .replaceAll('{{ .Token }}', '000000')
    .replaceAll('{{ .ConfirmationURL }}', 'https://example.com/enlace-de-ejemplo')
    .replaceAll('{{ .SiteURL }}', 'https://example.com')
    .replaceAll('{{ .Email }}', 'alumna@example.com');
}

function fromTemplate(name: string, title: string, subject: string, when: string): Preview {
  const html = readFileSync(join(TEMPLATES_DIR, `${name}.html`), 'utf8').replace(/\r\n/g, '\n');
  return {
    file: `${name}.html`,
    title,
    subject,
    when,
    source: `supabase/templates/${name}.html, se pega en el panel de Supabase`,
    html: withBanner(fillAuth(html)),
  };
}

export function buildPreviews(): Preview[] {
  return [
    fromTemplate(
      'confirmation',
      'Verificar el correo al crear la cuenta',
      'Verifica tu correo en Studiare',
      'Al crear una cuenta nueva',
    ),
    fromTemplate(
      'magic_link',
      'Código de equipo nuevo',
      'Tu código para entrar a Studiare',
      'Al entrar desde un equipo que no es de los dos registrados',
    ),
    fromTemplate(
      'recovery',
      'Recuperar contraseña',
      'Tu código para cambiar tu contraseña de Studiare',
      'Cuando el alumno pide recuperar su contraseña',
    ),
    fromApp(
      'course_purchase.html',
      'Pago recibido y acceso activado',
      'Al nacer el acceso de una compra, con tarjeta, OXXO o SPEI',
      'course_purchase',
      { title: 'Curso de ejemplo', amountMxn: 100, accessEnd: '2027-07-31T18:00:00+00:00' },
    ),
    fromApp(
      'course_payment_pending_oxxo.html',
      'Ficha de OXXO pendiente de pago',
      'Cuando Stripe avisa que la ficha ya salió',
      'course_payment_pending',
      {
        orderId: EXAMPLE_ORDER,
        title: 'Curso de ejemplo',
        amountMxn: 100,
        method: 'oxxo',
        expiresAt: '2027-01-20T05:59:59+00:00',
        voucherUrl: 'https://example.com/ficha-de-ejemplo',
      },
    ),
    fromApp(
      'course_payment_pending_spei.html',
      'Datos de SPEI pendientes de pago',
      'Cuando Stripe avisa que los datos de la transferencia ya salieron',
      'course_payment_pending',
      {
        orderId: EXAMPLE_ORDER,
        title: 'Curso de ejemplo',
        amountMxn: 100,
        method: 'spei',
        expiresAt: null,
      },
    ),
    fromApp(
      'course_payment_expired.html',
      'Ficha de OXXO vencida',
      'Cuando una ficha de OXXO que ya había salido vence sin pago',
      'course_payment_expired',
      {
        orderId: EXAMPLE_ORDER,
        title: 'Curso de ejemplo',
        amountMxn: 100,
        method: 'oxxo',
        expiredAt: '2027-01-20T05:59:59+00:00',
      },
    ),
    fromApp(
      'course_payment_expired_spei.html',
      'Pago por SPEI vencido',
      'Cuando los datos de una transferencia SPEI vencen sin pago',
      'course_payment_expired',
      {
        orderId: EXAMPLE_ORDER,
        title: 'Curso de ejemplo',
        amountMxn: 100,
        method: 'spei',
        expiredAt: '2027-01-20T05:59:59+00:00',
      },
    ),
    fromApp(
      'course_refund_resolved_approved.html',
      'Solicitud de devolución aprobada',
      'Cuando el equipo aprueba una solicitud de devolución',
      'course_refund_resolved',
      { title: 'Curso de ejemplo', decision: 'approved', route: 'card' },
    ),
    fromApp(
      'course_refund_resolved_rejected.html',
      'Solicitud de devolución rechazada',
      'Cuando el equipo rechaza una solicitud de devolución, con el motivo que escribió',
      'course_refund_resolved',
      {
        title: 'Curso de ejemplo',
        decision: 'rejected',
        note: 'Motivo de ejemplo escrito por el equipo.',
      },
    ),
    fromApp(
      'course_refund_done.html',
      'Devolución hecha y acceso terminado',
      'Cuando la devolución ya se hizo y el acceso de esa compra terminó',
      'course_refund_done',
      { title: 'Curso de ejemplo', route: 'card' },
    ),
    fromApp(
      'course_access_granted.html',
      'Acceso dado a mano por el equipo',
      'Cuando un administrador da un acceso a mano y marca Avisarle por correo',
      'course_access_granted',
      { scope: 'subject', title: 'Curso de ejemplo', accessEnd: '2027-07-31T18:00:00+00:00' },
    ),
    fromApp(
      'course_access_expiring.html',
      'Aviso de acceso por vencer',
      'Apagado. A los 30 y a los 7 días de vencer un acceso comprado, cuando Ricardo prenda el aviso',
      'course_access_expiring',
      {
        titles: ['Curso de ejemplo'],
        count: 1,
        accessEnd: '2027-07-31T18:00:00+00:00',
        stage: 30,
        slug: 'curso-de-ejemplo',
      },
    ),
    fromApp(
      'migration_welcome.html',
      'Cuenta migrada, crear contraseña',
      'Una sola vez por alumno migrado, con el sí de Ricardo',
      'migration_welcome',
      {},
      { actionUrl: 'https://example.com/enlace-de-ejemplo' },
    ),
    fromApp(
      'waitlist_early_code.html',
      'Registro anticipado, código de descuento',
      'Al registrarse a un curso próximo, mientras queden lugares con código',
      'waitlist_early_code',
      {
        title: 'Curso de ejemplo',
        slug: 'curso-de-ejemplo',
        code: 'CODIGO-DE-EJEMPLO',
        discountPct: 10,
        codeLimit: 20,
      },
    ),
    fromApp(
      'waitlist_course_open.html',
      'Registro anticipado, el curso ya abrió',
      'Cuando un administrador avisa desde Encuestas que el curso ya abrió',
      'waitlist_course_open',
      {
        title: 'Curso de ejemplo',
        slug: 'curso-de-ejemplo',
        code: 'CODIGO-DE-EJEMPLO',
        discountPct: 10,
      },
    ),
    fromApp(
      'instructor_profile_request.html',
      'Semblanza o foto nueva para el perfil del instructor',
      'Cuando un administrador se la pide desde su ficha',
      'instructor_profile_request',
      { part: 'bio' },
    ),
    fromApp(
      'course_deletion_notice.html',
      'Qué pasó con un curso que se eliminó',
      'Cuando un administrador decide sobre eliminar un curso. Nace en pausa',
      'course_deletion_notice',
      { outcome: 'approved', title: 'Curso de ejemplo', note: null },
    ),
  ];
}

const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildIndex(previews: Preview[]): string {
  const rows = previews
    .map(
      (item) =>
        `<tr><td><a href="${item.file}">${escape(item.title)}</a></td><td>${escape(item.subject)}</td><td>${escape(item.when)}</td></tr>`,
    )
    .join('\n');
  return [
    '<!doctype html>',
    '<html lang="es-MX">',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Vistas previas de los correos de Studiare</title></head>',
    '<body style="font-family: Arial, Helvetica, sans-serif; margin: 0; color: #1f2937;">',
    BANNER,
    '<main style="max-width: 900px; margin: 24px auto; padding: 0 16px;">',
    '<h1>Vistas previas de los correos de Studiare</h1>',
    '<p>Cada archivo es un correo con datos de ejemplo. Se abren con doble clic y no mandan nada. Este índice y las vistas se regeneran con node scripts/email-previews.ts.</p>',
    '<table style="border-collapse: collapse; width: 100%;" border="1" cellpadding="8">',
    '<tr><th align="left">Correo</th><th align="left">Asunto</th><th align="left">Cuándo sale</th></tr>',
    rows,
    '</table>',
    '</main>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** Todos los archivos que debe tener la carpeta, por nombre */
export function buildFiles(): Map<string, string> {
  const previews = buildPreviews();
  const files = new Map<string, string>();
  for (const item of previews) files.set(item.file, `${item.html}\n`);
  files.set('index.html', buildIndex(previews));
  return files;
}

/** Los archivos de la carpeta que no coinciden con lo que se generaría. Vacío si todo está al día */
export function staleFiles(): string[] {
  const expected = buildFiles();
  const stale: string[] = [];
  let present: string[];
  try {
    present = readdirSync(PREVIEW_DIR);
  } catch {
    present = [];
  }
  for (const [name, content] of expected) {
    let current: string;
    try {
      current = readFileSync(join(PREVIEW_DIR, name), 'utf8');
    } catch {
      current = '';
    }
    if (current.replace(/\r\n/g, '\n') !== content) stale.push(name);
  }
  for (const name of present) if (!expected.has(name)) stale.push(name);
  return stale;
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  if (process.argv.includes('--check')) {
    const stale = staleFiles();
    if (stale.length > 0) {
      console.error(
        `Vistas desactualizadas: ${stale.join(', ')}. Corre node scripts/email-previews.ts`,
      );
      process.exitCode = 1;
    } else {
      console.log('Las vistas de correo están al día.');
    }
  } else {
    mkdirSync(PREVIEW_DIR, { recursive: true });
    for (const [name, content] of buildFiles()) writeFileSync(join(PREVIEW_DIR, name), content);
    console.log(`Vistas escritas en ${PREVIEW_DIR}`);
  }
}
