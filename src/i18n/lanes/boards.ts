// Textos de los dos paneles, Administración y Panel del instructor. El título de cada apartado y de cada pestaña, y la
// línea que dice qué se hace adentro. Lo de Inicio vive en panelHome.ts. Las direcciones viven en panelsNav.ts, que va en el JavaScript inicial

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export const boardsText = {
  admin: {
    title: 'Panel de Administración',
    panelsLabel: 'Menú de administración',
    panelsName: 'Administración',
    // Las entradas del menú. panels, más abajo, son las pantallas, que hoy son la única de su apartado o una pestaña
    sections: {
      courses: {
        title: 'Cursos',
        hint: 'Precios, lo que espera aprobación, próximos cursos y cupones',
      },
      sales: { title: 'Ventas', hint: 'Compras, devoluciones, facturas y pagos' },
      people: { title: 'Personas', hint: 'Busca a alguien, cambia su rol o dale un curso' },
      community: { title: 'Comunidad', hint: 'Seguimiento de los cursos y reseñas' },
      review: { title: 'Por revisar' },
      blog: { title: 'Blog', hint: 'Escribe y publica artículos' },
      settings: { title: 'Ajustes', hint: 'Configuración, funciones, reglas, bitácora y sitio' },
    },
    /** El nombre corto de cada pestaña */
    tabs: {
      prices: 'Precios',
      approvals: 'Por aprobar',
      waitlist: 'Próximos cursos',
      /** Lo que en el teléfono no se pinta de ese nombre */
      waitlistOmits: 'cursos',
      coupons: 'Cupones',
      orders: 'Compras',
      payments: 'Pagos',
      support: 'Seguimiento',
      reviews: 'Reseñas',
      alumni: 'Exalumnos',
      general: 'Configuración',
      features: 'Funciones',
      rules: 'Reglas',
      log: 'Bitácora',
      site: 'Sitio',
    },
    payments: {
      title: 'Pagos a instructores y promotores',
      hint: 'Las regalías del mes y las comisiones',
    },
    counting: 'Contando lo pendiente.',
    nothing: 'No hay nada pendiente por atender.',
    incomplete: 'No pudimos revisar todo lo pendiente.',
    checkAgain: 'Revisar otra vez',
    refunds: (n: number) => plural(n, 'devolución', 'devoluciones'),
    charges: (n: number) => plural(n, 'cobro por revisar', 'cobros por revisar'),
    invoices: (n: number) => plural(n, 'factura', 'facturas'),
    /** Los que agotaron sus intentos. La lista de Configuración trae además los que se van a reintentar */
    emails: (n: number) => plural(n, 'correo agotó sus intentos', 'correos agotaron sus intentos'),
    alerts: (n: number) => plural(n, 'aviso', 'avisos'),
    approvals: (n: number) => plural(n, 'clase por aprobar', 'clases por aprobar'),
    profiles: (n: number) => plural(n, 'perfil por revisar', 'perfiles por revisar'),
    deletions: (n: number) =>
      plural(n, 'solicitud para eliminar un curso', 'solicitudes para eliminar cursos'),
    // Cómo va cada panel, en lugar de su pista
    status: {
      noCourses: 'Todavía no hay cursos publicados',
      missingPrices: (n: number, courses: number) =>
        `${n === 1 ? 'Falta 1 precio' : `Faltan ${String(n)} precios`} en ${plural(courses, 'curso', 'cursos')}`,
      allPriced: 'Todo lo publicado tiene precio',
      toSolve: (n: number) => `${String(n)} por resolver`,
      nothingToSolve: 'Nada por resolver',
      people: (students: number, instructors: number) =>
        `${plural(students, 'alumno con acceso', 'alumnos con acceso')} • ${plural(instructors, 'instructor con cursos activos', 'instructores con cursos activos')}`,
      noPromoters: 'Todavía no hay promotores',
      // Solo cuenta a los promotores. Lo de los instructores va en la tabla de regalías
      toPay: (amount: string, n: number) =>
        `${amount} en comisiones por pagar a ${plural(n, 'promotor', 'promotores')}`,
      nothingToPay: 'Sin comisiones por pagar',
      registered: (n: number) =>
        n === 0
          ? 'Todavía nadie se ha registrado'
          : plural(n, 'persona registrada', 'personas registradas'),
      settings: (open: boolean, emails: boolean) =>
        `Registro ${open ? 'abierto' : 'cerrado'} y correos ${emails ? 'prendidos' : 'apagados'}`,
    },
    panels: {
      courses: { title: 'Cursos y precios', hint: 'Precio, instructor y contenido de cada curso' },
      approvals: {
        title: 'Por aprobar',
        hint: 'Clases, unidades y solicitudes para eliminar un curso',
      },
      people: { title: 'Personas', hint: 'Busca a alguien, cambia su rol o dale un curso' },
      sales: { title: 'Ventas', hint: 'Compras, devoluciones y facturas' },
      coupons: { title: 'Cupones', hint: 'Códigos de descuento' },
      commissions: {
        title: 'Promotores y comisiones',
        hint: 'Lo que ganó cada promotor y el pago de cada mes',
      },
      waitlist: {
        title: 'Encuestas sobre próximos cursos',
        hint: 'Quién se registró para los que vienen',
      },
      reviews: { title: 'Reseñas', hint: 'Lo que escriben los alumnos de cada curso' },
      alumni: { title: 'Reseñas de exalumnos', hint: 'Lo que contestan en la encuesta' },
      blog: { title: 'Blog', hint: 'Escribe y publica artículos' },
      support: {
        title: 'Seguimiento por WhatsApp y Meet',
        hint: 'WhatsApp de dudas, sesión semanal y grupos de cada curso',
      },
      site: {
        title: 'Sitio y registros',
        hint: 'Errores que ven los alumnos y cómo nos conocieron',
      },
    },
  },
  instructor: {
    /** El título de la página de inicio. El nombre del panel ya va en el menú */
    title: 'Resumen',
    panelsLabel: 'Menú del instructor',
    panelsName: 'Panel del instructor',
    sections: {
      home: 'Resumen',
      courses: { title: 'Mis cursos', hint: 'Sube clases, videos, archivos y cuestionarios' },
      students: { title: 'Alumnos', hint: 'Quién tiene acceso, cómo le va al grupo y sus fechas' },
      sales: { title: 'Ventas', hint: 'Lo cobrado y lo que te toca' },
      profile: { title: 'Perfil y contacto', hint: 'Lo que ven de ti y cómo te encuentran' },
    },
    /** El nombre corto de cada pestaña */
    tabs: {
      list: 'Lista',
      results: 'Resultados',
      dates: 'Fechas',
      profile: 'Perfil público',
      support: 'WhatsApp y sesión en vivo',
      /** Lo que en el teléfono no se pinta de ese nombre */
      supportOmits: 'sesión',
      booking: 'Citas',
    },
    status: {
      students: (n: number, courses: number, more: boolean) =>
        n === 0
          ? 'Todavía no hay alumnos con acceso'
          : more
            ? `Más de ${String(n - 1)} accesos a tus cursos`
            : courses > 1
              ? `${String(n)} accesos a tus cursos`
              : plural(n, 'alumno con acceso', 'alumnos con acceso'),
      sales: (n: number, total: string) => `${plural(n, 'compra', 'compras')} este mes, ${total}`,
      noSales: 'Sin compras este mes',
      booking: 'Tus alumnos ya ven tu enlace',
      noBooking: 'Todavía no pones tu enlace',
    },
    panels: {
      courses: { title: 'Mis cursos', hint: 'Sube clases, videos, archivos y cuestionarios' },
      students: { title: 'Mis alumnos', hint: 'Quién tiene acceso y cuánto ha avanzado' },
      dates: { title: 'Fechas de mis alumnos', hint: 'Los exámenes que anotaron en su calendario' },
      results: {
        title: 'Resultados de cuestionarios',
        hint: 'Cómo le va al grupo y qué preguntas fallan más',
      },
      sales: { title: 'Mis ventas', hint: 'Lo cobrado y lo que te toca' },
      booking: {
        title: 'Mi página de citas',
        hint: 'El enlace para que tus alumnos agenden contigo',
      },
      support: {
        title: 'WhatsApp y sesión en vivo',
        hint: 'Tu WhatsApp de dudas, tu sesión semanal en Meet y los grupos',
      },
      profile: { title: 'Mi perfil', hint: 'Lo que ven los alumnos de ti' },
    },
  },
} as const;
