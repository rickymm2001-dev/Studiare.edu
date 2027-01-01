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
    /** Lámina 11. La carpeta de dudas para el instructor */
    doubts: 'Mis dudas',
    /** En el teléfono los materiales de la clase son una pestaña más */
    materials: 'Materiales',
  },
  panelLoading: 'Cargando',
  /** Arriba del título. En qué clase del curso vas */
  eyebrow: (position: number, total: number, course: string) =>
    `Clase ${position.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')} · ${course}`,
  pomodoroChip: {
    label: (time: string, phase: string, running: boolean) =>
      running
        ? `Pausar Pomodoro, ${time} restantes de ${phase}`
        : `Iniciar Pomodoro de ${phase}, ${time}`,
    reset: 'Reiniciar Pomodoro',
  },
  /** La marca de clase vista que pone el alumno. Va aparte de lo que reprodujo */
  seenMark: {
    mark: 'Marcar como vista',
    unmark: 'Desmarcar como vista',
    /** Lo que se ve en el teléfono. El nombre completo lo lee el lector de pantalla */
    markShort: 'Marcar vista',
    unmarkShort: 'Vista',
    markHint: 'Da la clase por terminada en tu temario, aunque no hayas visto todo el video.',
    unmarkHint: 'Quita tu marca. Lo que ya viste del video se conserva.',
    /** En el temario, junto a una clase que marcaste */
    badge: 'Vista',
    errorFailed: 'No pudimos guardar tu marca. Revisa tu conexión e intenta de nuevo.',
    errorUnavailable: 'Las marcas todavía no están disponibles. Intenta más tarde.',
    errorNoAccess: 'Ya no tienes acceso a esta clase, así que no se puede marcar.',
    errorStaff: 'Las cuentas del equipo no guardan marcas de clase vista.',
    errorDevice: 'Tu cuenta está activa en otro dispositivo. Actívala aquí para marcar la clase.',
    errorSession: 'Tu sesión terminó. Vuelve a entrar para marcar la clase.',
  },
  /** La flecha del encabezado, con palabras. El nombre del enlace lleva además el de la clase */
  nextLesson: 'Siguiente clase',
  /** Lo mismo en el teléfono, donde va en un renglón con los demás botones */
  nextLessonShort: 'Siguiente',
  /** Lo que se ofrece al marcar como vista la última clase de la unidad */
  afterUnit: {
    nextUnit: 'Siguiente unidad',
    nextUnitName: (unit: string) => `Siguiente unidad ${unit}`,
    review: 'Repasar tarjetas',
    /** Lo anuncia el lector de pantalla, porque el botón aparece junto al que se acaba de pulsar */
    announceUnit: (unit: string) => `Ya puedes seguir con la unidad ${unit}.`,
    announceReview: 'Ya puedes repasar tus tarjetas.',
  },
  /** Al pie del temario. Lleva a Repasar con todos los mazos */
  reviewCards: 'Repasar todos tus mazos',
  // El temario de la clase trae las clases de su unidad, no las de todo el curso, y así lo dice. Con eso la última
  // clase de una unidad no se lee como el fin del curso
  syllabusSummary: (watched: number, total: number) =>
    `${watched.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')} clases vistas de esta unidad`,
  syllabusSummaryLabel: (watched: number, total: number) =>
    `Avance de la unidad, ${watched.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')} clases vistas`,
  syllabus: {
    title: 'Temario de la unidad',
    /** Debajo de las clases, cuando el curso tiene otra unidad después. Abre su primera clase abierta */
    nextUnit: (unit: string) => `Siguiente unidad, ${unit}`,
    /** Lo mismo cuando el alumno no tiene ninguna clase de esa unidad. Lleva a la ficha del curso */
    nextUnitInCourse: (unit: string) => `Ver la siguiente unidad en el curso, ${unit}`,
    listLabel: (course: string) => `Clases de ${course}`,
    hereBadge: 'Estás aquí',
    watched: (percent: number) => `Visto ${percent} %`,
    lockedBadge: 'Sin acceso',
    /** Lo que lee el lector de pantalla de cada clase */
    entryLabel: (title: string, status: string) => (status ? `${title}, ${status}` : title),
    here: 'estás aquí',
    locked: 'sin acceso',
    empty: 'Esta unidad todavía no tiene clases publicadas.',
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
    merged: 'Tus apuntes también cambiaron en otro lugar. Guardamos las dos versiones.',
    showMerged: 'Ver todo',
    retry: 'Volver a intentar',
    // Lámina 11. Guardar duda toma la línea donde escribes y la deja en Mis dudas, con el minuto si el video lo da
    saveDoubt: 'Guardar duda',
    saveDoubtHint:
      'Guarda la línea donde escribes en Mis dudas, con el minuto del video, para mandarla después a tu instructor.',
    doubtSaved: 'Duda guardada',
    doubtSavedAt: (clock: string) => `Duda guardada, minuto ${clock}`,
    // Lo que sigue al aviso. Con WhatsApp del instructor dice el paso que falta, porque guardar no es mandar
    doubtSendHint: 'Mándala con el botón verde.',
    doubtKeptHint: 'Está en Mis dudas.',
    pendingBadge: (count: number) => (count > 9 ? '9+' : String(count)),
    doubtRepeated: 'Esa duda ya está en Mis dudas.',
    doubtNoLine: 'Escribe tu duda en una línea y quédate en ella para guardarla.',
    doubtFailed: 'No pudimos guardar la duda. Intenta de nuevo.',
    createCard: 'Tarjeta',
    sendDoubts: 'Mandar mis dudas a mi instructor por WhatsApp',
    sendFailed: 'No pudimos abrir WhatsApp con tu instructor. Intenta más tarde.',
    // La ayuda de las marcas. Ricardo anotó que la leyenda sola no se entendía
    marksHelp: {
      intro:
        'Lo más fácil es el botón Tarjeta. También puedes escribir una marca en la línea y esa línea se vuelve tarjeta. Tus tarjetas quedan en la pestaña Tarjetas.',
      // Las primeras cuatro marcas hacen tarjetas. Las dos últimas solo ordenan los apuntes
      cardsTitle: 'Marcas que hacen tarjeta',
      notesTitle: 'Para ordenar tus apuntes',
      cardRows: 4,
      rows: [
        {
          mark: '>>',
          what: 'Pregunta y respuesta',
          example: 'Unidad funcional del riñón >> Nefrona',
          result: 'Te pregunta lo de la izquierda y contestas lo de la derecha.',
        },
        {
          mark: '::',
          what: 'En los dos sentidos',
          example: 'Hola :: Hello',
          result: 'Dos tarjetas, una para cada lado.',
        },
        {
          mark: '{{ }}',
          what: 'Con hueco',
          example: 'La unidad funcional del riñón es la {{nefrona}}',
          result: 'Esconde lo que va entre llaves.',
        },
        {
          mark: '>>>',
          what: 'Respuesta abajo',
          example: 'Pasos del método >>>',
          result: 'La respuesta son las líneas con sangría que escribas debajo.',
        },
        {
          mark: '#',
          what: 'Etiqueta',
          example: '#parcial1',
          result: 'Para encontrar después todas las líneas de ese tema.',
        },
        {
          mark: '[[ ]]',
          what: 'Enlace',
          example: '[[Otro apunte]]',
          result: 'Te lleva a ese apunte.',
        },
      ],
    },
    goToMoment: (clock: string) => `Ir al minuto ${clock}`,
    /** Con varias partes dice cuál */
    part: (part: number, clock: string) => `Parte ${part}, ${clock}`,
  },
  doubts: {
    title: 'Mis dudas',
    intro:
      'Junta aquí lo que no te quedó claro y mándalo todo junto a tu instructor. Para guardar una, escríbela en tus apuntes y toca Duda.',
    empty: 'Todavía no guardas dudas de este curso.',
    localNote: 'Tus dudas se guardan solo en este dispositivo. No las verás en otro.',
    thisLesson: 'De esta clase',
    lessonLabel: (lesson: string) => `De la clase ${lesson}`,
    pendingCount: (count: number) =>
      count === 1 ? '1 duda por mandar' : `${count} dudas por mandar`,
    send: 'Mandar por WhatsApp',
    sendAll: (count: number) =>
      count === 1 ? 'Mandar mi duda por WhatsApp' : `Mandar mis ${count} dudas por WhatsApp`,
    sendNone: 'Escribir a mi instructor por WhatsApp',
    noSupport:
      'Este curso todavía no tiene WhatsApp con el instructor. Tus dudas se quedan guardadas aquí.',
    // Mientras se pregunta y cuando no se pudo preguntar. Antes las dos se leían como que el curso no tenía WhatsApp
    supportLoading: 'Buscando el WhatsApp de tu instructor.',
    supportError:
      'No pudimos comprobar si este curso tiene WhatsApp con el instructor. Tus dudas se quedan guardadas aquí.',
    supportRetry: 'Reintentar',
    sent: 'Enviada',
    // Abrir WhatsApp ya la marca como enviada, aunque el mensaje no se haya mandado
    markPending: 'Marcar como pendiente',
    markPendingLabel: (text: string) => `Marcar como pendiente la duda ${text}`,
    remove: 'Quitar',
    removeLabel: (text: string) => `Quitar la duda ${text}`,
    minute: (clock: string) => `Minuto ${clock}`,
    message: (args: {
      instructor: string;
      subject: string;
      groups: readonly {
        lesson: string;
        doubts: readonly { text: string; clock: string | null }[];
      }[];
    }) => {
      const total = args.groups.reduce((sum, group) => sum + group.doubts.length, 0);
      const head = `Hola ${args.instructor}, soy alumno de ${args.subject} en Studiare. ${
        total === 1 ? 'Tengo esta duda' : `Tengo estas ${String(total)} dudas`
      }.`;
      const body = args.groups
        .map(
          (group) =>
            `Clase «${group.lesson}»\n${group.doubts
              .map(
                (doubt, index) =>
                  `${String(index + 1)}. ${doubt.text}${doubt.clock ? ` (minuto ${doubt.clock})` : ''}`,
              )
              .join('\n')}`,
        )
        .join('\n\n');
      return `${head}\n\n${body}`;
    },
  },
  cards: {
    quickTitle: 'Tarjeta rápida',
    save: 'Guardar tarjeta',
    saving: 'Guardando',
    withMoment: 'Con el minuto actual',
    withMomentUnavailable:
      'Este video no avisa en qué minuto va, así que la tarjeta se guarda sin minuto.',
    saved: 'Tarjeta guardada',
    savedAt: (clock: string) => `Tarjeta guardada en el minuto ${clock}`,
    saveFailed: 'No pudimos guardar la tarjeta. Intenta de nuevo.',
    /** Las mismas que dice Practicar. Las suspendidas no salen al practicar y se dicen aparte */
    listTitle: (count: number, suspended = 0) => {
      const away = `${suspended.toLocaleString('es-MX')} ${suspended === 1 ? 'suspendida' : 'suspendidas'}`;
      if (count === 0 && suspended > 0) {
        return suspended === 1
          ? '1 tarjeta suspendida de esta clase'
          : `${suspended.toLocaleString('es-MX')} tarjetas suspendidas de esta clase`;
      }
      const ready =
        count === 1
          ? '1 tarjeta de esta clase'
          : `${count.toLocaleString('es-MX')} tarjetas de esta clase`;
      return suspended > 0 ? `${ready} y ${away}` : ready;
    },
    /** Lo que da un renglón de la lista. Vacío si da una sola, que es lo común */
    given: (count: number, suspended: number) => {
      const total = count + suspended;
      if (suspended === 0) {
        if (total < 2) return '';
        return total === 2 ? 'Dos tarjetas' : `${total.toLocaleString('es-MX')} tarjetas`;
      }
      if (count === 0) return total === 1 ? 'Suspendida' : 'Suspendidas';
      return `${total.toLocaleString('es-MX')} tarjetas, ${suspended.toLocaleString('es-MX')} ${suspended === 1 ? 'suspendida' : 'suspendidas'}`;
    },
    empty:
      'Todavía no tienes tarjetas de esta clase. La primera que guardes queda en su mazo y aparece en Repasar.',
    loading: 'Cargando tus tarjetas',
    goToMoment: (clock: string, preview: string) => `Ir al minuto ${clock}, ${preview}`,
    review: 'Repasar las de esta clase',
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
