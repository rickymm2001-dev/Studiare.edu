// Textos del carril Migración. Alumnos, compras y correos (bloques M). Registrado en es-MX.ts bajo
// t.lanes.migration, para que los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts.
// Español de México con trato de tú
export const migrationLaneText = {
  paths: {
    // La página pública del correo de migración. Cuelga de la bienvenida y está en PUBLIC_LANE_PATHS (screens.ts)
    createPassword: '/bienvenida/crear-contrasena',
  },
  createPassword: {
    title: 'Crea tu contraseña',
    // El salto de línea parte la explicación en dos renglones, como en la lámina
    description:
      'Tu cuenta ya está en la nueva Studiare, con tus cursos y tu acceso.\nElige una contraseña y entra.',
    forEmail: (email: string) => `Para ${email}`,
    password: 'Contraseña nueva',
    confirm: 'Repetir contraseña',
    submit: 'Guardar y entrar',
    saving: 'Guardando',
    errors: {
      mismatch: 'Las contraseñas no coinciden.',
      rate_limited: 'Hay demasiados intentos. Espera unos minutos y vuelve a intentar.',
      weak_password: 'La contraseña es muy fácil de adivinar. Prueba con otra.',
      same_password: 'Elige una contraseña distinta de la anterior.',
      needs_recent_login: 'Pide otro enlace para crear tu contraseña.',
      needs_mfa:
        'Tu cuenta usa verificación en dos pasos. Escríbenos a soporte para restablecer tu contraseña.',
      failed: 'No pudimos guardar la contraseña. Revisa tu conexión e intenta de nuevo.',
      no_cloud: 'No pudimos conectarnos. Intenta más tarde.',
    },
  },
  // Sin enlace en la dirección, por ejemplo al recargar la página. El del correo puede seguir sirviendo
  noLink: {
    title: 'Crea tu contraseña',
    description:
      'Vuelve a abrir el enlace de tu correo, o escribe aquí el correo con el que entrabas a studiare.mx y te mandamos un código.',
  },
  expired: {
    title: 'Pide un enlace nuevo',
    description:
      'Este enlace ya venció o ya se usó. Escribe tu correo y te mandamos un código para crear tu contraseña.',
    email: 'Correo',
    emailInvalid: 'Escribe un correo válido.',
    submit: 'Mandar código',
    sending: 'Mandando el código',
    // Responde igual exista o no la cuenta, para no revelar quién la tiene
    sent: (email: string) =>
      `Si ${email} tiene una cuenta, te mandamos un código. Escríbelo abajo y elige tu contraseña. Si no llega, revisa el correo no deseado o prueba con el correo que usabas en studiare.mx.`,
    errors: {
      rate_limited: 'No pudimos enviar otro código por ahora. Espera un rato e inténtalo de nuevo.',
      failed: 'No pudimos mandar el código. Intenta de nuevo en un momento.',
    },
  },
} as const;
