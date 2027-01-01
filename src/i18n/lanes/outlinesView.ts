// Textos de Apuntes en pregrado, la lista en hojas con sus carpetas, el cajón para crear un apunte y la columna del
// apunte abierto. Los importan solo piezas que cargan por demanda, así no pesan al abrir la app. Lo que Apuntes comparte
// con el ENARM sigue en src/i18n/outlines.ts. Español de México con trato de tú
export const outlinesViewText = {
  searchPlaceholder: 'Buscar en títulos y líneas',
  views: { label: 'Cómo ver tus apuntes', sheets: 'Hojas', list: 'Lista' },
  guide: 'Guía de apuntes',
  newOutline: 'Apunte nuevo',
  sheetsLabel: 'Hojas de tus apuntes',
  resultsLabel: 'Resultados de la búsqueda',
  today: 'Hoy',
  yesterday: 'Ayer',
  noText: 'Todavía sin texto',
  /** Lo que se oye de la pregunta y la respuesta de una línea, que a la vista se separan con una flecha */
  previewJoin: ', ',
  folders: {
    label: 'Carpetas de tus apuntes',
    all: 'Todos los apuntes',
    hint: 'Cada materia que escribes en un apunte arma su carpeta.',
    today: 'Apunte de hoy',
    todayFirst: 'Apunte con la fecha de hoy',
    /** Como se llamaba antes el apunte de hoy. Sirve para encontrar los que ya existen */
    todayOldTitle: (date: string) => `Apunte del ${date}`,
    todayFailed: 'No se pudo abrir el apunte de hoy. Intenta de nuevo.',
    show: (name: string) => `Ver los apuntes de ${name}`,
    hide: (name: string) => `Ocultar los apuntes de ${name}`,
  },
  drawer: {
    options: 'Mazo y plantilla',
    close: 'Cerrar sin crear el apunte',
    subjectHint: 'Es su carpeta. Si la dejas vacía, el apunte queda en Sueltos.',
    cancel: 'Cancelar',
    nothingWritten: 'Escribe la materia o un título.',
  },
  page: {
    trail: 'Dónde está este apunte',
    root: 'Apuntes',
    practice: 'Practicar',
    practiceHint: (deck: string) => `Repasar el mazo ${deck}`,
    more: 'Más opciones del apunte',
    leaveClassMode: 'Salir del modo clase',
    chooseDeck: 'Elegir mazo',
    closeSettings: 'Cerrar mazo y tema',
    /** Resumen de Enlaces. Sin ninguno no dice nada */
    links: (linked: number, mentions: number) =>
      [
        linked === 0 ? '' : linked === 1 ? '1 enlace' : `${linked} enlaces`,
        mentions === 0 ? '' : mentions === 1 ? '1 mención' : `${mentions} menciones`,
      ]
        .filter((part) => part !== '')
        .join(' y '),
    moments: (n: number) => (n === 1 ? '1 minuto' : `${n} minutos`),
  },
} as const;
