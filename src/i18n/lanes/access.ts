// Textos del carril Acceso. Registro, entrada, contraseña, dispositivos (bloques A). Registrado en es-MX.ts bajo
// t.lanes.access, para que los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts.
// Español de México con trato de tú
/** El tope de correos por hora. No es culpa de quien lo pide, y se arregla esperando un buen rato */
const emailLimit =
  'Se mandaron muchos correos de Studiare en poco tiempo y todavía no podemos enviarte otro. Espera un rato, puede ser hasta una hora, y vuelve a intentar. Si ya te llegó un código, escríbelo: sirve el más reciente.';

export const accessLaneText = {
  paths: {
    signUp: '/acceso/registro',
    signIn: '/acceso/entrar',
    forgot: '/acceso/recuperar',
    changePassword: '/acceso/cambiar-contrasena',
    devices: '/acceso/dispositivos',
  },
  password: {
    label: 'Contraseña',
    confirmLabel: 'Repite la contraseña',
    hint: (min: number) => `De ${min} caracteres o más, con letras y números.`,
    show: 'Mostrar contraseña',
    hide: 'Ocultar contraseña',
    problems: {
      short: (min: number) => `Escribe al menos ${min} caracteres.`,
      long: 'Esa contraseña es demasiado larga. Usa menos de 72 caracteres.',
      weak: 'Combina letras y números.',
      same_as_email: 'No uses tu correo como contraseña.',
    },
    mismatch: 'Las contraseñas no coinciden.',
    required: 'Escribe tu contraseña.',
  },
  email: {
    label: 'Correo',
    invalid: 'Escribe un correo válido.',
  },
  code: {
    label: 'Código del correo',
    hint: 'Son de 6 a 10 números. Puedes pegarlos con espacios.',
    submit: 'Confirmar código',
    verifying: 'Confirmando',
    resend: 'Enviar otro código',
    resent: 'Te mandamos otro código. Puede tardar un minuto. Usa solo el más reciente.',
    format: 'El código tiene de 6 a 10 números.',
    errors: {
      invalid:
        'Ese código ya no sirve. Pudo vencer, o ya se usó, por ejemplo si abriste el enlace del mismo correo. Toca Enviar otro código y escribe solo el más reciente.',
      rate_limited: emailLimit,
      failed: 'No pudimos confirmar el código. Revisa tu conexión e intenta de nuevo.',
    },
  },
  /** El panel de marca junto a crear cuenta y entrar (rediseño de marca). Solo dice lo que ya existe */
  frame: {
    signUp: {
      title: 'Tu cuenta es gratis. Pagas solo lo que eliges.',
      points: [
        'Compra una clase suelta, un bloque o la materia completa',
        'Pago único con tarjeta, OXXO o SPEI',
        'Tu acceso se activa solo y dura 12 meses',
      ],
    },
    signIn: {
      title: 'Qué bueno verte de nuevo. Tus clases y tu repaso del día te esperan.',
      points: [
        'Tus clases, cuestionarios y apuntes en un solo lugar',
        'Repasos cortos para que no se te olvide',
        'En tu teléfono y en tu computadora',
      ],
    },
    pointsLabel: 'Lo que tienes con Studiare',
    backHome: 'Volver a la portada',
  },
  signUp: {
    title: 'Crea tu cuenta',
    description:
      'Con tu correo y una contraseña. Verificamos tu correo una vez y después entras sin códigos.',
    adultAccept: (age: number) => `Confirmo que tengo ${age} años o más.`,
    adultError: (age: number) => `Para crear una cuenta necesitas tener ${age} años o más.`,
    // Aviso neutro. La aceptación del aviso de privacidad se registra después, en Completa tu registro
    legalLead: 'Consulta los',
    legalTerms: 'Términos y condiciones',
    legalAnd: 'y el',
    legalPrivacy: 'Aviso de privacidad',
    legalNewTab: 'se abre en otra pestaña',
    submit: 'Crear cuenta',
    submitting: 'Creando tu cuenta',
    haveAccount: 'Ya tengo cuenta',
    codeTitle: 'Revisa tu correo',
    codeBody: (email: string) =>
      `Te mandamos un código a ${email}. Escríbelo aquí para verificar tu correo.`,
    existsTitle: 'Este correo ya tiene una cuenta',
    existsBody: (email: string) =>
      `${email} ya está registrado, así que no mandamos ningún código. Entra con tu contraseña. Si no la recuerdas, o si creaste tu cuenta con Google, toca Olvidé mi contraseña y elige una nueva.`,
    existsSignIn: 'Ya tengo cuenta',
    existsForgot: 'Olvidé mi contraseña',
    existsOther: 'Usar otro correo',
    done: 'Listo, tu correo quedó verificado. Te llevamos a terminar tu registro.',
    errors: {
      rate_limited: 'Hay demasiados intentos. Espera unos minutos y vuelve a intentar.',
      email_rate_limited: emailLimit,
      invitation_required:
        'Por ahora el registro es solo con invitación. Escribe el correo con el que te invitaron.',
      weak_password: 'La contraseña es muy fácil de adivinar. Prueba con otra.',
      already_registered: 'Este correo ya tiene una cuenta.',
      failed: 'No pudimos crear la cuenta. Revisa tu conexión e intenta de nuevo.',
      no_cloud: 'La nube no está conectada en esta versión.',
    },
  },
  signIn: {
    title: 'Entra a tu cuenta',
    description:
      'Tu sesión se queda guardada en este equipo. Tu cuenta solo puede estar abierta en un equipo a la vez, así que si entras aquí se cierra la sesión del otro.',
    submit: 'Entrar',
    submitting: 'Entrando',
    forgot: 'Olvidé mi contraseña',
    create: 'Crear una cuenta',
    verifyTitle: 'Verifica tu correo',
    verifyBody: (email: string) =>
      `Tu cuenta con ${email} existe, pero falta verificar el correo. Te mandamos un código. Escríbelo aquí y entras.`,
    verifyFailed: 'No pudimos mandar el código. Intenta de nuevo en un momento.',
    verifyBack: 'Volver a entrar',
    errors: {
      invalid_credentials:
        'Ese correo y esa contraseña no coinciden. Revisa que estén bien escritos. Si no recuerdas tu contraseña, o si creaste tu cuenta con Google, toca Olvidé mi contraseña. Si todavía no tienes cuenta, crea una.',
      email_not_confirmed:
        'Todavía no verificas tu correo, y por eso no pudimos abrir tu cuenta. Te mandamos un código para que lo verifiques.',
      rate_limited: 'Hay demasiados intentos. Espera unos minutos y vuelve a intentar.',
      failed: 'No pudimos entrar. Revisa tu conexión e intenta de nuevo.',
      no_cloud: 'La nube no está conectada en esta versión.',
    },
  },
  /** Entrar o crear cuenta con Google o con Apple, debajo del formulario, solo con su bandera prendida */
  providers: {
    or: 'o',
    // Supabase une las identidades que comparten un correo verificado, así que es la misma cuenta
    sameAccount: 'Si ya tienes cuenta, elige el mismo correo y entras a esa misma cuenta.',
    appleShareEmail: 'Con Apple, elige Compartir mi correo.',
    failed: {
      google: 'No pudimos abrir Google. Intenta de nuevo o usa tu correo.',
      apple: 'No pudimos abrir Apple. Intenta de nuevo o usa tu correo.',
    },
  },
  newDevice: {
    title: 'Es un equipo nuevo',
    body: (email: string) =>
      `Por seguridad confirmamos tu correo la primera vez que entras desde un equipo nuevo. Te mandamos un código a ${email}. Al entrar aquí, se cierra la sesión que tengas abierta en tu otro equipo.`,
    sending: 'Mandando el código',
    sendFailed: 'No pudimos mandar el código. Intenta de nuevo en un momento.',
    sendLimited: emailLimit,
  },
  forgot: {
    title: 'Recupera tu contraseña',
    description: 'Te mandamos un código a tu correo para que elijas una contraseña nueva.',
    sendSubmit: 'Mandar código',
    sending: 'Mandando el código',
    sent: (email: string) =>
      `Si ${email} tiene una cuenta, te mandamos un código. Escríbelo abajo y elige tu contraseña nueva.`,
    newPassword: 'Contraseña nueva',
    checking: 'Comprobando tu enlace',
    cancel: 'Cancelar',
    // Llegó por el enlace del correo. El código de ese mismo correo ya no sirve, y no hace falta
    fromLink:
      'Abriste el enlace de tu correo. Elige tu contraseña nueva y listo, no necesitas el código.',
    linkExpired:
      'Ese enlace ya no sirve. Venció o ya se usó. Escribe tu correo y te mandamos uno nuevo.',
    submit: 'Guardar contraseña nueva',
    saving: 'Guardando',
    done: 'Tu contraseña cambió. Ya puedes seguir.',
    errors: {
      rate_limited: emailLimit,
      weak_password: 'La contraseña es muy fácil de adivinar. Prueba con otra.',
      same_password: 'Elige una contraseña distinta de la anterior.',
      needs_recent_login: 'Vuelve a pedir el código para cambiar la contraseña.',
      needs_mfa:
        'Tu cuenta usa verificación en dos pasos. Escríbenos a soporte para restablecer tu contraseña.',
      failed: 'No pudimos guardar la contraseña. Intenta de nuevo.',
    },
    back: 'Volver a entrar',
  },
  changePassword: {
    title: 'Cambiar contraseña',
    description: 'Escribe la actual y la nueva. Tu sesión sigue abierta en este equipo.',
    current: 'Contraseña actual',
    next: 'Contraseña nueva',
    submit: 'Cambiar contraseña',
    saving: 'Guardando',
    done: 'Listo, tu contraseña cambió.',
    signedOut: 'Entra a tu cuenta para cambiar la contraseña.',
    errors: {
      wrong_current: 'La contraseña actual no coincide.',
      rate_limited: 'Hay demasiados intentos. Espera unos minutos.',
      weak_password: 'La contraseña es muy fácil de adivinar. Prueba con otra.',
      same_password: 'Elige una contraseña distinta de la actual.',
      needs_recent_login: 'Vuelve a entrar para cambiar la contraseña.',
      needs_mfa:
        'Tu cuenta usa verificación en dos pasos. Entra con tu código y cambia la contraseña desde Configuración.',
      failed: 'No pudimos cambiar la contraseña. Intenta de nuevo.',
    },
  },
  devices: {
    title: 'Dónde se ha abierto tu cuenta',
    description:
      'Tu cuenta solo puede estar abierta en un dispositivo a la vez. Si la abres en otro, se cierra en el anterior. Esta lista es solo un historial para que reconozcas tus equipos.',
    signedOut: 'Entra a tu cuenta para ver dónde la has abierto.',
    loading: 'Cargando el historial',
    loadFailed: 'No pudimos leer el historial. Intenta de nuevo.',
    empty: 'Todavía no hay equipos en el historial.',
    count: (used: number) => (used === 1 ? '1 equipo' : `${used} equipos`),
    current: 'Este equipo',
    added: (date: string) => `Primera vez el ${date}`,
    lastSeen: (date: string) => `Última vez ${date}`,
    unknownLabel: 'Navegador',
    currentHint: 'Es el que estás usando ahora.',
    remove: 'Quitar de la lista',
    removing: 'Quitando',
    removeConfirm: '¿Quitar este equipo de la lista?',
    removeYes: 'Sí, quitarlo',
    removeNo: 'No, dejarlo',
    removeHint: 'Si ese equipo vuelve a entrar, le pediremos un código que llega a tu correo.',
    removed: 'Listo, ese equipo ya no está en la lista.',
    removeFailed: 'No pudimos quitarlo. Intenta de nuevo.',
    notYours: 'Si no reconoces alguno, cambia tu contraseña.',
    changePassword: 'Cambiar contraseña',
  },
  notice: {
    verifyTitle: 'Confirma tu correo para abrir tu cuenta aquí',
    verifyBody:
      'Es un equipo nuevo y, para proteger tu cuenta, confirmamos que eres tú. Vuelve a entrar. Con tu contraseña te pedimos un código que llega a tu correo.',
    action: 'Volver a entrar',
    dismiss: 'Entendido',
  },
  settings: {
    title: 'Acceso',
    description: 'Tu contraseña y el historial de dónde se ha abierto tu cuenta.',
    changePassword: 'Cambiar contraseña',
    devices: 'Dispositivos',
  },
} as const;
