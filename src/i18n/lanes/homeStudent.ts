// Textos del Inicio del alumno de pregrado, de la lámina 9 del 28 de diciembre de 2026. Registrado en es-MX.ts bajo
// t.lanes.homeStudent. Español de México con trato de tú. Nada promete calificaciones ni resultados de examen
const plural = (n: number, one: string, many: string) =>
  n === 1 ? `1 ${one}` : `${n.toLocaleString('es-MX')} ${many}`;

export const homeStudentLaneText = {
  loading: 'Cargando esta sección',
  retry: 'Volver a cargar',
  classes: {
    title: 'Tus clases',
    seeAll: 'Ver todos tus cursos',
    cta: 'Continuar clase',
    after: 'Después sigue',
    progress: (percent: number) => `Visto ${percent} %`,
    progressLabel: (title: string, percent: number) => `${title}, visto ${percent} %`,
    notStarted: 'Todavía no la empiezas',
    emptyTitle: 'No tienes cursos activos',
    emptyBody:
      'Elige un curso del catálogo y aquí te esperará tu siguiente clase. Si el tuyo venció, lo encuentras en Mis cursos.',
    emptyCta: 'Ver cursos',
    doneTitle: 'Terminaste todas tus clases',
    doneBody: 'Puedes repasarlas o sumar otro curso.',
    doneCta: 'Ver cursos',
    errorTitle: 'No pudimos cargar tu última clase',
    errorBody: 'Revisa tu conexión e intenta de nuevo.',
    deviceTitle: 'Tu cuenta está activa en otro dispositivo',
    deviceBody:
      'Para ver tus clases aquí, cambia la cuenta a este dispositivo desde Configuración.',
    deviceCta: 'Ir a Dispositivos',
  },
  study: {
    title: 'Tu estudio',
    review: {
      title: 'Tus tarjetas',
      none: 'Hoy no tienes repasos pendientes',
      due: (n: number) =>
        `Hoy te ${n === 1 ? 'toca' : 'tocan'} ${plural(n, 'tarjeta', 'tarjetas')}`,
      start: 'Repasar',
    },
    decks: {
      title: 'Tus mazos',
      line: (cards: number, decks: number) =>
        decks === 0
          ? 'Todavía no tienes mazos'
          : `${plural(cards, 'tarjeta', 'tarjetas')} · ${plural(decks, 'mazo', 'mazos')}`,
      cta: 'Ver mis mazos',
    },
    outlines: {
      title: 'Tus apuntes',
      // Cada apunte es de un tema. Sin materia puesta no se cuentan asignaturas
      line: (outlines: number, subjects: number) =>
        outlines === 0
          ? 'Todavía no tienes apuntes'
          : subjects === 0
            ? plural(outlines, 'tema', 'temas')
            : `${plural(outlines, 'tema', 'temas')} · ${plural(subjects, 'asignatura', 'asignaturas')}`,
      cta: 'Tomar apuntes',
    },
  },
  focus: {
    title: 'Modo enfoque',
    line: (focus: number, rest: number) => `${focus} min de enfoque y ${rest} de descanso.`,
    start: 'Activar',
  },
  dates: {
    title: 'Tus fechas importantes',
    seeAll: 'Ver tu calendario',
    listLabel: 'Tus próximas fechas',
    expiry: (course: string) => `Vence tu acceso a ${course}`,
    days: (n: number) => (n === 0 ? 'Es hoy' : n === 1 ? 'Falta 1 día' : `Faltan ${n} días`),
    // No se promete renovar. El servidor solo deja volver a comprar cuando el acceso ya venció
    buyAgain: 'Cuando venza puedes comprarlo otra vez.',
    seeCourse: 'Ver el curso',
    seeCourseFor: (title: string) => `Ver el curso ${title}`,
    empty: 'Anota tus parciales y ordinarios en tu calendario y aquí los tendrás a la vista.',
    /** Mientras el alumno no puede anotar fechas */
    emptyExpiry: 'Aquí verás el día en que vence cada uno de tus cursos.',
    failed: 'No pudimos cargar las fechas de tu calendario.',
    coursesFailed: 'No pudimos cargar tus cursos, así que aquí faltan sus fechas de vencimiento.',
  },
  constancy: {
    title: 'Tu constancia',
    /** El nombre del mapa para el lector de pantalla. Son los últimos seis meses */
    map: 'Tu actividad de los últimos seis meses',
  },
} as const;
