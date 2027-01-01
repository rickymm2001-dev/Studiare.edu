// Textos de los apuntes por minuto, de practicar en el panel y de los atajos de la clase (D3). Los importan solo las
// piezas de la clase, así no entran al JavaScript inicial. Lo que la clase ya decía sigue en lesson.ts
const count = (n: number) => n.toLocaleString('es-MX');

export const lessonStudyPanelText = {
  view: {
    label: 'Cómo ver tus apuntes',
    timeline: 'Por minuto',
    outline: 'Esquema',
  },

  timeline: {
    listLabel: 'Notas de la clase',
    emptyTitle: 'Todavía no hay notas de esta clase',
    empty:
      'Escribe la primera aquí abajo. Se guarda con el minuto del video y al tocarla regresas a él.',
    emptyNoClock: 'Escribe la primera aquí abajo.',
    noMoment: 'Sin minuto',
    doubt: 'Duda',
    /** Nombre del botón de tres puntos. Lleva el principio de la nota para no repetirse */
    options: (preview: string) => `Opciones de la nota ${preview}`,
    cardType: 'Tipo de tarjeta',
    edit: 'Editar la nota',
    remove: 'Borrar la nota',
    editLabel: 'Texto de la nota',
    removed: 'Borraste la nota',
    undo: 'Deshacer',
    /** La marca que une la pregunta con la respuesta, para quien no ve la flecha */
    answerIs: 'respuesta',
    /** Lo mismo cuando la respuesta son las líneas de abajo */
    answerBelow: 'la respuesta va abajo',
    /** Cuando la tarjeta también se pregunta al revés */
    bothWays: 'en los dos sentidos',
  },

  composer: {
    label: 'Escribe una nota',
    hint: 'Enter la guarda con el minuto del video. Con algo escrito, Tab la mete en la nota anterior.',
    hintNoClock:
      'Enter la guarda. Con algo escrito, Tab la mete en la nota anterior. Todavía no sabemos en qué minuto va el video.',
    add: 'Agregar nota',
    card: 'Tarjeta',
    doubt: 'Duda',
    minute: 'Minuto',
    /** Lo que sale al pasar el puntero. Qué hace y su atajo */
    cardTitle: 'Vuelve tarjeta lo que escribes, Ctrl Enter',
    doubtTitle: 'Guarda la duda, Alt Enter',
    minuteTitle: 'Guarda el minuto, Ctrl Mayús Enter',
    more: 'Más herramientas',
    indent: 'Meter un nivel',
    outdent: 'Sacar un nivel',
    tag: 'Etiqueta',
    link: 'Enlace a otro apunte',
    undo: 'Deshacer',
    redo: 'Rehacer',
    under: (note: string) => `Se guarda dentro de ${note}`,
    /** Al sacarla con el teclado */
    onItsOwn: 'Se guarda aparte, en el primer nivel.',
    emptyNote: 'Escribe algo y presiona Enter.',
    emptyCard: 'Escribe la pregunta y toca Tarjeta otra vez.',
    emptyDoubt: 'Escribe tu duda y toca Duda otra vez.',
    writeAnswer: 'Escribe la respuesta y presiona Enter.',
    writeQuestion: 'Falta la pregunta antes de la marca.',
    writeHole: 'Escribe entre las llaves lo que se esconde y presiona Enter.',
    writeBelow: 'Escribe la respuesta y presiona Enter. Queda debajo de la pregunta.',
    nowhereToNest: 'Primero guarda una nota para meter otra dentro.',
    bookmark: 'Volver a este minuto',
    noClock: 'Todavía no sabemos en qué minuto va el video.',
    minuteSet: (clock: string) => `Minuto ${clock}`,
    minuteNoLine: 'Ponte en una línea escrita para guardarle el minuto.',
    minuteFailed: 'No pudimos guardar el minuto. Intenta de nuevo.',
  },

  help: {
    open: 'Marcas y atajos',
    marksTitle: 'Marcas',
    shortcutsTitle: 'Atajos',
    guide: 'Ver la guía completa',
    guideItem: 'Guía de marcas',
    newTab: 'se abre en otra pestaña',
    /** Las teclas van cada una en su recuadro */
    shortcuts: [
      { keys: ['Ctrl', 'Espacio'], what: 'Pausar o seguir' },
      // Con su nombre, porque los signos solos casi no se ven
      { keys: ['Ctrl', 'Coma'], what: 'Regresar 10 segundos' },
      { keys: ['Ctrl', 'Punto'], what: 'Adelantar 10 segundos' },
      { keys: ['Ctrl', 'Enter'], what: 'Hacer tarjeta' },
      { keys: ['Alt', 'Enter'], what: 'Guardar duda' },
      { keys: ['Ctrl', 'Mayús', 'Enter'], what: 'Guardar el minuto' },
      { keys: ['Tab'], what: 'Meter un nivel' },
      { keys: ['Mayús', 'Tab'], what: 'Sacar un nivel' },
    ],
  },

  practice: {
    openCount: (n: number) => `Practicar ${count(n)}`,
    openLabel: (n: number) =>
      n === 1
        ? 'Practicar 1 tarjeta de esta clase'
        : `Practicar ${count(n)} tarjetas de esta clase`,
    title: 'Practicar las tarjetas de esta clase',
    close: 'Dejar de practicar',
    loading: 'Preparando tus tarjetas',
    none: 'Ya no hay tarjetas de esta clase para practicar',
    noneBody: 'Las que escribas en tus apuntes o en Tarjetas aparecen aquí.',
    /** El avance, junto a la barra */
    step: (n: number, of: number) => `${count(n)} de ${count(of)}`,
    done: (n: number) => (n === 1 ? 'Practicaste 1 tarjeta' : `Practicaste ${count(n)} tarjetas`),
    backToNotes: 'Volver a los apuntes',
    backToCards: 'Volver a las tarjetas',
  },
} as const;
