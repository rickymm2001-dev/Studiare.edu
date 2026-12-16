// Los tipos de aviso que escribe el servidor en admin_alerts (raise_admin_alert y los avisos de suscripción).
// Si el servidor agrega uno, se agrega aquí y en text.alerts.kinds. Una prueba falla si uno no tiene texto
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
  'checkout_failed',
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
] as const;

/** Los avisos que se arreglan repitiendo la comisión de su compra */
export const RETRY_KINDS: ReadonlySet<string> = new Set([
  'commission_failed',
  'commission_cut_blocked',
]);

/** En qué panel se arregla cada aviso. Lo de dispositivos en la cuenta de la persona y lo demás de dinero en Ventas */
export type AlertPlace = 'sales' | 'person' | 'commissions';

export function alertPlace(kind: string): AlertPlace | null {
  if (kind.startsWith('device_')) return 'person';
  if (kind.startsWith('commission_') || kind.startsWith('credit_')) return 'commissions';
  if (
    kind.startsWith('course_') ||
    kind.startsWith('subscription_') ||
    kind === 'checkout_failed'
  ) {
    return 'sales';
  }
  return null;
}
