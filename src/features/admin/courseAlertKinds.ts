// Los tipos de aviso que escribe el servidor en admin_alerts (raise_admin_alert y los avisos de suscripción).
// Si el servidor agrega uno, se agrega aquí y en text.alerts.kinds. Una prueba falla si uno no tiene texto.
// checkout_failed salió de la lista porque nada en el servidor lo levanta. Si un día llega uno, sale como los demás
// tipos que la app no conoce, con su nombre técnico, y no se pierde
export const KNOWN_ALERT_KINDS = [
  'device_switching',
  'device_releases',
  'device_cap_reached',
  'device_many_devices',
  'device_session_churn',
  'commission_skipped',
  'commission_failed',
  'commission_cut_blocked',
  'credit_skipped',
  // Un pago que dejó al alumno pagado y sin acceso (order_incident_alert, 20270122000002_admin_money_attention.sql)
  'course_payment_mismatch',
  'course_payment_conflict',
  // Un pago de una compra ya cerrada y un segundo pago de la misma compra (20270201000001_replace_pending_checkout.sql)
  'course_payment_late',
  'course_payment_duplicate',
  'course_refund_requested',
  'course_refund_failed',
  'course_dispute_opened',
  'course_dispute_partial_lost',
  'subscription_paid_after_end',
  'subscription_bad_price',
  'subscription_second_subscription',
  'subscription_refund',
  'subscription_chargeback',
  'subscription_dispute_opened',
  'playback_binge',
  // La cuenta nueva de un correo sancionado (sanctioned_signup_check, 20270121000001_account_sanctions.sql)
  'sanctioned_signup',
  // Los cambios delicados (20270203000002_security_alerts.sql)
  'role_changed',
  'account_email_changed',
  'price_changed',
  'access_batch_given',
  'feature_flags_changed',
  'alert_recipient_changed',
] as const;

/** Los avisos que no se arreglan en un panel. Cuentan algo que cambió en Configuración */
export const PLACELESS_KINDS: ReadonlySet<string> = new Set([
  'feature_flags_changed',
  'alert_recipient_changed',
]);

const PERSON_KINDS: ReadonlySet<string> = new Set([
  'sanctioned_signup',
  'role_changed',
  'account_email_changed',
  'access_batch_given',
]);

/** Consumo raro. Una cuenta pidió el video de muchas clases de un mismo curso de corrido (detect_playback_binges) */
export const PLAYBACK_BINGE_KIND = 'playback_binge';

/** Lo que trae el detalle de un aviso de consumo raro. Solo ids y números, nunca correo ni nombre */
export interface PlaybackBinge {
  subjectId: string | null;
  lessonsSeen: number;
  lessonsTotal: number;
  windowHours: number;
}

function wholeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/** Los números de un aviso de consumo raro, o null si el detalle no los trae completos */
export function playbackBingeOf(
  kind: string,
  detail: Record<string, unknown>,
): PlaybackBinge | null {
  if (kind !== PLAYBACK_BINGE_KIND) return null;
  const lessonsSeen = wholeNumber(detail.lessons_seen);
  const lessonsTotal = wholeNumber(detail.lessons_total);
  const windowHours = wholeNumber(detail.window_hours);
  if (lessonsSeen === null || lessonsTotal === null || windowHours === null || windowHours === 0) {
    return null;
  }
  const subjectId = detail.subject_id;
  return {
    subjectId: typeof subjectId === 'string' && subjectId !== '' ? subjectId : null,
    lessonsSeen,
    lessonsTotal,
    windowHours,
  };
}

/** Los avisos que se arreglan repitiendo la comisión de su compra */
export const RETRY_KINDS: ReadonlySet<string> = new Set([
  'commission_failed',
  'commission_cut_blocked',
]);

/** En qué panel se arregla cada aviso. Lo de dispositivos y el consumo raro en la cuenta de la persona y lo demás de dinero en Ventas */
export type AlertPlace = 'sales' | 'person' | 'commissions';

export function alertPlace(kind: string): AlertPlace | null {
  if (kind.startsWith('device_') || kind.startsWith('playback_') || PERSON_KINDS.has(kind)) {
    return 'person';
  }
  if (kind.startsWith('commission_') || kind.startsWith('credit_')) return 'commissions';
  if (kind.startsWith('course_') || kind.startsWith('subscription_') || kind === 'price_changed') {
    return 'sales';
  }
  return null;
}
