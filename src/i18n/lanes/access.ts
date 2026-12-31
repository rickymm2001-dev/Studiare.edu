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
    changeEmail: '/acceso/cambiar-correo',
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
    label: 'Código',
    hint: 'Son de 6 a 10 números. Puedes pegarlos con espacios.',
    submit: 'Enviar',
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
  /** El marco de las pantallas de entrada (rediseño de Ricardo del 14 de diciembre de 2026) */
  frame: {
    /** Las dos pestañas que cambian entre crear cuenta y entrar */
    tabsLabel: 'Crear cuenta o entrar',
    signUpTab: 'Regístrate',
    signInTab: 'Inicia sesión',
    backHome: 'Volver a la portada',
    help: '¿Necesitas ayuda?',
    darkOn: 'Activar modo oscuro',
    darkOff: 'Activar modo claro',
  },
  signUp: {
    /** El título de la pestaña del navegador */
    documentTitle: 'Crea tu cuenta',
    title: 'Empezar a estudiar',
    description:
      'Regístrate para estudiar tus materias, a tu ritmo, en un espacio diseñado para ti,\ny para que lo que estudias hoy se quede contigo.',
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
    /** Quien llegó con el enlace de un compañero y todavía lo tiene guardado en este navegador. Sin nombre */
    invited: 'Te invitó un compañero.',
    /**
     * El registro cerrado, dicho a quien llegó con el enlace de un compañero, para que no suene a que su invitación
     * no sirvió. El enlace sí queda guardado en este navegador esos días (pendingInvite.ts)
     */
    invitedClosed: (days: number) =>
      `El registro todavía no está abierto para todos y abre pronto. La invitación de tu compañero queda guardada en este navegador por ${days} días, para cuando crees tu cuenta. Si recibiste una invitación por correo, usa ese mismo correo.`,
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
    /** El título de la pestaña del navegador */
    documentTitle: 'Entra a tu cuenta',
    title: '¡Qué bueno verte de nuevo!',
    description:
      'Tu sesión se queda guardada en este equipo.\nTu cuenta solo puede estar abierta en un equipo a la vez.',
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
      `Por seguridad confirmamos tu correo la primera vez que entras desde un equipo nuevo. Te mandamos un código a ${email}.`,
    /** Va aparte, resaltado, porque es lo que sorprende a quien tiene la cuenta abierta en otro lado */
    closesOther: 'Al entrar aquí, se cierra la sesión que tengas abierta en tu otro equipo.',
    sending: 'Mandando el código',
    sendFailed: 'No pudimos mandar el código. Intenta de nuevo en un momento.',
    sendLimited: emailLimit,
  },
  forgot: {
    title: 'Recupera tu contraseña',
    description: 'Te enviaremos un código a tu correo para que elijas una contraseña nueva.',
    sendSubmit: 'Enviar código',
    sending: 'Mandando el código',
    codeTitle: 'Ingresa tu código de recuperación',
    codeBody: 'Revisa tu bandeja de entrada e ingresa el código que te enviamos.',
    newTitle: 'Elige tu contraseña nueva',
    newPassword: 'Contraseña nueva',
    repeatPassword: 'Repetir contraseña nueva',
    checking: 'Comprobando tu enlace',
    cancel: 'Cancelar',
    // Llegó por el enlace del correo. El código de ese mismo correo ya no sirve, y no hace falta
    fromLink:
      'Abriste el enlace de tu correo. Elige tu contraseña nueva y listo, no necesitas el código.',
    linkExpired:
      'Ese enlace ya no sirve. Venció o ya se usó. Escribe tu correo y te mandamos uno nuevo.',
    submit: 'Guardar e iniciar sesión',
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
    // La salida para quien no recuerda la actual. Lleva a Recuperar contraseña con su correo ya puesto
    forgotCurrent: 'No la recuerdo',
    // Una cuenta que nació con Google puede no tener contraseña que escribir
    googleNote:
      'Creaste tu cuenta con Google, así que puede que todavía no tengas una contraseña. Para elegir una te mandamos un código a tu correo.',
    googleRecover: 'Elegir mi contraseña',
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
  changeEmail: {
    title: 'Cambiar correo',
    description:
      'Escribe el correo nuevo y tu contraseña. Te mandamos un enlace de confirmación al correo nuevo.',
    currentEmail: (email: string) => `Tu correo de ahora es ${email}`,
    next: 'Correo nuevo',
    nextHint: 'Usa uno que abras seguido. Ahí llegarán tus códigos y tus avisos.',
    password: 'Contraseña actual',
    before: [
      'Al correo nuevo le llega un enlace para confirmar el cambio. Puede llegar otro al correo de ahora, y entonces hay que confirmar los dos.',
      'Hasta que confirmes, tu correo sigue siendo el de ahora y con él entras.',
      'Tus cursos, tu avance y tus mazos no cambian. El correo nuevo es el que verás en tus clases en video.',
    ],
    submit: 'Cambiar correo',
    saving: 'Enviando',
    sent: (email: string) =>
      `Te mandamos un enlace a ${email}. Ábrelo para confirmar el cambio. Mientras tanto tu correo sigue siendo el de antes.`,
    changed: 'Listo, tu correo cambió.',
    signedOut: 'Entra a tu cuenta para cambiar el correo.',
    off: {
      title: 'Todavía no se puede cambiar el correo desde aquí',
      body: 'Si necesitas cambiarlo, escríbenos desde Ayuda y lo vemos contigo.',
      action: 'Ir a Ayuda',
    },
    provider: {
      title: 'Tu cuenta entra con Google',
      body: 'El correo de tu cuenta es el de Google, así que no se cambia desde aquí. Si necesitas usar otro, escríbenos desde Ayuda.',
    },
    errors: {
      wrong_current: 'La contraseña no coincide.',
      same_email: 'Ese ya es el correo de tu cuenta. Escribe uno distinto.',
      email_taken: 'No podemos usar ese correo. Prueba con otro.',
      invalid_email: 'Ese correo no se puede usar. Revisa que esté bien escrito.',
      rate_limited: 'Hay demasiados intentos. Espera unos minutos.',
      email_rate_limited: emailLimit,
      needs_recent_login: 'Vuelve a entrar para cambiar el correo.',
      needs_mfa:
        'Tu cuenta usa verificación en dos pasos. Entra con tu código y cambia el correo desde Configuración.',
      failed: 'No pudimos pedir el cambio. Intenta de nuevo.',
    },
  },
  devices: {
    title: 'Dónde se ha abierto tu cuenta',
    description:
      'Tu cuenta solo puede estar abierta en un dispositivo a la vez. Si la abres en otro, se cierra en el anterior. Esta lista es solo un historial para que reconozcas tus equipos.',
    signedOut: 'Entra a tu cuenta para ver dónde la has abierto.',
    loading: 'Cargando el historial',
    loadFailed: 'No pudimos leer el historial.',
    retry: 'Intentar de nuevo',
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
    changeEmail: 'Cambiar correo',
    devices: 'Dispositivos',
  },
  // Eliminar mi cuenta en Configuración (20270209000001_account_erase_guards.sql). Lo que frena sin borrar nada, el
  // enlace al contacto de Ayuda que va debajo del aviso y el de los planes, que solo sale con los planes prendidos. Con
  // compras no se promete cerrar la cuenta, porque hoy nadie del equipo puede (admin_delete_user la frena igual). Un
  // pago en curso que se paga en lugar de vencer pasa a has_purchases. active_subscription es el de FR002 con los planes
  // prendidos, cuando el freno puede ser un plan que el alumno cancela en Mis compras o una suscripción vieja que cancela
  // el equipo. Un plan cancelado al final del periodo ya no frena, por eso plansNotice dice que se pierde lo que quede
  accountErase: {
    errors: {
      active_subscription:
        'Tu cuenta tiene un plan o un cobro automático con tarjeta sin cancelar. Cancélalo en Mis compras, o escríbenos desde Ayuda si no lo ves ahí, y después podrás eliminar tu cuenta. No se borró nada.',
      has_purchases:
        'Tu cuenta tiene compras y la ley pide conservar su registro, así que no se puede eliminar desde aquí. Escríbenos desde Ayuda y te decimos qué pasa con tus datos. No se borró nada.',
      open_order:
        'Tienes un pago en curso que todavía puede llegar. Si vence sin pagarse, podrás eliminar tu cuenta. Si tienes dudas, escríbenos desde Ayuda. No se borró nada.',
      // El servidor todavía no tiene my_account_delete_blocker (20270209000001 sin aplicar). Se frena para no perder compras
      server_update:
        'Eliminar tu cuenta no está disponible por ahora mientras actualizamos el servidor. Si lo necesitas, escríbenos desde Ayuda. No se borró nada.',
    },
    helpAction: 'Ir a Ayuda',
    plansNotice:
      'Si pagas un plan con tarjeta, cancélalo antes en Mis compras, porque eliminar la cuenta no detiene los cobros. Si ya lo cancelaste, al eliminar tu cuenta pierdes lo que quede del periodo que pagaste.',
  },
} as const;
