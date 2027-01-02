// Textos del Inicio del alumno de pregrado, de la maqueta de interiores aprobada en enero de 2027. Registrado en es-MX.ts
// bajo t.lanes.homeStudent. Español de México con trato de tú. Nada promete calificaciones ni resultados de examen
const plural = (n: number, one: string, many: string) =>
  n === 1 ? `1 ${one}` : `${n.toLocaleString('es-MX')} ${many}`;

/** Para seguir una frase con un título, parcial de Bioquímica */
const inline = (title: string): string =>
  `${title.charAt(0).toLocaleLowerCase('es-MX')}${title.slice(1)}`;

export const homeStudentLaneText = {
  loading: 'Cargando esta sección',
  retry: 'Volver a cargar',
  today: {
    label: 'Tu día',
    exam: (days: number, title: string) =>
      days === 0
        ? `Hoy es tu ${inline(title)}`
        : days === 1
          ? `Mañana es tu ${inline(title)}`
          : `Faltan ${days.toLocaleString('es-MX')} días para tu ${inline(title)}`,
    /** Con el título que le puso el alumno, que no siempre se puede seguir en la misma frase */
    namedExam: (days: number, title: string) =>
      `${
        days === 0
          ? 'Hoy es tu examen'
          : days === 1
            ? 'Mañana es tu examen'
            : `Faltan ${days.toLocaleString('es-MX')} días para tu examen`
      }, ${title}`,
    examCta: 'Calendario',
    stats: 'Lo que llevas',
    // Son sumas desde que empezó, y van junto a la fecha de hoy, así que lo dicen
    streak: (n: number) => (n === 1 ? 'día seguido de estudio' : 'días seguidos de estudio'),
    cards: (n: number) => (n === 1 ? 'tarjeta repasada en total' : 'tarjetas repasadas en total'),
    minutes: (n: number) =>
      n === 1 ? 'minuto de repaso y Pomodoro en total' : 'minutos de repaso y Pomodoro en total',
  },
  classes: {
    title: 'Sigue donde te quedaste',
    cta: 'Continuar clase',
    /** La clase que toca y que todavía no abre */
    freshTitle: 'Tu siguiente clase',
    freshCta: 'Empezar clase',
    after: 'Después sigue',
    minutes: (n: number) => `${n.toLocaleString('es-MX')} min`,
    progress: (percent: number) => `Visto ${percent} %`,
    progressLabel: (title: string, percent: number) => `${title}, visto ${percent} %`,
    notStarted: 'Todavía no la empiezas',
    emptyTitle: 'No tienes cursos activos',
    emptyBody:
      'Elige un curso del catálogo y aquí te esperará tu siguiente clase. Si el tuyo venció, lo encuentras en Mis cursos.',
    emptyCta: 'Ver cursos',
    /** Sin cursos todavía, pero con una ficha o una transferencia por pagar */
    pendingPayment: 'Tienes un pago en espera. Tu acceso se activa solo cuando llega.',
    pendingCta: 'Ver Mis compras',
    /** Lo mismo para quien da cursos y no ha comprado ninguno */
    teacherTitle: 'Los cursos que das están en tu panel',
    teacherBody: 'Aquí solo salen los cursos que compras para estudiar.',
    teacherCta: 'Ir a tu panel',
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
  /** Lo que ya puede hacer quien todavía no tiene cursos */
  meanwhile: {
    title: 'Mientras tanto',
    cards: 'Crear tus tarjetas',
    outlines: 'Escribir un apunte',
    dates: 'Agregar la fecha de tu examen',
  },
  study: {
    title: 'Tu repaso de hoy',
    review: {
      none: 'Hoy no tienes repasos pendientes',
      noCards: 'Crea tu primera tarjeta y aquí verás cuántas te tocan cada día.',
      due: (n: number) => (n === 1 ? 'tarjeta te toca hoy' : 'tarjetas te tocan hoy'),
      start: 'Repasar',
      /** Sigue a Repasar en el botón. En el teléfono solo lo oye el lector de pantalla */
      count: (n: number) => plural(n, 'tarjeta', 'tarjetas'),
      time: (minutes: string, basis: string) => `${minutes}, ${basis}`,
    },
    decks: {
      line: (cards: number, decks: number) =>
        decks === 0
          ? 'Todavía no tienes mazos'
          : `${plural(cards, 'tarjeta', 'tarjetas')} en ${plural(decks, 'mazo', 'mazos')}`,
      cta: 'Ver mis mazos',
    },
    outlines: {
      // Cada apunte es de un tema. Sin materia puesta no se cuentan asignaturas
      line: (outlines: number, subjects: number) =>
        outlines === 0
          ? 'Todavía no tienes apuntes'
          : subjects === 0
            ? plural(outlines, 'tema', 'temas')
            : `${plural(outlines, 'tema', 'temas')} de ${plural(subjects, 'asignatura', 'asignaturas')}`,
      cta: 'Abrir mis apuntes',
      ctaFirst: 'Tomar apuntes',
    },
  },
  courses: {
    title: 'Tus cursos',
    seeAll: 'Ver todos tus cursos',
    /** El avance cuenta solo las clases que tiene, no las del curso entero */
    scope: 'visto de lo comprado',
    ring: (title: string, percent: number) => `${title}, ${percent} % visto de lo comprado`,
    next: (lesson: string) => `Sigue ${lesson}`,
  },
  focus: {
    title: 'Modo enfoque',
    line: (focus: number, rest: number) => `${focus} min de enfoque y ${rest} de descanso.`,
    start: 'Activar',
  },
  event: {
    label: 'Próximo evento',
    seeCalendar: 'Ver en el calendario',
  },
  dates: {
    title: 'Lo que sigue',
    seeAll: 'Abrir calendario',
    listLabel: 'Tus próximas fechas',
    peak: (day: string) => `Tu día más cargado de repasos es el ${day}`,
    peakTitle: 'Tu día más cargado de repasos',
    peakLine: (n: number) => plural(n, 'repaso ya programado', 'repasos ya programados'),
    // Solo lo que ya tiene fecha, sin suponer respuestas. Lo que se proyecta vive en Calendario y en Cómo vas
    reviews: 'Repasos ya programados',
    live: (weekday: string, time: string) => `En vivo, ${weekday} ${time} h`,
    liveTitle: (course: string) => `Sesión en vivo de ${course}`,
    liveLine: (time: string, instructor: string) => `${time} h con ${instructor}`,
    week: (from: string, to: string) => `${from} al ${to}`,
    later: 'Más adelante',
    laterRow: (day: string, title: string) => `${title}, ${day}`,
    expiry: (course: string) => `Vence tu acceso a ${course}`,
    expiryShort: (course: string) => `Fin de acceso a ${course}`,
    expiryBar: (day: string) => `Vence ${day}`,
    expiryOn: (day: string) => `el ${day}.`,
    days: (n: number) => (n === 0 ? 'Es hoy' : n === 1 ? 'Falta 1 día' : `Faltan ${n} días`),
    /** El cuadro de la fecha lleva el mes, así que el día de la semana abre el renglón. Sábado, faltan 9 días */
    withWeekday: (weekday: string, line: string) =>
      `${weekday.charAt(0).toLocaleUpperCase('es-MX')}${weekday.slice(1)}, ${inline(line)}`,
    /** Dentro de la línea, después del día. Viernes 22, faltan 9 días */
    dayAndLeft: (day: string, n: number) =>
      `${day}, ${n === 0 ? 'es hoy' : n === 1 ? 'falta 1 día' : `faltan ${n} días`}`,
    /** Con su hora al final. Sábado, falta 1 día, 11 a. m. a 1 p. m. */
    withTime: (line: string, time: string | null) => (time === null ? line : `${line}, ${time}`),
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
} as const;
