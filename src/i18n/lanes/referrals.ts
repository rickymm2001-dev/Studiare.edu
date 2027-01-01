// Textos del carril Referidos. Enlaces, comisiones y créditos (bloques E). Registrado en es-MX.ts bajo t.lanes.referrals,
// para que los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú.
// Las cifras de los créditos (porcentaje, días, meses y tope) las manda el servidor, aquí no van escritas
import { shellNavText } from './shellNav';

const creditNumber = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });

/** 1 crédito vale 1 peso. Puede llevar centavos */
export const formatCredits = (amount: number): string =>
  amount === 1 ? '1 crédito' : `${creditNumber.format(amount)} créditos`;

const monthsOf = (months: number): string => (months === 1 ? '1 mes' : `${String(months)} meses`);

export const referralsLaneText = {
  paths: {
    // E1. La pantalla Invitar del alumno y el enlace que se comparte. Se escriben en shellNav.ts
    invite: shellNavText.paths.invite,
    inviteLanding: shellNavText.paths.inviteLanding,
  },
  nav: {
    invite: shellNavText.side.invite,
  },
  // E1. Pantalla Invitar
  invite: {
    title: 'Invitar',
    description:
      'Comparte tu enlace con quien quiera estudiar contigo. Cuando alguien crea su cuenta desde tu enlace, aquí ves cuántas personas llegaron.',
    linkLabel: 'Tu enlace',
    /** La promesa sin cifras, cuando la regla de los créditos no se pudo leer */
    creditsUnread:
      'Cuando alguien que llegó con tu enlace compra un curso, recibes créditos para pagar el siguiente. Ahora no pudimos leer cuánto te toca.',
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
  // Los tres pasos de la pantalla Invitar (HowCreditsWork.tsx)
  how: {
    title: 'Cómo ganas créditos',
    share: { title: 'Compartes tu enlace', body: 'Alguien crea su cuenta desde ahí.' },
    buy: {
      title: 'Esa persona compra un curso',
      body: (percent: number) =>
        `Te toca en créditos el ${String(percent)}\u00a0% de lo que pague, en cada compra.`,
    },
    arrive: {
      title: 'Te llegan tus créditos',
      body: (days: number) =>
        days <= 0
          ? 'Al terminar el día de su compra, si no la devuelve.'
          : `Cuando ${days === 1 ? 'pasa 1 día completo' : `pasan ${String(days)} días completos`} de su compra, si no la devuelve.`,
    },
  },
  // E2. Mis comisiones, solo para quien es promotor. Sin nada de quien compró
  commissions: {
    title: 'Mis comisiones',
    description:
      'Lo que has ganado por las compras de quienes llegan con tu enlace o con el de alguien de tu cadena. Por privacidad no vemos ni mostramos quién compró.',
    inactive:
      'Tu cuenta ya no es promotor. Sigues viendo lo que ganaste y se te paga lo que quedó disponible.',
    summaryTitle: 'Tu saldo',
    toCollect: (amount: string) => `Te toca cobrar ${amount} en el próximo pago`,
    loadFailedTitle: 'No pudimos cargar tus comisiones',
    loadFailedBody: 'Revisa tu conexión e inténtalo de nuevo.',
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
      reversal: 'Comisión anulada',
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
  // E3. Mis créditos. Las cifras vienen del servidor
  credits: {
    title: 'Mis créditos',
    worth: '1 crédito vale 1 peso',
    available: (amount: string) => `Tienes ${amount} para usar`,
    pending: (amount: string) => `${amount} por llegar`,
    nextExpiry: (amount: string, date: string) => `${amount} vencen el ${date}.`,
    // Sin withCoupon el servidor todavía tiene la regla de antes, y se dice esa
    rules: (share: number, months: number, withCoupon: boolean) =>
      !withCoupon
        ? `Los usas en tu carrito para cubrir hasta el ${String(share)}\u00a0% de un curso y duran ${monthsOf(months)}.`
        : share >= 100
          ? `Los usas en tu carrito, también junto con un cupón, y pueden cubrir toda tu compra. Duran ${monthsOf(months)} y no se cambian por dinero.`
          : `Los usas en tu carrito, también junto con un cupón, para cubrir hasta el ${String(share)}\u00a0% de lo que queda por pagar. Duran ${monthsOf(months)} y no se cambian por dinero.`,
    historyTitle: 'Movimientos de créditos',
    empty: 'Todavía no tienes créditos. Comparte tu enlace para empezar.',
    historyClose: 'Cerrar',
    colDate: 'Fecha',
    colConcept: 'Concepto',
    colStatus: 'Estado',
    colAmount: 'Créditos',
    concept: { earn: 'Compra de alguien que invitaste', use: 'Usados en una compra' },
    amount: (value: number) =>
      value < 0 ? `−${creditNumber.format(-value)}` : `+${creditNumber.format(value)}`,
    availableOn: (date: string) => `Llegan el ${date}`,
    expiresOn: (date: string) => `Vencen el ${date}`,
    status: {
      pending: 'Por llegar',
      available: 'Disponibles',
      expired: 'Vencidos',
      reversed: 'Anulados',
      used: 'Usados',
      reserved: 'Apartados',
    },
    more: 'Ver más',
    loadingMore: 'Cargando',
    moreFailed: 'No pudimos cargar más movimientos. Intenta de nuevo.',
    loadFailedTitle: 'No pudimos cargar tus créditos',
    loadFailedBody: 'Revisa tu conexión e inténtalo de nuevo.',
  },
  // El aviso para invitar que ponen varias pantallas (InviteNudge.tsx). Las cifras llegan de useReferralSummary
  nudge: {
    label: 'Invita y gana créditos',
    title: 'Invita y gana créditos para más cursos',
    // El espacio antes de % es duro, para que la cifra no quede sola al final del renglón
    body: (percent: number) =>
      `Cuando alguien que llegó con tu enlace compra un curso, recibes en créditos el ${String(percent)}\u00a0% de lo que pague. Úsalos para pagar tu siguiente curso.`,
    rules: (days: number, months: number, share: number) =>
      `1 crédito vale 1 peso. Llegan ${days === 1 ? '1 día' : `${String(days)} días`} después de la compra, duran ${months === 1 ? '1 mes' : `${String(months)} meses`} y ${share >= 100 ? 'pueden cubrir toda tu compra' : `cubren hasta el ${String(share)}\u00a0% de tu compra`}.`,
    balance: (amount: string) => `Tienes ${amount} para tu siguiente curso`,
    line: (percent: number) =>
      `Invita y gana créditos para más cursos. Recibes el ${String(percent)}\u00a0% de lo que pague cada persona que compre con tu enlace.`,
    copy: 'Copiar enlace',
    copying: 'Copiando enlace',
    how: 'Cómo funciona',
    store: 'Ver la tienda',
    dismiss: 'Ahora no',
    failed: 'No pudimos obtener tu enlace. Intenta de nuevo.',
    /** El navegador no dejó copiarlo solo */
    manual: 'Selecciona tu enlace y cópialo a mano.',
  },
  // E1. Quien abre el enlace de un compañero
  landing: {
    opening: 'Abriendo tu invitación',
  },
  // E1. Tarjeta del admin
  admin: {
    title: 'Atribución y promotores',
    description:
      'Con qué enlace llegó cada alumno, quién lo invitó y qué promotor cobra por su compra. Las tasas se fijan para cada promotor.',
    promotersTitle: 'Promotores',
    promotersEmpty: 'Todavía no hay promotores.',
    attributionTitle: 'Alumnos y el promotor que cobra',
    attributionEmpty: 'Todavía no hay atribuciones.',
    attributionEmptyFor: 'Este promotor todavía no cobra por ningún alumno.',
    filterLabel: 'Promotor que cobra',
    filterAll: 'Todos',
    filterRevoked: (name: string) => `${name}, de baja`,
    moreLoading: 'Cargando más',
    shown: (shown: number, total: number) =>
      `Se muestran ${shown.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')}.`,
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
      root: 'Promotor que cobra',
      date: 'Fecha',
    },
    pct: (value: number) => `${value.toLocaleString('es-MX')} %`,
    active: 'Vigente',
    revoked: 'De baja',
    revoke: 'Dar de baja',
    revokeLabel: (name: string) => `Dar de baja a ${name}`,
    revokeTitle: 'Dar de baja a un promotor',
    revokeBody: (name: string) =>
      `${name} deja de ganar comisión por compras nuevas. Lo ya ganado se le sigue pagando.`,
    revokeReasonLabel: 'Motivo',
    revokeReasonNeeded: 'Escribe el motivo, de 3 a 300 letras.',
    revokeConfirm: 'Sí, dar de baja',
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
    noName: 'Sin nombre',
    nobody: 'Nadie',
    form: {
      title: 'Dar de alta a un promotor',
      emailLabel: 'Correo de la cuenta',
      emailHelp: 'Escribe el correo con el que la persona entró a Studiare y busca su cuenta.',
      search: 'Buscar',
      searching: 'Buscando',
      emptyEmail: 'Escribe un correo para buscar.',
      noResults: 'No encontramos una cuenta con ese correo.',
      searchFailed: 'No pudimos buscar la cuenta. Intenta de nuevo.',
      moreResults: 'Hay más resultados. Escribe el correo completo.',
      forbidden:
        'No tienes permiso para este cambio. Si la cuenta es la tuya, pide a otro administrador que lo haga.',
      badRates:
        'Revisa las tasas. La directa va de 0 a 30, la de segundo nivel de 0 a 20 y no puede pasar de la directa.',
      resultsTitle: 'Cuentas encontradas',
      pick: 'Elegir',
      pickLabel: (name: string) => `Elegir a ${name}`,
      picked: (name: string) => `Vas a dar de alta a ${name}.`,
      pickFirst: 'Busca y elige una cuenta para dar de alta.',
      self: 'No puedes darte de alta como promotor a ti mismo. Pide a otro administrador que lo haga.',
      directLabel: 'Tasa directa (%), opcional',
      secondLabel: 'Tasa de segundo nivel (%), opcional',
      rateHelp: 'Si la dejas vacía, se usa la tasa general.',
      rateNumber: 'Escribe un número.',
      directRange: 'La tasa directa va de 0 a 30.',
      secondRange: 'La tasa de segundo nivel va de 0 a 20.',
      secondAboveDirect: 'La tasa de segundo nivel no puede ser mayor que la directa.',
      noteLabel: 'Nota, opcional',
      submit: 'Dar de alta',
      saved: 'Promotor guardado.',
      failed: 'No pudimos guardar al promotor. Revisa la cuenta y las tasas.',
      revoked: 'Promotor dado de baja.',
      revokeFailed: 'No pudimos dar de baja al promotor.',
    },
    more: 'Ver más',
  },
} as const;
