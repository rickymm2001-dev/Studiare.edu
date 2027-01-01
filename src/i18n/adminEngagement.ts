// Textos de la sección Correos y alertas de Plataforma (pantalla 25, B15). Suelto, como los otros textos que
// cada pantalla diferida importa, para no sumar al JavaScript inicial. Trato de tú y sin dos puntos en la prosa.
import { isPregradoBuild } from '@/config/audience';
import { plural } from './features';

const pregrado = isPregradoBuild();

export const adminEngagementText = {
  title: pregrado ? 'Correos automáticos' : 'Correos y alertas',
  description: pregrado
    ? 'Los que la página manda sola, como la compra confirmada, la ficha de OXXO y el recordatorio de repaso.'
    : 'Prende o pausa el envío de correos, mira cuántos salieron en los últimos 7 días y manda un error de prueba para comprobar que las alertas te llegan. Todo está apagado de fábrica y se prende cuando pones las llaves de Resend, PostHog y Sentry.',
  needsCloud:
    'Los interruptores viven en el servidor. Conecta la cuenta de la nube de un admin para verlos y cambiarlos.',
  loading: 'Cargando los correos…',
  saved: 'Listo. El cambio ya vale para todos.',
  saveFailed:
    'No se pudo guardar. Revisa tu conexión y que tu cuenta sea admin con su segundo factor, y vuelve a intentar.',
  delivery: {
    title: 'Envío de correos',
    switchLabel: pregrado ? 'Mandarlos' : 'Mandar los correos de la cola',
    switchHint: pregrado
      ? 'Apagado, no sale ninguno. Los de compras y recordatorios de ese tiempo tampoco se mandan después.'
      : 'Apagado, no sale ningún correo (recordatorios, fin de la prueba, pase por vencer, facturas ni reportes) y los recordatorios ni se encolan. Al prenderlo no se manda lo viejo, un recordatorio de más de 6 horas o una prueba que ya terminó se descarta.',
    on: 'Prendido',
    off: 'Apagado',
    paused: 'En pausa',
    // En el ENARM cada tipo trae un botón de pausa. Aquí, un interruptor prendido, y Pausar arriba se leía al revés
    byKind: pregrado ? 'Qué correos se mandan' : 'Pausar un tipo de correo',
    byKindHint: 'Apaga el que no quieras mandar.',
    byKindOff: 'Ninguno sale mientras los correos estén apagados.',
    byKindSummary: (sent: number, failed: number, days: number) =>
      `${plural(sent, 'mandado', 'mandados')} y ${plural(failed, 'fallido', 'fallidos')} en ${plural(days, 'día', 'días')}`,
  },
  /** Uno que el servidor mande y esta versión todavía no conozca */
  otherKind: 'Otro correo automático',
  kinds: {
    trial_ending: 'Fin de la prueba gratis',
    pass_expiring: 'Pase por vencer',
    invoice_requested: 'Solicitud de factura, al equipo',
    security_alert: 'Alerta de seguridad o de dinero, a la cuenta elegida',
    content_report: 'Reporte de una pregunta, al médico',
    distractor_flags: 'Opciones por revisar, al médico',
    daily_review_reminder: 'Recordatorio diario de repaso',
    course_purchase: 'Compra confirmada y acceso activado',
    course_payment_pending: 'Ficha de OXXO o SPEI pendiente',
    course_payment_expired: 'Ficha de OXXO o SPEI vencida',
    course_access_expiring: 'Aviso de acceso por vencer',
    course_access_granted: 'Acceso dado a mano por el equipo',
    course_refund_resolved: 'Solicitud de devolución aprobada o rechazada',
    course_refund_done: 'Devolución hecha y acceso terminado',
    migration_welcome: 'Migración, crear contraseña',
    waitlist_early_code: 'Registro anticipado, código de descuento',
    waitlist_course_open: 'Registro anticipado, el curso ya abrió',
    instructor_profile_request: 'Semblanza o foto nueva, al instructor',
    course_deletion_notice: 'Curso eliminado o restaurado, al instructor',
  } as Record<string, string>,
  counts: {
    caption: (days: number) =>
      `Correos de los últimos ${plural(days, 'día', 'días')}, sin destinatarios`,
    queued: 'En cola',
    sent: 'Mandados',
    skipped: 'Saltados',
    failed: 'Fallidos',
    /** Lo de un tipo, sin los ceros. Vacío si no tuvo ninguno */
    line: (row: { queued: number; sent: number; skipped: number; failed: number }) =>
      [
        row.sent > 0 ? plural(row.sent, 'mandado', 'mandados') : '',
        row.queued > 0 ? `${String(row.queued)} en cola` : '',
        row.skipped > 0 ? plural(row.skipped, 'saltado', 'saltados') : '',
        row.failed > 0 ? plural(row.failed, 'fallido', 'fallidos') : '',
      ]
        .filter((part) => part !== '')
        .join(', '),
  },
  /** Qué pasa con un tipo mientras está en pausa, junto a su nombre (emailPauseEffect.ts) */
  pauseEffect: {
    lost: 'En pausa se pierde. Lo que tocaba mandar en ese tiempo no sale al reanudar.',
    waits: 'En pausa espera en la cola y sale al reanudar.',
    waitsFresh: 'En pausa espera en la cola. Al reanudar sale solo el que siga vigente.',
    retries:
      'En pausa no se manda. Al reanudar le llega a quien todavía esté dentro de su plazo de aviso.',
  },
  /** La lista de correos fallidos, con su reintento (FailedEmails.tsx) */
  failedList: {
    title: 'Correos fallidos',
    summary: (total: number) =>
      // Las cifras de al lado son de los últimos días y esta lista los trae todos, así que lo dice
      total === 0
        ? 'Ninguno'
        : `${plural(total, 'correo sin salir', 'correos sin salir')}, de cualquier fecha`,
    caption:
      'Los que la cola dio por fallidos, del más nuevo al más viejo. No se muestra la dirección de nadie.',
    empty: 'No hay correos fallidos.',
    exhausted: 'Agotó sus intentos',
    meta: (date: string, attempts: number, recipient: string) =>
      `${date}. ${plural(attempts, 'intento', 'intentos')}. ${recipient}.`,
    recipient: {
      user: 'Para una cuenta',
      userNamed: (alias: string) => `Para ${alias}`,
      team: 'Para el equipo',
      waitlist: 'Para alguien de un registro anticipado',
    },
    lastError: (error: string) => `Último error. ${error}`,
    noError: 'No se guardó el motivo del error.',
    retry: 'Volver a intentar',
    retryLabel: (kind: string, date: string) => `Volver a intentar ${kind}, del ${date}`,
    confirmTitle: '¿Volver a intentar este correo?',
    confirmBody: (kind: string, recipient: string) =>
      `${kind}. ${recipient}. Regresa a la cola con sus intentos en cero y sale de verdad en el siguiente envío, si el envío de correos está prendido y este tipo no está en pausa. Queda en la bitácora.`,
    confirm: 'Sí, volver a intentar',
    requeued: 'Listo. El correo regresó a la cola.',
    gone: 'Ese correo ya no estaba fallido. La lista se actualizó.',
    more: (shown: number, total: number) =>
      `Se muestran los ${String(shown)} más recientes de ${String(total)}.`,
    showAll: (n: number) => `Ver los ${String(n)}`,
    showLess: 'Ver menos',
    loadFailedSummary: 'No se pudo leer',
    loadFailed: 'No se pudo leer la lista de correos fallidos.',
    retryLoad: 'Reintentar',
    errors: {
      unavailable:
        'El servidor todavía no tiene esta función. Llega con la siguiente actualización.',
      forbidden: 'Hace falta tu cuenta de admin con su segundo factor.',
      failed: 'No se pudo. Revisa tu conexión y vuelve a intentar.',
    },
  },
  pause: 'Pausar',
  resume: 'Reanudar',
  pauseLabel: (kind: string) => `Pausar ${kind}`,
  resumeLabel: (kind: string) => `Reanudar ${kind}`,
  technical: { title: 'Pruebas técnicas', summary: 'PostHog y Sentry' },
  analytics: {
    title: 'Eventos de dinero a PostHog',
    switchLabel: 'Encolar y mandar los eventos de cobros y suscripciones',
    switchHint:
      'Apagado, la base no encola ningún evento. Prendido, solo salen los de alumnos que dieron el permiso Medición de uso, con su ID seudónimo y sin correos ni nombres.',
  },
  alerts: {
    title: 'Alertas de errores',
    hint: 'Manda un error de prueba con un mensaje fijo y sin datos de nadie, uno desde el navegador y otro desde las funciones. Si Sentry está bien configurado, te llegan dos correos en unos minutos.',
    button: 'Mandar error de prueba',
    sending: 'Mandando…',
    browser: {
      sent: 'Salió el error de prueba del navegador.',
      blocked:
        'El navegador no pudo mandar su error de prueba. Falta la dirección de Sentry de la app o el destino todavía no está prendido.',
      unavailable:
        'El aviso del navegador llega con el destino de errores a Sentry y todavía no está conectado.',
    },
    server: {
      sent: 'Salió el error de prueba de las funciones.',
      missing_dsn: 'A las funciones les falta SENTRY_DSN, así que no salió nada de su lado.',
      forbidden: 'Las funciones no reconocieron tu sesión como admin con segundo factor.',
      // Mientras monitoring-test no esté publicada la prueba del navegador sigue sirviendo. Solo se dice qué lado no salió
      not_deployed:
        'La prueba de las funciones todavía no está publicada en el servidor, así que de ese lado no salió nada. La del navegador no depende de ella.',
      // Sin respuesta no se sabe si falta publicarla (el navegador no deja ver su 404) o si se cayó la red
      unreachable:
        'No se pudo llegar a la función monitoring-test. Si todavía no está publicada en el servidor es lo esperado, y de ese lado no salió nada. Si ya lo está, revisa tu conexión e inténtalo de nuevo. La prueba del navegador no depende de ella.',
      failed: 'No se pudo llamar a la función monitoring-test. Puede faltar publicarla.',
    },
  },
} as const;
