// Textos del carril Acceso. Registro, entrada, contraseña, dispositivos (bloques A). Registrado en es-MX.ts bajo
// t.lanes.access, para que los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts.
// Español de México con trato de tú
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
    resend: 'Mandar otro código',
    resent: 'Te mandamos otro código. Puede tardar un minuto.',
    format: 'El código tiene de 6 a 10 números.',
    errors: {
      invalid:
        'Ese código no sirve. Revisa que sea el último que te llegó, porque cada uno vence en poco tiempo.',
      rate_limited: 'Pediste muchos códigos seguidos. Espera unos minutos.',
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
      'Solo tu correo y una contraseña. Verificamos tu correo una vez y después entras sin códigos.',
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
      `${email} ya está registrado, así que no mandamos ningún código. Entra con tu contraseña o, si no la recuerdas, crea una nueva.`,
    existsSignIn: 'Ya tengo cuenta',
    existsForgot: 'Olvidé mi contraseña',
    existsOther: 'Usar otro correo',
    done: 'Listo, tu correo quedó verificado. Te llevamos a terminar tu registro.',
    errors: {
      rate_limited: 'Hay demasiados intentos. Espera unos minutos y vuelve a intentar.',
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
    description: 'Con tu correo y tu contraseña. Tu sesión se queda guardada en este equipo.',
    submit: 'Entrar',
    submitting: 'Entrando',
    forgot: 'Olvidé mi contraseña',
    create: 'Crear una cuenta',
    errors: {
      invalid_credentials: 'El correo o la contraseña no coinciden.',
      email_not_confirmed:
        'Todavía no verificas tu correo. Crea tu cuenta de nuevo para recibir otro código.',
      rate_limited: 'Hay demasiados intentos. Espera unos minutos y vuelve a intentar.',
      failed: 'No pudimos entrar. Revisa tu conexión e intenta de nuevo.',
      no_cloud: 'La nube no está conectada en esta versión.',
    },
  },
  newDevice: {
    title: 'Es un equipo nuevo',
    body: (email: string) =>
      `Por seguridad confirmamos tu correo la primera vez que entras desde un equipo nuevo. Te mandamos un código a ${email}.`,
    sending: 'Mandando el código',
    sendFailed: 'No pudimos mandar el código. Intenta de nuevo en un momento.',
    full: {
      title: 'Ya tienes dos equipos registrados',
      body: 'Una cuenta puede usarse en dos equipos como máximo. Entra desde uno de los dos que ya tienes y da de baja el que no uses en Configuración, Dispositivos. Si ya no tienes acceso a ninguno, escríbenos y liberamos tu cuenta.',
      back: 'Volver a entrar',
    },
  },
  forgot: {
    title: 'Recupera tu contraseña',
    description: 'Te mandamos un código a tu correo para que elijas una contraseña nueva.',
    sendSubmit: 'Mandar código',
    sending: 'Mandando el código',
    sent: (email: string) =>
      `Si ${email} tiene una cuenta, te mandamos un código. Escríbelo abajo y elige tu contraseña nueva.`,
    newPassword: 'Contraseña nueva',
    submit: 'Guardar contraseña nueva',
    saving: 'Guardando',
    done: 'Tu contraseña cambió. Ya puedes seguir.',
    errors: {
      rate_limited: 'Pediste muchos códigos seguidos. Espera unos minutos.',
      weak_password: 'La contraseña es muy fácil de adivinar. Prueba con otra.',
      same_password: 'Elige una contraseña distinta de la anterior.',
      needs_recent_login: 'Vuelve a pedir el código para cambiar la contraseña.',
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
      failed: 'No pudimos cambiar la contraseña. Intenta de nuevo.',
    },
  },
  devices: {
    title: 'Dispositivos',
    description: 'Tu cuenta puede estar en dos equipos como máximo, y solo uno abierto a la vez.',
    signedOut: 'Entra a tu cuenta para ver tus dispositivos.',
    loading: 'Cargando tus dispositivos',
    loadFailed: 'No pudimos leer tus dispositivos. Intenta de nuevo.',
    empty: 'Todavía no hay dispositivos registrados.',
    count: (used: number, max: number) => `${used} de ${max} dispositivos`,
    current: 'Este equipo',
    added: (date: string) => `Registrado el ${date}`,
    lastSeen: (date: string) => `Última vez ${date}`,
    unknownLabel: 'Navegador',
    release: 'Dar de baja',
    releaseConfirm: (label: string) =>
      `¿Dar de baja ${label}? Para volver a usarlo tendrás que confirmar tu correo con un código.`,
    releaseYes: 'Sí, dar de baja',
    releaseNo: 'Cancelar',
    releasing: 'Dando de baja',
    released: 'Listo, ese dispositivo ya no está registrado.',
    releaseFailed: 'No pudimos darlo de baja. Intenta de nuevo.',
    currentHint: 'Para salir de este equipo cierra tu sesión.',
    changePassword: 'Cambiar contraseña',
  },
  notice: {
    verifyTitle: 'Es un equipo nuevo',
    verifyBody:
      'Para usar tu cuenta aquí, entra con tu contraseña y confirma el código que te mandamos al correo.',
    fullTitle: 'Tu cuenta ya tiene dos equipos',
    fullBody:
      'Entra desde uno de los dos que ya usas y da de baja el que no uses en Configuración, Dispositivos.',
    action: 'Entrar',
    dismiss: 'Entendido',
  },
  settings: {
    title: 'Acceso',
    description: 'Tu contraseña y los equipos donde usas tu cuenta.',
    changePassword: 'Cambiar contraseña',
    devices: 'Dispositivos',
  },
} as const;
