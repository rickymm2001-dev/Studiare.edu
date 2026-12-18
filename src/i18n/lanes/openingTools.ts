// Textos de las herramientas del día de la apertura, en el panel del administrador. Las cuentas que no han creado su
// contraseña y dar acceso a varios a la vez, en Personas, y la tarjeta del aviso general, en Configuración. Viven
// aparte de people.ts y de adminBoard.ts para no chocar con las otras pantallas del panel. Español de México con trato
// de tú, sin signos de exclamación y sin dos puntos en la prosa
const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export const openingToolsText = {
  /** El servidor todavía no tiene las funciones de la migración */
  unavailable: 'Esta herramienta llega con la próxima actualización del servidor.',
  unavailableSummary: 'Llega con la próxima actualización',
  forbidden: 'Tu sesión no alcanza para esto. Confirma tu segundo factor y vuelve a intentar.',
  failed: 'No se pudo completar. Vuelve a intentar en un momento.',
  retry: 'Intentar de nuevo',
  pending: {
    title: 'Sin contraseña todavía',
    summary: (n: number) => plural(n, 'cuenta', 'cuentas'),
    intro:
      'Cuentas que llegaron del sitio anterior y que todavía no crean su contraseña. Aquí solo se consulta. Ningún botón de esta lista manda correos.',
    empty: 'Todas las cuentas que llegaron del sitio anterior ya crearon su contraseña.',
    loading: 'Cargando las cuentas',
    caption: 'Cuentas sin contraseña',
    colAccount: 'Cuenta',
    colEmail: 'Correo',
    colCreated: 'Cuenta creada',
    colLink: 'Enlace para crear contraseña',
    colLast: 'Último ingreso',
    colActions: 'Acciones',
    noAlias: 'Sin alias',
    linkSent: (date: string) => `Generado el ${date}`,
    linkNever: 'Sin generar',
    neverIn: 'Nunca ha entrado',
    copy: 'Copiar correo',
    copyFor: (who: string) => `Copiar el correo de ${who}`,
    copied: (email: string) => `Correo copiado, ${email}`,
    copyFailed: 'No se pudo copiar. Selecciona el correo y cópialo a mano.',
    // Para pegar en WhatsApp. Lleva la página pública, nunca un enlace personal de acceso
    steps: 'Copiar instrucciones',
    stepsFor: (who: string) => `Copiar las instrucciones para ${who}`,
    stepsCopied: 'Instrucciones copiadas. Pégalas en WhatsApp.',
    message: (url: string, email: string) =>
      `Hola. Para entrar a la nueva Studiare abre ${url} y escribe este correo, ${email}. Te llega un código para crear tu contraseña. Si no lo ves, revisa el correo no deseado.`,
    linkNote:
      'La fecha del enlace es la última vez que se generó uno para esa cuenta, con el correo de bienvenida o porque la persona pidió recuperar su contraseña. No confirma que el correo llegó.',
    googleNote:
      'Quien entra con Google tampoco tiene contraseña. Se reconoce porque ya tiene un último ingreso.',
  },
  signIn: {
    hasPassword: 'Ya creó su contraseña.',
    noPassword: 'Todavía no crea su contraseña.',
    lastIn: (date: string) => `Entró por última vez el ${date}.`,
    neverIn: 'Nunca ha entrado.',
  },
  batch: {
    title: 'Dar acceso a varios',
    summary: 'El mismo curso, unidad o clase a una lista de correos',
    intro:
      'Pega los correos de las cuentas y elige qué se abre. Cada cuenta que exista y no lo tenga recibe el acceso, igual que al darlo desde su ficha. No se crean cuentas, no se cobra nada y no se manda ningún correo.',
    emailsLabel: 'Correos',
    emailsHint: 'Uno por línea o separados por comas. Hasta 200.',
    count: (n: number) => plural(n, 'correo válido', 'correos válidos'),
    countInvalid: (n: number) =>
      n === 1
        ? '1 no tiene forma de correo y no se toma en cuenta'
        : `${String(n)} no tienen forma de correo y no se toman en cuenta`,
    countRepeated: (n: number) => (n === 1 ? '1 venía repetido' : `${String(n)} venían repetidos`),
    invalidList: (list: string) => `Revisa ${list}`,
    emailsNeeded: 'Pega al menos un correo válido.',
    tooMany: (n: number) => `Son ${String(n)} correos. Un lote lleva hasta 200, así que divídelo.`,
    targetNeeded: 'Elige qué se abre.',
    endsLabel: 'Fecha en que termina',
    endsUsual: '6 meses a partir de ahora.',
    endsHint: 'Hasta cinco años.',
    endsNeeded: 'Elige una fecha futura.',
    noteLabel: 'Nota',
    noteHint: 'De 3 a 500 letras. No escribas nombres ni correos, porque la bitácora no se borra.',
    noteNeeded: 'Escribe la nota, de 3 a 500 letras.',
    review: 'Revisar y dar acceso',
    confirmTitle: (n: number) =>
      n === 1 ? '¿Dar acceso a 1 cuenta?' : `¿Dar acceso a ${String(n)} cuentas?`,
    confirmBody: (what: string, date: string) =>
      `Se abre ${what} hasta el ${date} a cada cuenta de la lista que exista y que no lo tenga ya. No se manda ningún correo. Un acceso dado se quita después desde la ficha de cada persona.`,
    confirm: (n: number) =>
      n === 1 ? 'Sí, dar acceso a 1 cuenta' : `Sí, dar acceso a ${String(n)} cuentas`,
    giving: 'Dando acceso',
    whole: {
      subject: 'el curso completo',
      block: 'la unidad completa',
      lesson: 'la clase',
    },
    done: (given: number, already: number, missing: number) =>
      `Listo. ${plural(given, 'cuenta recibió', 'cuentas recibieron')} el acceso, ${plural(already, 'ya lo tenía', 'ya lo tenían')} y ${plural(missing, 'correo no tiene', 'correos no tienen')} cuenta.`,
    resultsTitle: 'Qué pasó con cada correo',
    resultsCaption: 'Resultado del lote por correo',
    colEmail: 'Correo',
    colStatus: 'Qué pasó',
    status: {
      given: 'Acceso dado',
      already: 'Ya lo tenía',
      missing: 'No hay cuenta con ese correo',
    },
    another: 'Dar otro lote',
    /** Lo que la base rechazó, por su hint */
    invalid: {
      invalid_scope: 'A varios a la vez solo se da un curso, una unidad o una clase.',
      invalid_target: 'Elige qué se abre.',
      invalid_end: 'Elige una fecha futura.',
      note_required: 'Escribe la nota, de 3 a 500 letras.',
      no_emails: 'Pega al menos un correo válido.',
      too_many: 'Un lote lleva hasta 200 correos, así que divídelo.',
    } as Readonly<Record<string, string>>,
    invalidOther:
      'La base no aceptó el lote y no se dio ningún acceso. Revisa que el contenido esté publicado y que la fecha no pase de cinco años.',
  },
  notice: {
    title: 'Aviso para todos',
    hint: 'Una franja arriba de toda la app, para un mantenimiento o un aviso que todos deben leer. La ve cualquiera que abra Studiare, con sesión o sin ella, así que no escribas datos de nadie.',
    textLabel: 'Texto del aviso',
    textHint: (left: number) =>
      left === 1 ? 'Te queda 1 letra de 280.' : `Te quedan ${String(left)} letras de 280.`,
    textNeeded: 'Escribe el aviso antes de prenderlo.',
    toneLabel: 'Tono',
    tones: {
      notice: 'Aviso',
      urgent: 'Urgente',
    },
    enabledLabel: 'Mostrar el aviso a todos',
    stateOn: 'Prendido. Lo está viendo todo el que abre la app.',
    stateOff: 'Apagado. Nadie lo ve.',
    savedAt: (date: string) => `Se guardó por última vez el ${date}.`,
    previewLabel: 'Así se verá',
    previewEmpty: 'Escribe el texto para ver cómo queda.',
    save: 'Guardar aviso',
    saving: 'Guardando',
    confirmTitle: '¿Mostrar este aviso a todos?',
    confirmBody:
      'Lo verá cualquier persona que abra Studiare, con sesión o sin ella, arriba de todas las pantallas. Quien ya tiene la app abierta lo ve en unos cinco minutos. Queda en la bitácora que lo prendiste.',
    confirm: 'Sí, mostrar el aviso',
    savedOn: 'Listo. El aviso quedó prendido.',
    savedOff: 'Listo. El aviso quedó apagado y nadie lo ve.',
    loading: 'Cargando el aviso',
    invalid: {
      text_too_long: 'El aviso es de a lo más 280 letras.',
      text_required: 'Escribe el aviso antes de prenderlo.',
      invalid_tone: 'Elige el tono del aviso.',
    } as Readonly<Record<string, string>>,
    invalidOther: 'La base no aceptó el aviso. Revisa el texto y vuelve a intentar.',
  },
} as const;
