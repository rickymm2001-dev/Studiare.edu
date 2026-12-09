// Textos del carril Dinero. Compra, devoluciones y planes (bloques B). F0 lo deja vacío y registrado en es-MX.ts bajo t.lanes.commerce, para que
// los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú
export const commerceLaneText = {
  paths: {
    // Adonde Stripe devuelve al alumno. Debe ser igual a COURSE_RESULT_PATH de las funciones
    purchaseResult: '/compra/resultado',
    // Solo en desarrollo y pruebas. Muestra la compra con datos de demostración
    purchaseDemo: '/compra-demostracion',
  },
  // B1. La compra de un curso con un solo pago
  purchase: {
    regionLabel: 'Comprar este curso',
    title: 'Compra con un solo pago',
    intro: 'Pagas una vez y tu acceso se activa solo, sin renovación automática.',
    methodsLabel: 'Cómo quieres pagar',
    methods: {
      card: {
        label: 'Tarjeta',
        hint: 'Tu acceso se activa al instante.',
      },
      oxxo: {
        label: 'OXXO',
        hint: 'Te damos una ficha para pagar en tienda. Tu acceso se activa cuando llega el pago.',
      },
      spei: {
        label: 'Transferencia SPEI',
        hint: 'Te damos los datos para transferir. Tu acceso se activa cuando llega el pago.',
      },
    },
    priceLabel: 'Precio',
    priceMissing: 'Este curso todavía no tiene precio.',
    submit: 'Ir a pagar',
    submitting: 'Preparando tu pago',
    failures: {
      invalid: 'No pudimos leer tu compra. Vuelve a intentarlo.',
      unauthorized: 'Inicia sesión para comprar.',
      unavailable: 'Este curso no está disponible por ahora.',
      no_price: 'Este curso todavía no tiene precio.',
      already_owned: 'Ya tienes acceso a este curso.',
      pending_overlap:
        'Tienes un pago en espera de otra compra que incluye este curso o que está incluido en él. Termina ese pago o espera a que venza. Si era una transferencia SPEI, vuelve a esa compra y elige otra forma de pago para cancelarla.',
      not_configured: 'El pago todavía no está disponible. Intenta más tarde.',
      unsafe_url: 'No pudimos abrir la página de pago. Intenta de nuevo.',
      failed: 'No pudimos preparar tu pago. Intenta de nuevo en un momento.',
    },
    demoLabel: 'Demostración. Aquí no se cobra nada.',
  },
  // B1. La pantalla a la que regresa el alumno después de pagar
  result: {
    regionLabel: 'Resultado de tu compra',
    loading: 'Revisando tu pago',
    canceledTitle: 'Cancelaste el pago',
    canceledBody: 'No se hizo ningún cobro. Puedes volver a intentarlo cuando quieras.',
    notFoundTitle: 'No encontramos esa compra',
    notFoundBody: 'Revisa que hayas abierto el enlace completo.',
    deviceTitle: 'Revisa tu pago desde tu dispositivo activo',
    deviceBody:
      'Tu cuenta está activa en otro dispositivo, por eso aquí no podemos mostrarte el estado. Tu pago se registra igual y tu acceso aparece cuando entres desde tu dispositivo activo.',
    errorTitle: 'No pudimos revisar tu compra',
    errorBody: 'Tu pago no se pierde. Vuelve a intentarlo en un momento.',
    retry: 'Volver a revisar',
    paidTitle: 'Listo, tu pago llegó',
    paidBody: 'Tu acceso ya está activo.',
    paidWaitingAccess: 'Estamos activando tu acceso. Esto tarda unos segundos.',
    pendingTitle: 'Estamos esperando tu pago',
    pendingCard: 'Estamos confirmando tu pago con el banco. Esto tarda unos segundos.',
    pendingOxxo:
      'Paga la ficha en cualquier OXXO. Cuando llegue el pago, tu acceso se activa solo y esta pantalla se actualiza.',
    pendingSpei:
      'Haz la transferencia con los datos que te dimos. Cuando llegue el pago, tu acceso se activa solo y esta pantalla se actualiza.',
    pendingKeep:
      'Puedes cerrar esta pantalla. Te avisamos con tu acceso activo cuando el pago llegue.',
    expiresAt: (date: string) => `La ficha vale hasta ${date}.`,
    expiredTitle: 'Tu pago venció',
    expiredBody: 'No se hizo ningún cobro. Puedes comprar de nuevo cuando quieras.',
    failedTitle: 'No se pudo completar tu pago',
    failedBody: 'No se hizo ningún cobro. Puedes intentarlo con otro método.',
    refundedTitle: 'Este pago fue devuelto',
    refundedBody: 'Tu acceso a este curso ya no está activo.',
    disputedTitle: 'Este pago está en revisión con tu banco',
    disputedBody: 'Tu acceso a este curso no está activo mientras se resuelve.',
    goToCourses: 'Ir a mis cursos',
    tryAgain: 'Volver a comprar',
    demoLabel: 'Demostración. Los estados son de ejemplo.',
  },
  demo: {
    title: 'Compra con un solo pago, demostración',
    courseTitle: 'Curso de demostración',
  },
} as const;
