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
    searchHint: 'Escribe parte del alias. No importan mayúsculas ni acentos.',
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
    note: 'El acceso de todos los cursos no entra aquí, porque no es de un curso en particular.',
  },
  sales: {
    title: 'Mis ventas',
    description:
      'Las compras pagadas de tus cursos, con su fecha y su monto, sin datos del comprador.',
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
    kinds: { lesson: 'Clase', block: 'Unidad', subject: 'Curso' } as Record<string, string>,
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
    none: 'Todavía no guardas una dirección.',
  },
} as const;
