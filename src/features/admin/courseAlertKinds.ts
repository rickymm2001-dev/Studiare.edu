// Los tipos de aviso que escribe el servidor en admin_alerts (raise_admin_alert y los avisos de suscripción).
// Si el servidor agrega uno, se agrega aquí y en text.alerts.kinds. Una prueba falla si uno no tiene texto
export const KNOWN_ALERT_KINDS = [
  'device_switching',
  'device_releases',
  'device_cap_reached',
  'device_session_churn',
  'commission_skipped',
  'commission_failed',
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

/** Los avisos que se atienden en la pestaña Devoluciones */
export const REFUND_ALERT_KINDS: readonly string[] = [
  'course_refund_requested',
  'course_refund_failed',
  'course_dispute_opened',
  'course_dispute_partial_lost',
];
