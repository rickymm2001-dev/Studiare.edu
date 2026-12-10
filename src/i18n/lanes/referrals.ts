// Textos del carril Referidos. Enlaces, comisiones y créditos (bloques E). Registrado en es-MX.ts bajo t.lanes.referrals,
// para que los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú.
// Sin promesas de dinero ni de créditos: los créditos abren después y aquí no van cifras
export const referralsLaneText = {
  paths: {
    // E1. La pantalla Invitar del alumno y el enlace que se comparte. El token es aleatorio y no es dato personal
    invite: '/invitar',
    inviteLanding: '/i/:token',
  },
  nav: {
    invite: 'Invitar',
  },
  // E1. Pantalla Invitar
  invite: {
    title: 'Invitar',
    description:
      'Comparte tu enlace con quien quiera estudiar contigo. Cuando alguien crea su cuenta desde tu enlace, aquí ves cuántas personas llegaron.',
    linkLabel: 'Tu enlace',
    copy: 'Copiar enlace',
    copied: 'Enlace copiado',
    copyFailed: 'No pudimos copiar el enlace. Selecciónalo y cópialo a mano.',
    share: 'Compartir',
    shared: 'Enlace compartido',
    shareTitle: 'Estudia conmigo en Studiare',
    shareText:
      'Te invito a Studiare, para estudiar ciencias básicas con clases, cuestionarios y repaso en un solo lugar.',
    registeredTitle: 'Personas registradas',
    registeredNone: 'Todavía nadie se registra con tu enlace.',
    registered: (count: number) =>
      count === 1
        ? '1 persona se registró con tu enlace.'
        : `${count} personas se registraron con tu enlace.`,
    privacy: 'Solo ves cuántas son. No mostramos nombres ni correos de quien se registra.',
    loading: 'Cargando tu enlace',
    errorTitle: 'No pudimos cargar tu enlace',
    errorBody: 'Revisa tu conexión e intenta de nuevo.',
    retry: 'Volver a cargar',
    needsAccount: 'Para tener tu enlace necesitas una cuenta conectada.',
  },
  // E2. Mis comisiones, solo para quien es promotor. Sin nada de quien compró
  commissions: {
    title: 'Mis comisiones',
    description:
      'Lo que has ganado por las compras de quienes llegan con tu enlace o con el de alguien de tu cadena. Por privacidad no vemos ni mostramos quién compró.',
    inactive:
      'Tu cuenta ya no es promotor. Sigues viendo lo que ganaste y se te paga lo que quedó disponible.',
    summaryTitle: 'Tu saldo',
    available: 'Disponible',
    pending: 'Por llegar',
    paid: 'Pagado',
    balance: 'Saldo',
    balanceHint:
      'Disponible es lo que ya pasó el plazo de devolución. Por llegar todavía no. El saldo es lo disponible menos lo ya pagado.',
    historyTitle: 'Movimientos',
    empty: 'Todavía no tienes movimientos.',
    colDate: 'Fecha',
    colConcept: 'Concepto',
    colStatus: 'Estado',
    colAmount: 'Monto',
    concept: {
      direct: (pct: string) => `Comisión directa de ${pct}`,
      second: (pct: string) => `Comisión de segundo nivel de ${pct}`,
      accrual: 'Comisión',
      refund: 'Reversa por una devolución',
      chargeback: 'Reversa por un contracargo',
      reversal: 'Reversa',
      payout: 'Pago de un corte',
    },
    availableOn: (date: string) => `Disponible desde el ${date}`,
    status: {
      pending: 'Por llegar',
      available: 'Disponible',
      reversed: 'Anulada',
      paid: 'Pagado',
    },
    more: 'Ver más',
    loadingMore: 'Cargando',
    moreFailed: 'No pudimos cargar más movimientos. Intenta de nuevo.',
  },
  // E1. Quien abre el enlace de un compañero
  landing: {
    opening: 'Abriendo tu invitación',
  },
  // E1. Tarjeta del admin
  admin: {
    title: 'Atribución y promotores',
    description:
      'Con qué enlace llegó cada alumno, quién lo invitó y su promotor raíz. Las tasas viven en la fila de cada promotor.',
    promotersTitle: 'Promotores',
    promotersEmpty: 'Todavía no hay promotores.',
    attributionTitle: 'Alumnos y su promotor raíz',
    attributionEmpty: 'Todavía no hay atribuciones.',
    loading: 'Cargando',
    retry: 'Intentar de nuevo',
    failed: {
      not_admin: 'Esta lista es solo para administradores.',
      no_session: 'Inicia sesión para ver esta lista.',
      network: 'No pudimos conectar con el servidor.',
      unknown: 'No pudimos leer esta lista.',
    },
    columns: {
      promoter: 'Promotor',
      direct: 'Directo',
      second: 'Segundo nivel',
      since: 'Desde',
      students: 'Alumnos',
      status: 'Estado',
      actions: 'Acciones',
      student: 'Alumno',
      source: 'Llegó',
      inviter: 'Invitó',
      root: 'Promotor raíz',
      date: 'Fecha',
    },
    pct: (value: number) => `${value.toLocaleString('es-MX')} %`,
    active: 'Vigente',
    revoked: 'De baja',
    revoke: 'Dar de baja',
    revokeLabel: (name: string) => `Dar de baja a ${name}`,
    sourceLink: 'Con enlace',
    sourceAlone: 'Llegó solo',
    reasons: {
      no_link: 'Sin enlace',
      invalid_link: 'Enlace inválido',
      own_link: 'Su propio enlace',
      late: 'Fuera del alta',
      has_orders: 'Ya había comprado',
      migration: 'Migrado',
    } as Record<string, string>,
    none: 'Sin promotor',
    nobody: 'Nadie',
    form: {
      title: 'Dar de alta a un promotor',
      userLabel: 'Identificador de la cuenta',
      userHelp: 'Es el identificador de la cuenta del alumno o promotor.',
      directLabel: 'Tasa directa (%), opcional',
      secondLabel: 'Tasa de segundo nivel (%), opcional',
      rateHelp: 'Si la dejas vacía, la base usa la tasa de la fila o la que trae por defecto.',
      noteLabel: 'Nota, opcional',
      submit: 'Dar de alta',
      saved: 'Promotor guardado.',
      failed: 'No pudimos guardar al promotor. Revisa el identificador y las tasas.',
      invalidUser: 'El identificador no tiene la forma correcta.',
      revoked: 'Promotor dado de baja.',
      revokeFailed: 'No pudimos dar de baja al promotor.',
    },
    more: 'Ver más',
  },
} as const;
