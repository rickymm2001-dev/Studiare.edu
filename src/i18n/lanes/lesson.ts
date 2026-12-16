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
    /** En el teléfono los materiales de la clase son una pestaña más */
    materials: 'Materiales',
  },
  panelLoading: 'Cargando',
  /** Arriba del título. En qué clase del curso vas */
  eyebrow: (position: number, total: number, course: string) =>
    `Clase ${position.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')} · ${course}`,
  // La ruta de la clase. Cuatro pasos que dicen qué te falta para dominarla, con lo que ya hiciste
  route: {
    title: 'Tu ruta para dominar esta clase',
    progress: (done: number, total: number) => `${done}/${total}`,
    progressLabel: (done: number, total: number) =>
      `Llevas ${done} de ${total} pasos de esta clase`,
    allDone: 'Clase dominada. Tus tarjetas ya te esperan en Repasar.',
    steps: {
      video: 'Ve la clase',
      notes: 'Apunta lo clave',
      cards: 'Crea tus tarjetas',
      quiz: 'Ponte a prueba',
    },
    pending: 'Pendiente',
    /** Lo que se ve en cada paso mientras está pendiente. Dice qué hacer */
    hints: {
      video: 'Dale play',
      notes: 'Mientras ves',
      cards: 'Para tu repaso',
      quiz: (questions: number) =>
        questions === 1 ? '1 pregunta' : `${questions.toLocaleString('es-MX')} preguntas`,
    },
    watched: (percent: number) => `${percent.toLocaleString('es-MX')} % visto`,
    lines: (count: number) => (count === 1 ? '1 línea' : `${count.toLocaleString('es-MX')} líneas`),
    cards: (count: number) =>
      count === 1 ? '1 tarjeta' : `${count.toLocaleString('es-MX')} tarjetas`,
    score: (score: number) => `${score.toLocaleString('es-MX')} %`,
    answered: 'Contestado',
    stepLabel: (step: string, state: string, done: boolean) =>
      `${step}, ${done ? 'hecho' : 'pendiente'}, ${state}`,
    listLabel: 'Pasos de esta clase',
  },
  focus: {
    wide: 'Video amplio',
    narrow: 'Ver panel',
    wideLabel: 'Agrandar el video y esconder el panel de apuntes',
    narrowLabel: 'Mostrar el panel de apuntes junto al video',
  },
  pomodoroChip: {
    label: (time: string, phase: string, running: boolean) =>
      running
        ? `Pausar Pomodoro, ${time} restantes de ${phase}`
        : `Iniciar Pomodoro de ${phase}, ${time}`,
    reset: 'Reiniciar Pomodoro',
  },
  nextUp: {
    title: 'Sigue con',
    action: 'Ir a la siguiente clase',
    locked: 'Todavía no la tienes. Ahí puedes comprarla',
    lastTitle: 'Llegaste a la última clase de este curso',
    lastBody: 'Repasa tus tarjetas unos minutos al día para que lo aprendido se quede contigo.',
    review: 'Repasar mis tarjetas',
  },
  syllabusSummary: (watched: number, total: number) =>
    `${watched.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')} clases vistas`,
  syllabusSummaryLabel: (watched: number, total: number) =>
    `Avance del curso, ${watched.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')} clases vistas`,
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
        count === 1
          ? 'Tu tarjeta de esta clase'
          : `Tus ${count.toLocaleString('es-MX')} tarjetas de esta clase`,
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
      count === 1
        ? '1 tarjeta de esta clase'
        : `${count.toLocaleString('es-MX')} tarjetas de esta clase`,
    empty: 'Todavía no tienes tarjetas de esta clase. Crea la primera arriba.',
    loading: 'Cargando tus tarjetas',
    goToMoment: (clock: string, preview: string) => `Ir al minuto ${clock}, ${preview}`,
    review: 'Repasar este mazo',
    editAll: 'Editar todo',
  },
  // La pestaña Transcripción, tras la bandera lessonTranscript (docs/TRANSCRIPCION.md)
  transcript: {
    loading: 'Cargando la transcripción',
    uncorrected: 'Transcripción automática sin corregir',
    uncorrectedHint: 'Puede traer errores. Compárala con el video antes de estudiar con ella.',
    none: 'Esta clase todavía no tiene transcripción',
    noneHint: 'Cuando el instructor la publique aparecerá aquí, con cada frase en su minuto.',
    noAccessTitle: 'La transcripción se abre con la clase',
    noAccessBody: 'Cuando tengas acceso a esta clase podrás leer su transcripción.',
    deviceTitle: 'Tu cuenta está abierta en otro dispositivo',
    deviceBody: 'Vuelve a entrar en este dispositivo para leer la transcripción.',
    failedTitle: 'No pudimos cargar la transcripción',
    failedBody: 'Revisa tu conexión e intenta de nuevo.',
    searchLabel: 'Buscar en la transcripción',
    searchHint: 'Escribe al menos dos letras. No importan los acentos.',
    results: (count: number) =>
      count === 1 ? '1 frase encontrada' : `${count.toLocaleString('es-MX')} frases encontradas`,
    noResults: 'No encontramos eso en la transcripción.',
    clearSearch: 'Borrar la búsqueda',
    listLabel: 'Frases de la transcripción',
    howTo:
      'Toca una frase para ir a ese minuto y mandarla a tarjeta o a apuntes. También puedes seleccionar parte del texto.',
    goTo: (clock: string) => `Ir al minuto ${clock}`,
    nowPlaying: 'suena ahora',
    follow: 'Ir a lo que suena',
    toCard: 'A tarjeta',
    toNotes: 'A apuntes',
    toCardFor: (clock: string) => `Mandar la frase del minuto ${clock} a una tarjeta`,
    toNotesFor: (clock: string) => `Mandar la frase del minuto ${clock} a tus apuntes`,
    selectionTitle: 'Lo que seleccionaste',
    selectionCard: 'Selección a tarjeta',
    selectionNotes: 'Selección a apuntes',
    noteSaved: (clock: string) => `Agregado a tus apuntes en el minuto ${clock}`,
    noteFailed: 'No pudimos agregarlo a tus apuntes. Intenta de nuevo.',
    toolsLocked: 'Para mandar frases a tarjetas o a apuntes necesitas un curso activo.',
    card: {
      title: 'Tarjeta desde la transcripción',
      hint: 'El texto de la clase va como respuesta. Escribe la pregunta al frente, o cámbiala a hueco.',
      save: 'Guardar tarjeta',
      saving: 'Guardando',
      cancel: 'Cancelar',
      saved: (clock: string) => `Tarjeta guardada en el minuto ${clock}`,
      failed: 'No pudimos guardar la tarjeta. Intenta de nuevo.',
    },
  },
} as const;
