// Textos de Inicio en los dos paneles, Administración y Panel del instructor. Cada tarjeta dice de qué periodo es y a dónde
// lleva para resolver lo suyo
const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString('es-MX')} ${n === 1 ? one : many}`;
/** Con la lista topada no se sabe el total, solo que hay al menos eso */
const atLeast = (n: number, more: boolean, one: string, many: string) =>
  more ? `${n.toLocaleString('es-MX')} ${many} o más` : plural(n, one, many);

export const panelHomeText = {
  now: 'En este momento',
  admin: {
    attention: { title: 'Por atender' },
    glance: {
      title: 'Ingresos',
      period: 'Cobrado menos devuelto, con el día de hoy',
      today: 'Hoy',
      week: 'Últimos 7 días',
      month: 'Último mes',
      link: 'Ir a Ventas',
    },
    pending: {
      title: 'Compras en espera de pago',
      period: 'En este momento',
      count: (n: number) => plural(n, 'compra', 'compras'),
      amount: (amount: string) => `${amount} por cobrar`,
      more: (n: number) => `y ${n.toLocaleString('es-MX')} más`,
      empty: 'Ninguna compra espera su pago.',
      item: (title: string, who: string) => `${title}, ${who}`,
      noTitle: 'Compra sin título',
      noName: 'sin nombre',
      link: 'Revisar las compras',
    },
    students: {
      title: 'Alumnos nuevos',
      period: 'Cuentas creadas en los últimos 30 días',
      week: (n: number, more: boolean) =>
        `${atLeast(n, more, 'cuenta', 'cuentas')} en los últimos 7 días`,
      month: (n: number, more: boolean) => atLeast(n, more, 'cuenta nueva', 'cuentas nuevas'),
      latest: 'Las más recientes',
      noName: 'Sin nombre',
      empty: 'Nadie ha creado su cuenta en los últimos 30 días.',
      // Las cuentas que se cargaron del sitio anterior no son alumnos nuevos
      migrated: (n: number) =>
        `Sin contar ${plural(n, 'cuenta que se cargó', 'cuentas que se cargaron')} del sitio anterior`,
      mayIncludeMigrated: 'Puede incluir cuentas que se cargaron del sitio anterior.',
      link: 'Ir a Personas',
    },
    top: {
      title: 'Lo más vendido',
      period: 'Compras pagadas, últimos 30 días',
      sold: (n: number) => plural(n, 'compra', 'compras'),
      empty: 'No hay compras pagadas en los últimos 30 días.',
      unit: 'compras pagadas',
      capped: (n: number) => `Con las ${n.toLocaleString('es-MX')} compras más recientes.`,
      other: 'Sin título',
      link: 'Ir a Cursos y precios',
    },
    videos: {
      title: 'Videos de las clases',
      period: 'En este momento',
      failed: (n: number) => `${plural(n, 'video', 'videos')} con error`,
      review: (n: number) => `${plural(n, 'video', 'videos')} por revisar`,
      processing: (n: number) => `${plural(n, 'video', 'videos')} en proceso`,
      empty: 'Ningún video tiene error ni está en proceso.',
      link: 'Ir a los videos',
    },
    errors: {
      title: 'Errores que ven los alumnos',
      period: 'Últimos 7 días',
      times: (n: number, more: boolean) => atLeast(n, more, 'vez', 'veces'),
      kinds: (n: number) => plural(n, 'error distinto', 'errores distintos'),
      last: (when: string) => `El último fue el ${when}.`,
      empty: 'No se registró ningún error.',
      link: 'Ver los errores',
    },
    shortcuts: { title: 'Accesos directos', period: 'Cómo va cada parte en este momento' },
  },
  instructor: {
    courses: {
      title: 'Mis cursos',
      period: 'Cómo están en este momento',
      empty: 'Todavía no tienes cursos. Crea el primero y sube tus clases.',
      create: 'Crear un curso',
      noMaterial: (n: number) => `${plural(n, 'clase', 'clases')} sin video ni archivos`,
      drafts: (n: number) => `${plural(n, 'clase', 'clases')} en borrador`,
      waiting: (n: number) => `${plural(n, 'clase espera', 'clases esperan')} aprobación`,
      noLessons: 'Todavía no tiene clases',
      noPrice: 'Sin precio, así que todavía no se vende. Lo pone el administrador',
      complete: 'Todas sus clases tienen material',
      unread: 'No pudimos revisar sus clases',
      pricesUnread: 'No pudimos revisar los precios.',
      edit: 'Subir clase o editar',
      editFor: (title: string) => `Subir clase o editar ${title}`,
      link: 'Ir a Mis cursos',
    },
    students: {
      title: 'Alumnos con acceso',
      period: 'Accesos vigentes en este momento',
      total: (n: number, more: boolean) => atLeast(n, more, 'acceso', 'accesos'),
      ending: (n: number) =>
        `${plural(n, 'acceso termina', 'accesos terminan')} en los próximos 30 días`,
      empty: 'Todavía no hay alumnos con acceso a tus cursos.',
      link: 'Ir a Mis alumnos',
    },
    sales: {
      title: 'Ventas y lo que te toca',
      period: 'Este mes',
      orders: (n: number) => plural(n, 'compra', 'compras'),
      gross: 'Cobrado con IVA',
      royalty: 'Regalía de la plataforma',
      balance: 'Te toca',
      pending: 'Lo que te toca aparece cuando el administrador guarde la tasa de IVA.',
      onlyGross: 'Lo que te toca llega con la próxima actualización del servidor.',
      empty: 'Todavía no hay compras este mes.',
      link: 'Ir a Mis ventas',
    },
    quizzes: {
      title: 'Cuestionarios',
      period: 'Todos los intentos de tus alumnos',
      attempts: (n: number) => plural(n, 'intento', 'intentos'),
      hardest: 'Donde peor les va',
      average: (pct: number) =>
        `${pct.toLocaleString('es-MX', { maximumFractionDigits: 0 })} % de acierto`,
      unit: 'intentos en un mismo cuestionario',
      empty: 'Todavía no tienes cuestionarios publicados.',
      noAttempts: 'Nadie ha contestado tus cuestionarios todavía.',
      link: 'Ver los resultados',
    },
    reviews: {
      title: 'Reseñas recientes',
      period: 'Las más nuevas de tus cursos publicados',
      stars: (n: number) => `${String(n)} de 5`,
      empty: 'Tus cursos todavía no tienen reseñas.',
      partial: 'No pudimos leer las reseñas de todos tus cursos.',
    },
    dates: {
      title: 'Próximos exámenes de tus alumnos',
      period: 'Próximos 30 días',
      empty: 'No hay exámenes anotados en los próximos 30 días.',
      link: 'Ver todas las fechas',
    },
    shortcuts: { title: 'Accesos directos', period: 'Cómo va cada parte en este momento' },
  },
} as const;
