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
  noWallet:
    'Este navegador no tiene Apple Pay ni Google Pay listos. Elige Mercado Pago para pagar con tarjeta, OXXO o transferencia SPEI.',
  unavailable:
    'Apple Pay y Google Pay no cargaron aquí. Recarga la página o elige Mercado Pago para pagar.',
  // Con la bandera courseStripeHosted el botón Ir a pagar lleva a la página de Stripe
  hosted: {
    noWallet:
      'Este navegador no muestra Apple Pay ni Google Pay aquí. Pulsa Ir a pagar para pagar en la página de Stripe.',
    unavailable:
      'Apple Pay y Google Pay no cargaron aquí. Pulsa Ir a pagar para pagar en la página de Stripe.',
  },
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
