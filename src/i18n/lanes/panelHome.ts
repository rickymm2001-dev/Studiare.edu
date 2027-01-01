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
    header: {
      label: 'Tu perfil',
      verified: 'Instructor verificado',
      noName: 'Instructor',
      page: 'Ver mi página',
      create: 'Crear otro curso',
      createFirst: 'Crear un curso',
      courses: (n: number) => plural(n, 'curso', 'cursos'),
    },
    figures: {
      label: 'Tus cifras',
      thisMonth: 'este mes',
      // Cada renglón es el acceso a un curso. Un alumno con dos cursos cuenta dos veces, así que no son alumnos
      students: 'Accesos vigentes',
      studentsMore: (n: number) => `${n.toLocaleString('es-MX')} o más`,
      ending: (n: number) =>
        `${plural(n, 'acceso termina', 'accesos terminan')} en los próximos 30 días`,
      noneEnding: 'Ninguno termina en los próximos 30 días',
      orders: (month: string) => `Compras de ${month}`,
      gross: 'Cobrado con IVA',
      balance: (month: string) => `Te toca de ${month}`,
      // El mes que corre va a la mitad, así que se dice en cuánto cerró el anterior y no si sube o baja
      closed: (month: string, value: string) =>
        `${month.charAt(0).toUpperCase()}${month.slice(1)} cerró en ${value}`,
      noStudents: 'Todavía no hay alumnos con acceso a tus cursos.',
      noSales: 'Todavía no hay compras este mes.',
      noData: 'Sin dato',
      pendingValue: 'Pendiente',
      pending: 'Aparece cuando el administrador guarde la tasa de IVA.',
      onlyGross: 'Llega con la próxima actualización del servidor.',
    },
    attend: {
      title: 'Por atender',
      count: (n: number) => plural(n, 'pendiente', 'pendientes'),
      listLabel: 'Lo que puedes resolver',
      empty: 'No tienes nada pendiente.',
      waiting: 'En manos del administrador',
      unread: (titles: string) => `No pudimos revisar las clases de ${titles}.`,
      pricesUnread: 'No pudimos revisar los precios.',
      profileUnread: 'No pudimos revisar tu perfil, así que puede faltar algo aquí.',
      noMaterial: (n: number) => `${plural(n, 'clase', 'clases')} sin video ni archivos`,
      noLessons: 'Todavía no tiene clases',
      drafts: (n: number) => `${plural(n, 'clase', 'clases')} en borrador`,
      waitingLessons: (n: number) => `${plural(n, 'clase espera', 'clases esperan')} aprobación`,
      waitingCourse: 'El curso espera aprobación',
      noPrice: 'Sin precio, así que todavía no se vende',
      profile: 'Perfil público',
      profileReview: 'Tus cambios esperan revisión',
      upload: 'Subir material',
      addLessons: 'Agregar clases',
      review: 'Revisar',
      goProfile: 'Ir a mi perfil',
      /** El nombre completo del botón, con lo que se ve primero */
      actionFor: (action: string, what: string) => `${action}, ${what}`,
    },
    activity: {
      title: 'Actividad por semana',
      // Lo que cuenta la función. La muestra sin acceso, el repaso y los apuntes no cuentan
      period:
        'Alumnos con acceso que abrieron un video, bajaron un archivo o enviaron un cuestionario',
      ordersPeriod: 'Productos pagados, menos lo devuelto',
      measures: 'Qué muestra la gráfica',
      active: 'Alumnos activos',
      orders: 'Productos vendidos',
      week: (from: string, to: string) => `Semana del ${from} al ${to}`,
      current: (week: string) => `${week}, todavía en curso`,
      activeValue: (n: number) => plural(n, 'alumno activo', 'alumnos activos'),
      ordersValue: (n: number) => plural(n, 'producto vendido', 'productos vendidos'),
      calibrating: (n: number) =>
        `Los alumnos activos aparecen cuando al menos ${plural(n, 'alumno distinto', 'alumnos distintos')} hayan estudiado en este periodo.`,
      empty: 'Todavía no hay actividad en estas semanas.',
    },
    courses: {
      title: 'Mis cursos',
      empty: 'Todavía no tienes cursos. Crea el primero y sube tus clases.',
      link: 'Ver todos',
      linkLabel: 'Ver todos mis cursos',
      more: (n: number) => `y ${n.toLocaleString('es-MX')} más`,
      clear: 'Sin pendientes',
      unread: 'No pudimos revisar sus clases',
    },
    quizzes: {
      title: 'Donde peor les va',
      noQuizzes: 'Todavía no tienes cuestionarios publicados.',
      attempts: (n: number) => `De ${plural(n, 'intento', 'intentos')} en todos tus cursos`,
      average: (pct: number) =>
        `${pct.toLocaleString('es-MX', { maximumFractionDigits: 0 })} % de acierto`,
      unit: 'intentos en un mismo cuestionario',
      noAttempts: 'Nadie ha contestado tus cuestionarios todavía.',
      link: 'Resultados',
      linkLabel: 'Resultados de los cuestionarios',
    },
    reviews: {
      title: 'Reseñas recientes',
      by: (name: string) => `${name} en`,
      stars: (n: number) => `${String(n)} de 5`,
      empty: 'Tus cursos todavía no tienen reseñas.',
      partial: 'No pudimos leer las reseñas de todos tus cursos.',
    },
    dates: {
      title: 'Próximos exámenes',
      period: 'Los que anotaron tus alumnos para los próximos 30 días',
      empty: 'No hay exámenes anotados en los próximos 30 días.',
      link: 'Ver fechas',
      linkLabel: 'Ver fechas de tus alumnos',
    },
    shortcuts: { title: 'Accesos directos', period: 'Cómo va cada parte en este momento' },
  },
} as const;
