// Textos de los botones de Apple Pay y Google Pay en la compra de cursos (bandera courseWallets). Fuera de t para que
// no entren al JavaScript inicial, igual que wallet.ts. Solo los importa CourseWalletPay, que carga con lazy.
//
// Español de México con trato de tú, sin signos de exclamación y sin dos puntos en la prosa

export const courseWalletTexts = {
  title: 'Paga con un toque',
  intro: 'Con Apple Pay o Google Pay, sin escribir tu tarjeta. Tu acceso se activa al instante.',
  consent: 'Al usar tu billetera aceptas el cobro del total de arriba y la',
  refundLink: 'política de devoluciones',
  preparing: 'Preparando Apple Pay y Google Pay…',
  noWallet: 'Este aparato no tiene Apple Pay ni Google Pay. Usa la otra forma de pago de abajo.',
  unavailable:
    'Apple Pay y Google Pay no están disponibles en este momento. Usa la otra forma de pago de abajo.',
  confirming: 'Estamos confirmando tu pago…',
  errors: {
    declined:
      'Tu banco o tu billetera rechazó el pago y no se cobró nada. Prueba con otra tarjeta o usa la otra forma de pago de abajo.',
    failed:
      'No pudimos completar el pago. Revisa Mis compras en unos minutos antes de volver a intentarlo, para no pagar dos veces.',
    unknown:
      'No pudimos confirmar el pago. Revisa Mis compras en unos minutos antes de volver a intentarlo, para no pagar dos veces.',
  },
} as const;
