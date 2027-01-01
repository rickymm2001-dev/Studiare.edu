// Textos de Alumnos, Ventas y la página de citas del instructor.
// panels.ts los compone, así que se leen igual que antes desde t.lanes.panels.instructor

export const instructorPeopleText = {
  students: {
    title: 'Mis alumnos',
    description:
      'Los que hoy pueden entrar a tus cursos y cuánto llevan. Solo ves su alias, nunca su correo ni su teléfono.',
    subjectFilter: 'Curso',
    allSubjects: 'Todos mis cursos',
    empty: 'Todavía no hay alumnos en tus cursos.',
    listLabel: 'Alumnos con acceso vigente',
    loadingLabel: 'Cargando los alumnos',
    searchLabel: 'Buscar por alias',
    searchPlaceholder: 'Alias',
    // El orden de la lista en el teléfono. En la tabla se ordena desde los encabezados
    sortLabel: 'Ordenar',
    sorts: {
      none: 'Por alias',
      lessDone: 'Menos avance primero',
      moreDone: 'Más avance primero',
      endsFirst: 'Terminan antes',
      endsLast: 'Terminan después',
    },
    /** Cuánto le queda a un acceso que está por terminar */
    daysLeft: (days: number) =>
      days === 0 ? 'Termina hoy' : days === 1 ? 'Queda 1 día' : `Quedan ${String(days)} días`,
    percent: (done: number, total: number) =>
      `${String(total > 0 ? Math.round((done / total) * 100) : 0)} %`,
    noMatches: 'Ningún alumno coincide con esa búsqueda.',
    count: (shown: number, total: number) =>
      shown === total
        ? `${String(total)} ${total === 1 ? 'alumno' : 'alumnos'}`
        : `${String(shown)} de ${String(total)} alumnos`,
    truncated: (max: number) =>
      `Se muestran los primeros ${String(max)}. Elige un curso para ver a los demás.`,
    // Dos alumnos sin alias, o con el mismo, se distinguen con un número. No es un dato del alumno
    sameAlias: (alias: string, place: number) => `${alias} (${String(place)})`,
    exportButton: 'Descargar CSV',
    exportHint:
      'Descarga lo que ves en la lista, con alias, curso, avance y fecha de acceso. Sin correos ni teléfonos.',
    exportFile: 'mis-alumnos',
    exportColumns: {
      alias: 'Alias',
      subject: 'Curso',
      done: 'Clases terminadas',
      total: 'Clases del curso',
      until: 'Acceso hasta',
    },
    colStudent: 'Alumno',
    colSubject: 'Curso',
    colProgress: 'Avance',
    colUntil: 'Acceso hasta',
    progress: (done: number, total: number) => `${done} de ${total} clases`,
    progressLabel: (name: string, done: number, total: number) =>
      `${name} lleva ${done} de ${total} clases`,
    /** En el teléfono, sin encabezado de columna que diga de qué es la fecha */
    until: (day: string) => `Hasta ${day}`,
    note: 'Quien tiene acceso a todos los cursos no sale en esta lista, porque su acceso no viene de uno de tus cursos.',
  },
  sales: {
    title: 'Mis ventas',
    description:
      'Las compras pagadas de tus cursos, con su fecha y su monto, sin datos del comprador.',
    tabsLabel: 'Secciones de Ventas',
    tabMonths: 'Por mes',
    tabPurchases: 'Compras',
    tabPayouts: 'Pagos',
    figuresLabel: 'Cifras de tus ventas',
    figureBalance: (month: string) => `Te toca de ${month}`,
    figureGross: 'Cobrado con IVA',
    figureOrders: 'Compras',
    figurePending: 'Pendiente por pagarte',
    chartTitle: 'Lo que te toca cada mes',
    picked: (month: string, amount: string) => `Detalle de ${month}. Te toca ${amount}.`,
    paidShort: (pct: number) => `Pagado ${String(pct)} %`,
    pickMonth: 'Elige un mes para ver de dónde sale lo que te toca.',
    detailLabel: (month: string) => `Detalle de ${month}`,
    howTitle: 'Cómo se calcula',
    paidBar: (pct: number) => `Pagado ${String(pct)} % de lo que te tocó en los meses cerrados`,
    monthsTitle: 'Totales por mes',
    monthsEmpty: 'Todavía no hay ventas en los últimos meses.',
    colMonth: 'Mes',
    colOrders: 'Compras',
    colTotal: 'Total cobrado',
    // Lo que le toca al instructor. Los montos y los porcentajes los calcula el servidor
    monthsLabel: 'Totales por mes, con lo que te toca',
    colGross: 'Cobrado',
    colRefunded: 'Devoluciones',
    colCommission: 'Comisiones',
    colRoyalty: 'Regalía',
    colBalance: 'Te toca',
    earningsNote:
      'Te toca es lo cobrado menos las devoluciones y contracargos, las comisiones de promotores y la regalía de la plataforma. Es la misma cuenta que ve el administrador. Los pagos se acuerdan con él.',
    earningsUpdateNeeded:
      'Lo que te toca de cada mes se verá aquí cuando se aplique la actualización del servidor. Por ahora ves lo cobrado.',
    listTitle: 'Ventas',
    listEmpty: 'No hay ventas en estas fechas.',
    listLabel: 'Ventas de tus cursos',
    colDate: 'Fecha',
    colWhat: 'Qué se vendió',
    colSubject: 'Curso',
    colAmount: 'Monto',
    fromLabel: 'Desde',
    toLabel: 'Hasta',
    filter: 'Filtrar',
    clear: 'Quitar filtro',
    kinds: { lesson: 'Clase', block: 'Unidad', subject: 'Curso completo' } as Record<
      string,
      string
    >,
    // Pagos. Los títulos de sus dos tablas, y la referencia en el teléfono, donde no cabe su columna
    closedTitle: 'Meses cerrados',
    transfersTitle: 'Transferencias',
    payoutOf: (month: string) => `De ${month}`,
    reference: (value: string) => `Referencia ${value}`,
    note: 'No cuentan las compras devueltas ni las que están en disputa.',
  },
  booking: {
    title: 'Mi página de citas',
    description:
      'La dirección de tu página de citas de Google Calendar. Los alumnos la usan para agendar contigo.',
    loadingLabel: 'Cargando tu página de citas',
    urlLabel: 'Dirección de la página de citas',
    urlHint: 'Debe empezar con https. Déjala vacía para quitarla.',
    saveButton: 'Guardar dirección',
    saved: 'La dirección quedó guardada.',
    removed: 'La dirección se quitó.',
    current: 'Dirección guardada',
    studentTitle: 'Cómo lo ve el alumno',
    studentOn:
      'Este botón le sale en Mis cursos, junto a tu curso, y abre tu página en otra pestaña.',
    studentOff:
      'Cuando guardes la dirección, a tus alumnos les sale el botón Agendar asesoría en Mis cursos, junto a tu curso.',
  },
} as const;

/** Fechas en pantalla ancha, lo que se ve a la derecha con el examen elegido */
export const chosenDateLabel = (group: string) => `Quién anotó ${group}`;

/** La vista previa de su página pública, en Perfil público */
export const profilePreviewText = {
  states: 'Cómo va tu página',
  open: 'Ver mi página',
  title: 'Tu página',
  hint: 'Es lo último que se autorizó. Tus cambios en revisión no salen aquí.',
  close: 'Cerrar la vista previa',
  loading: 'Cargando tu página',
  failed: 'No pudimos cargar tu página. Revisa tu conexión y vuelve a intentar.',
  retry: 'Intentar de nuevo',
  unpublished: 'Tu página todavía no se publica. Aparece aquí cuando un administrador la autorice.',
  taglineTitle: 'Tu línea',
  taglineWhere: 'No sale en esta página. Se ve en la portada y en la ficha de tus cursos.',
  openPublic: 'Abrir como la ven los alumnos',
  newTab: 'se abre en otra pestaña',
} as const;
