// Qué pasa con un tipo de correo mientras está en pausa. Sale de leer dónde se encola cada uno en las migraciones.
// La pausa se revisa en dos lugares (email_delivery_on, 20261029000001_email_reminders.sql). Quien encola puede
// revisarla y entonces el correo ni se guarda, y quien reparte (claim_email_batch) nunca toma un tipo en pausa, así que
// lo que ya estaba en la cola espera. Un tipo que no está aquí no dice nada, porque no se pudo determinar.
// Los de 20270122000004_student_emails.sql revisan solo si el envío entero está apagado (email_delivery_state), no la
// pausa de su tipo, así que en pausa esperan.
// emailPauseEffect.test.ts busca esas revisiones en las migraciones y avisa si esta tabla deja de coincidir
export type PauseEffect =
  /** Quien lo encola revisa la pausa. Lo que tocaba en ese tiempo no se guarda ni se manda después */
  | 'lost'
  /** Se encola sin revisar la pausa. Espera en la cola y sale al reanudar */
  | 'waits'
  /** Espera en la cola, y al reanudar se descarta el que ya caducó (claim_email_batch o send-emails, stale) */
  | 'waitsFresh'
  /** Lo encola una tarea diaria que revisa la pausa. Al reanudar lo vuelve a intentar con quien siga en su plazo */
  | 'retries';

export const PAUSE_EFFECTS: Readonly<Record<string, PauseEffect>> = {
  // access_grant_purchase_email y los correos del carrito (20261222000001, 20270102000002)
  course_purchase: 'lost',
  course_payment_pending: 'lost',
  // enqueue_review_reminders (20261029000001)
  daily_review_reminder: 'lost',
  // La petición de semblanza o foto al instructor (20270110000003)
  instructor_profile_request: 'lost',
  // Lo que se decidió sobre eliminar un curso (20270208000001). El instructor lo ve de todos modos en su panel
  course_deletion_notice: 'lost',
  // enqueue_course_expiry_reminders_at corre cada día y la clave del correo lleva el día de fin y la etapa (20270121000008)
  course_access_expiring: 'retries',
  // request_invoice (20261022000003) y el alta de la lista de espera (20270114000001) encolan sin revisar
  invoice_requested: 'waits',
  // Cada alerta nueva encola el suyo, uno por tipo y hora (20270203000002)
  security_alert: 'waits',
  waitlist_early_code: 'waits',
  // Devoluciones, acceso dado a mano y aviso de apertura (20270122000004). Se encolan aunque su tipo esté en pausa
  course_refund_resolved: 'waits',
  course_refund_done: 'waits',
  course_access_granted: 'waits',
  waitlist_course_open: 'waits',
  // La ficha vencida también espera, y send-emails descarta la que venció hace más de 7 días (sendEmails.ts)
  course_payment_expired: 'waitsFresh',
  // Los de la edición del ENARM. Se encolan sin revisar, y los dos primeros caducan
  trial_ending: 'waitsFresh',
  pass_expiring: 'waitsFresh',
  content_report: 'waits',
  distractor_flags: 'waits',
};

/**
 * Los tipos que no pasan por la cola, así que pausarlos no hace nada y no se ofrecen. migration_welcome lo manda el
 * script de la migración de alumnos (20261222000001_course_emails.sql)
 */
export const NOT_QUEUED_KINDS: ReadonlySet<string> = new Set(['migration_welcome']);
