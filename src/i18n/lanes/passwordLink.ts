// Textos del botón que manda otra vez el correo para crear o cambiar la contraseña, en la ficha de una persona en
// Personas. Viven aparte de people.ts y de openingTools.ts para no chocar con las otras pantallas del panel. Español de
// México con trato de tú, sin signos de exclamación y sin dos puntos en la prosa
export const passwordLinkText = {
  /** La cuenta todavía no tiene contraseña, o no se sabe porque el servidor no lo dijo */
  create: 'Reenviar enlace para crear contraseña',
  // El nombre que oye el lector de pantalla empieza con lo que se ve en el botón
  createFor: (who: string) => `Reenviar enlace para crear contraseña a ${who}`,
  /** La cuenta ya tiene contraseña y la quiere cambiar porque la olvidó */
  reset: 'Mandar enlace para cambiar contraseña',
  resetFor: (who: string) => `Mandar enlace para cambiar contraseña a ${who}`,
  hint: 'Le llega el mismo correo que al elegir Olvidé mi contraseña en la entrada, con un enlace y un código.',
  confirmTitle: (email: string) => `¿Mandar el enlace a ${email}?`,
  confirmBody:
    'Le llega un correo de Studiare con un enlace y un código para elegir su contraseña. Es el mismo que recibe quien elige Olvidé mi contraseña en la entrada. Si el enlace vence, puede pedir otro desde ahí.',
  confirm: 'Sí, mandar el enlace',
  sending: 'Mandando el enlace',
  sent: (email: string) =>
    `Listo. Se mandó el enlace a ${email}. Si no lo ve en unos minutos, pídele que revise el correo no deseado.`,
  wait: (seconds: number) =>
    seconds === 1
      ? 'Podrás mandarlo otra vez en 1 segundo.'
      : `Podrás mandarlo otra vez en ${String(seconds)} segundos.`,
  noEmail: 'Esta cuenta no tiene correo, así que no se le puede mandar el enlace.',
  errors: {
    rate_limited:
      'Se mandaron demasiados correos seguidos. Espera unos minutos y vuelve a intentar.',
    failed: 'No se pudo mandar el correo. Vuelve a intentar en un momento.',
    no_cloud:
      'Sin conexión con el servidor no se puede mandar el correo. Revisa tu conexión y vuelve a intentar.',
  },
} as const;
