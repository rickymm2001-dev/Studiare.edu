// Textos de Inicio de Administración y de sus apartados de Avisos y de Configuración. Lo que espera a alguien, las cifras,
// la gráfica de ventas y las ventas por instructor
const count = (n: number) => n.toLocaleString('es-MX');
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

export const adminBoardText = {
  /** Inicio, menos la gráfica y las ventas por instructor, que van abajo */
  home: {
    attention: {
      zones: {
        sales: 'Ventas',
        courses: 'Cursos',
        people: 'Personas y comunidad',
        system: 'Avisos del sistema',
      },
      refundsToResolve: (n: number) =>
        plural(n, 'devolución por resolver', 'devoluciones por resolver'),
      refundsToPay: (n: number) => plural(n, 'devolución por pagar', 'devoluciones por pagar'),
      alumniReviews: (n: number) =>
        plural(n, 'reseña de exalumno por revisar', 'reseñas de exalumnos por revisar'),
      /** El mismo aviso varias veces */
      repeated: (name: string, n: number) => `${name} (${count(n)})`,
      moreAlerts: (n: number) => plural(n, 'aviso más', 'avisos más'),
    },
    income: { title: 'Ingresos', basis: 'Cobrado menos devuelto, con IVA' },
    figures: {
      title: 'Alumnos y compras',
      active: 'Alumnos activos',
      newAccounts: 'Cuentas nuevas en 30 días',
      paid: 'Compras en 30 días',
      pending: 'Compras en espera de pago',
      /** La lista llegó topada, así que hay al menos esas */
      atLeast: (n: number, more: boolean) => (more ? `${count(n)} o más` : count(n)),
      dueAmount: (amount: string) => `${amount} por cobrar`,
      migrated: (n: number) => `Aparte, ${count(n)} del sitio anterior`,
      mayIncludeMigrated: 'Puede incluir las del sitio anterior',
      unread: 'Sin dato',
      loading: 'Cargando',
    },
    top: {
      title: 'Lo más vendido',
      period: 'Compras pagadas en 30 días',
      orders: 'compras',
      rest: 'Los demás',
    },
    rest: {
      title: 'Cómo va lo demás',
      videosOk: 'Videos de las clases, ninguno con error',
      videosWorking: (n: number) => plural(n, 'video en proceso', 'videos en proceso'),
      errorsOk: 'Sin errores de la página en 7 días',
      errors: (n: number, more: boolean) =>
        `${more ? `${count(n)} o más` : count(n)} ${n === 1 && !more ? 'error' : 'errores'} de la página en 7 días`,
      waitlist: (status: string) =>
        `Próximos cursos, ${status.charAt(0).toLocaleLowerCase('es-MX')}${status.slice(1)}`,
    },
  },
  sales: {
    title: 'Ventas',
    rangeNames: {
      // La base cuenta las últimas 24 horas, no el día de hoy
      '1D': 'Últimas 24 horas',
      '5D': 'Últimos 5 días',
      '1M': 'Último mes',
      '6M': 'Últimos 6 meses',
      YTD: 'Desde el 1 de enero',
      '1A': 'Último año',
      '5A': 'Últimos 5 años',
      MAX: 'Desde el principio',
    },
    /** Qué se ve en la gráfica. El segundo depende de cada cuánto trae un punto la base */
    views: 'Qué muestra la gráfica',
    running: 'Acumulado',
    students: 'Alumnos',
    per: {
      hour: 'Por hora',
      day: 'Por día',
      week: 'Por semana',
      month: 'Por mes',
      year: 'Por año',
    },
    /** Arriba del valor de un punto. Sigue a la vista, por ejemplo Acumulado, último mes */
    heading: (view: string, range: string) =>
      `${view}, ${range.charAt(0).toLocaleLowerCase('es-MX')}${range.slice(1)}`,
    /** Contra el periodo anterior del mismo largo */
    more: (pct: string, amount: string) => `${pct} más que el periodo anterior (${amount})`,
    less: (pct: string, amount: string) => `${pct} menos que el periodo anterior (${amount})`,
    /** Sin ventas antes no hay con qué sacar un porcentaje */
    fromZero: 'El periodo anterior no tuvo ventas',
    same: 'Igual que el periodo anterior',
    studentsValue: (n: number) => plural(n, 'alumno', 'alumnos'),
    caption: (view: string, range: string) =>
      `Ventas, ${view.toLocaleLowerCase('es-MX')}. ${range}`,
    income: 'Cobrado menos devuelto, con IVA.',
    buyers: 'Alumnos distintos que compraron en cada punto.',
    point: {
      hour: 'Un punto por hora.',
      day: 'Un punto por día.',
      week: 'Un punto por semana.',
      month: 'Un punto por mes.',
      year: 'Un punto por año.',
    },
    single: 'Todavía hay un solo dato, así que no hay línea.',
    empty: 'No hay ventas en este periodo.',
    loading: 'Cargando las ventas…',
  },
  byInstructor: {
    title: 'Ventas por instructor',
    period: (range: string) => `${range}, igual que la gráfica`,
    how: 'Cómo se calcula',
    loading: 'Cargando las ventas por instructor…',
    columns: {
      instructor: 'Instructor',
      students: 'Alumnos',
      promoter: '% Promotor',
      refunds: 'Devoluciones',
      royalty: 'Regalía',
      balance: 'Balance',
    },
    noInstructor: 'Sin instructor asignado',
    noName: 'Instructor sin nombre',
    empty: 'No hay ventas en este periodo.',
    note: 'La regalía es lo que se queda la plataforma. El balance es lo que cobra el instructor, lo vendido sin IVA menos devoluciones, comisiones de promotores y regalía. No descuenta lo que ya le pagaste. Lo de los cursos sin instructor asignado no se le paga a nadie. La cuenta paso por paso está en Ventas, en Regalías del mes.',
    split: (parts: readonly string[]) => `Regalía del periodo, ${parts.join(' y ')}.`,
    noRoyalty: 'No hay regalía capturada. Se pone en Configuración.',
  },
  alerts: {
    title: 'Avisos',
    toReview: (n: number) => `${String(n)} por revisar`,
    none: 'Nada por revisar',
    hint: 'Pagos, cuentas y comisiones que el sistema pide revisar',
    openAll: 'Ver los avisos',
    more: (n: number) => `Ver ${n === 1 ? 'el otro aviso' : `los otros ${String(n)} avisos`}`,
    fix: {
      sales: 'Ir a la compra',
      person: 'Ir a su cuenta',
      commissions: 'Ir a comisiones',
    },
  },
  royalty: {
    title: 'Regalía de la plataforma',
    hint: 'Lo que se retiene a cada instructor sobre sus ventas, ya sin IVA, sin devoluciones ni comisiones de promotores, y entre quiénes se reparte. Un cambio cuenta para ventas nuevas.',
    name: 'Para quién',
    nameOf: (n: number) => `Para quién, parte ${String(n)}`,
    pct: 'Por ciento',
    pctOf: (n: number) => `Por ciento de la parte ${String(n)}`,
    add: 'Agregar parte',
    remove: (name: string) => `Quitar la parte de ${name}`,
    total: (pct: number) => `En total ${pct.toLocaleString('es-MX')} %`,
    none: 'No se retiene nada',
    unread:
      'No pudimos leer la regalía. Entra a otro apartado y regresa a Configuración para intentar otra vez.',
    errors: {
      label: 'Escribe para quién es cada parte de la regalía.',
      pct: 'Cada parte de la regalía lleva un número mayor a 0, con hasta dos decimales.',
      repeated: 'Hay dos partes de la regalía con el mismo nombre.',
      total: 'Las partes de la regalía tienen que sumar menos de 100.',
    },
  },
  settings: {
    title: 'Configuración',
    hint: 'Quién puede crear cuenta, los correos automáticos, la regalía y el aviso para todos',
    save: 'Guardar cambios',
    saving: 'Guardando…',
    saved: 'Los cambios quedaron guardados.',
    nothingToSave: 'Sin cambios por guardar',
    pending: (n: number) => `${plural(n, 'cambio', 'cambios')} sin guardar`,
    failed:
      'No se pudo guardar. Revisa tu conexión y que tu cuenta de administrador tenga su segundo factor, y vuelve a intentar.',
    willOpen: 'Al guardar, el registro se abre y cualquiera podrá crear su cuenta.',
    willClose: 'Al guardar, el registro se cierra. Solo crearán cuenta los correos que invites.',
    leaveTitle: 'Tienes cambios sin guardar',
    leaveBody: 'Si sales de Administración ahora, se pierden.',
    leave: 'Salir sin guardar',
    stay: 'Seguir aquí',
  },
} as const;
