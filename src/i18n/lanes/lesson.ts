// Textos del espacio de la clase (Clase como centro, docs/CLASE_COMO_CENTRO.md). Registrado en es-MX.ts bajo
// t.lanes.lesson. Español de México con trato de tú. Los textos de la clase que ya existían siguen en content.ts
export const lessonLaneText = {
  /** El grupo de pestañas del panel de computadora */
  panelLabel: 'Herramientas de la clase',
  /** El grupo de pestañas de teléfono y tableta */
  sectionsLabel: 'Secciones de la clase',
  tabs: {
    lesson: 'Clase',
    notes: 'Apuntes',
    cards: 'Tarjetas',
    quiz: 'Cuestionario',
    syllabus: 'Temario',
    transcript: 'Transcripción',
  },
  panelLoading: 'Cargando',
  syllabus: {
    title: 'Temario del curso',
    listLabel: (course: string) => `Clases de ${course}`,
    hereBadge: 'Estás aquí',
    watched: (percent: number) => `Visto ${percent} %`,
    lockedBadge: 'Sin acceso',
    /** Lo que lee el lector de pantalla de cada clase */
    entryLabel: (title: string, status: string) => (status ? `${title}, ${status}` : title),
    here: 'estás aquí',
    locked: 'sin acceso',
    empty: 'Este curso todavía no tiene clases publicadas.',
    lockedHint: 'Las clases con candado se abren cuando las compras o las tienes activas.',
    study: {
      title: 'Lo que ya tenías de esta clase',
      notes: 'Tus apuntes de esta clase',
      cards: (count: number) =>
        count === 1 ? 'Tu tarjeta de esta clase' : `Tus ${count.toLocaleString('es-MX')} tarjetas de esta clase`,
      hint: 'Se abren en Estudio, aunque ya no tengas la clase activa.',
    },
  },
  needsSession: {
    title: 'Entra a tu cuenta para estudiar esta clase',
    body: 'Con tu cuenta guardas apuntes y tarjetas de la clase.',
    action: 'Entrar',
  },
  notes: {
    loading: 'Abriendo tus apuntes',
    errorTitle: 'No pudimos abrir tus apuntes',
    errorBody: 'Tus apuntes no se perdieron. Intenta de nuevo.',
    retry: 'Volver a intentar',
    saveMoment: 'Guardar minuto',
    saveMomentHint: 'Ata la línea donde escribes al minuto del video en que vas.',
    momentSaved: (clock: string) => `Minuto ${clock} guardado`,
    momentFailed: 'No pudimos guardar el minuto. Intenta de nuevo.',
    momentNoLine: 'Escribe una línea y quédate en ella para guardar su minuto.',
    momentUnavailable:
      'Este video no avisa en qué minuto va, así que no se puede guardar el minuto. Tus apuntes se guardan igual.',
    goToMoment: (clock: string) => `Ir al minuto ${clock}`,
    /** Con varias partes dice cuál */
    part: (part: number, clock: string) => `Parte ${part}, ${clock}`,
  },
  cards: {
    quickTitle: 'Tarjeta rápida',
    quickHint: 'Se guarda en el mazo de esta clase y aparece en Repasar.',
    save: 'Guardar tarjeta',
    saving: 'Guardando',
    withMoment: 'Guardar con el minuto actual',
    withMomentUnavailable:
      'Este video no avisa en qué minuto va, así que la tarjeta se guarda sin minuto.',
    saved: 'Tarjeta guardada',
    savedAt: (clock: string) => `Tarjeta guardada en el minuto ${clock}`,
    saveFailed: 'No pudimos guardar la tarjeta. Intenta de nuevo.',
    listTitle: (count: number) =>
      count === 1 ? '1 tarjeta de esta clase' : `${count.toLocaleString('es-MX')} tarjetas de esta clase`,
    empty: 'Todavía no tienes tarjetas de esta clase. Crea la primera arriba.',
    loading: 'Cargando tus tarjetas',
    goToMoment: (clock: string, preview: string) => `Ir al minuto ${clock}, ${preview}`,
    review: 'Repasar este mazo',
    editAll: 'Editar todo',
  },
  transcript: {
    // Reservado. La pestaña vive tras la bandera lessonTranscript y todavía no se construye
    unavailable: 'La transcripción todavía no está disponible.',
  },
} as const;
