// Textos del Inicio del alumno de pregrado (replanteo del 10 de diciembre de 2026). Registrado en es-MX.ts bajo
// t.lanes.homeStudent. Español de México con trato de tú. Nada promete calificaciones ni resultados de examen
const plural = (n: number, one: string, many: string) =>
  n === 1 ? `1 ${one}` : `${n.toLocaleString('es-MX')} ${many}`;

export const homeStudentLaneText = {
  loading: 'Cargando esta sección',
  retry: 'Volver a cargar',
  continue: {
    title: 'Continuar',
    heading: 'Sigue donde te quedaste',
    cta: 'Continuar clase',
    after: 'Después sigue',
    blockChip: (seen: number, total: number) =>
      `${seen.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')} clases de la unidad`,
    ctaFor: (title: string) => `Continuar la clase ${title}`,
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
  indicators: {
    title: 'Tu semana de un vistazo',
    days: 'Días de estudio',
    daysValue: (n: number) => `${n.toLocaleString('es-MX')} de 7`,
    daysToday: 'Hoy ya estudiaste. Así se fija',
    daysPending: 'Unos minutos hoy cuentan',
    focus: 'Estudio esta semana',
    focusValue: (minutes: number) =>
      minutes < 60
        ? `${minutes.toLocaleString('es-MX')} min`
        : `${Math.floor(minutes / 60).toLocaleString('es-MX')} h ${String(minutes % 60).padStart(2, '0')} min`,
    focusHint: 'Repasos y Pomodoro desde el lunes',
    // Los minutos son de repasos y Pomodoro. Las clases y los cuestionarios de la semana se cuentan aparte, porque de
    // ellos no se sabe cuántos minutos fueron (hallazgo B24). Sin ninguno de los dos va focusHint
    focusHintWith: (lessons: number, quizzes: number) => {
      const extras = [
        lessons > 0 ? plural(lessons, 'clase', 'clases') : null,
        quizzes > 0 ? plural(quizzes, 'cuestionario', 'cuestionarios') : null,
      ].filter((part): part is string => part !== null);
      return `Repasos y Pomodoro, más ${extras.join(' y ')}`;
    },
    lessons: 'Clases vistas',
    lessonsValue: (seen: number, total: number) =>
      `${seen.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')}`,
    // Cuenta clases terminadas. El anillo de Mis cursos también suma lo que va a medias
    lessonsHint: (percent: number) => `${percent} % de tus clases, ya terminadas`,
    lessonsEmpty: 'Aquí verás tu avance',
    lessonsLabel: (seen: number, total: number) =>
      `${seen.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')} clases vistas`,
    cards: 'Tarjetas al día',
    cardsValue: (upToDate: number, active: number) =>
      active === 0
        ? '0'
        : `${upToDate.toLocaleString('es-MX')} de ${active.toLocaleString('es-MX')}`,
    cardsHint: (due: number) =>
      due === 0
        ? 'Nada vencido, así se retiene'
        : due === 1
          ? '1 vencida, repásala hoy'
          : `${due.toLocaleString('es-MX')} vencidas, repásalas hoy`,
    cardsEmpty: 'Crea tu primera tarjeta en clase',
  },
  focus: {
    title: 'Modo enfoque',
    lead: 'Bloques de estudio con descanso',
  },
  tools: {
    title: 'Tu kit de estudio',
    lead: 'Entiende en la clase, fija con el repaso y llega listo al parcial.',
    review: { name: 'Repaso espaciado', body: 'Tus tarjetas del día, en minutos' },
    outlines: { name: 'Apuntes', body: 'Todo lo que anotaste en clase, en un lugar' },
    exam: { name: 'Simulador de parcial', body: 'Examen cronometrado antes del real' },
    fileCards: { name: 'Tarjetas desde tus archivos', body: 'Sube tu PDF y sal con tarjetas' },
    decks: { name: 'Mis mazos', body: 'Organiza y busca tus tarjetas' },
    calendar: { name: 'Calendario', body: 'Tu constancia, día por día' },
    progress: { name: 'Progreso', body: 'Tu avance y tu carga de repaso' },
  },
  review: {
    title: 'Tu repaso de hoy',
    none: 'Hoy no tienes repasos pendientes',
    noneBody: 'Vas al día. Aprovecha para avanzar con tu siguiente clase.',
    dueWord: (n: number) => (n === 1 ? 'tarjeta toca hoy' : 'tarjetas tocan hoy'),
    dueBody: 'Unos minutos hoy y lo que aprendiste se queda contigo.',
    dueLabel: 'Tarjetas por repasar hoy',
    start: 'Empezar repaso',
    startEmpty: 'Ver mis tarjetas',
    empty: 'Cuando repases o crees tarjetas, aquí verás las que te tocan.',
  },
  year: {
    summary: 'Ver tu año de estudio',
  },
  panels: {
    label: 'Tu estudio',
    next: {
      title: 'Lo que sigue',
      hint: 'Tu siguiente clase, lo que falta de tu curso y tus vencimientos',
      status: (title: string) => `Sigue ${title}`,
    },
    courses: {
      title: 'Mis cursos',
      hint: 'Tu avance en cada curso',
      status: (courses: number, seen: number, total: number) =>
        `${plural(courses, 'curso', 'cursos')}, ${seen.toLocaleString('es-MX')} de ${plural(total, 'clase vista', 'clases vistas')}`,
    },
    recommended: {
      title: 'Recomendados para ti',
      hint: 'Cursos que completan lo que ya estudias',
      status: (n: number) =>
        n === 1
          ? '1 curso que te puede servir'
          : `${n.toLocaleString('es-MX')} cursos que te pueden servir`,
    },
    year: {
      title: 'Tu año de estudio',
      hint: 'Tu constancia, día por día',
    },
  },
  toolsLabel: 'Herramientas',
  // El renglón de «vence pronto» arriba del Inicio, cuando faltan 30 días o menos (auditoría del 17 de diciembre de 2026)
  expiryNote: {
    more: (others: number) =>
      others === 1
        ? 'Otro curso también vence pronto.'
        : `Otros ${others.toLocaleString('es-MX')} cursos también vencen pronto.`,
    seeCourse: 'Ver el curso',
    seeCourseFor: (title: string) => `Ver el curso ${title}`,
    seeMine: 'Ver en Mis cursos',
  },
  next: {
    title: 'Lo que sigue',
    nextLesson: (title: string) => `Tu siguiente clase es ${title}`,
    nextLessonCta: 'Abrir clase',
    tomorrow: (n: number) =>
      n === 0
        ? 'Mañana no se te suman tarjetas'
        : n === 1
          ? 'Mañana se te suma 1 tarjeta'
          : `Mañana se te suman ${n.toLocaleString('es-MX')} tarjetas`,
    tomorrowTitle: 'Tarjetas de mañana',
    tomorrowUnit: 'tarjetas estudiadas',
    blockRemaining: (remaining: number, title: string) =>
      remaining === 0
        ? `Viste todas las clases de ${title}`
        : `Te ${remaining === 1 ? 'falta 1 clase' : `faltan ${remaining.toLocaleString('es-MX')} clases`} para terminar ${title}`,
    blockCount: (seen: number, total: number) =>
      `${seen.toLocaleString('es-MX')} de ${plural(total, 'clase vista', 'clases vistas')}`,
    blockLabel: (title: string, seen: number, total: number) =>
      `${title}, ${seen.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')} clases vistas`,
    expiring: (title: string, days: number) =>
      days <= 0
        ? `Tu acceso a ${title} vence hoy`
        : `Tu acceso a ${title} vence en ${days === 1 ? '1 día' : `${days.toLocaleString('es-MX')} días`}`,
    // No se promete renovar. El servidor solo deja volver a comprar cuando el acceso ya venció
    expiringBuyAgain: 'Cuando venza puedes comprarlo otra vez',
    expiringCta: 'Ver el curso',
    empty: 'Cuando empieces un curso, aquí verás lo que sigue.',
    errorTitle: 'No pudimos calcular lo que sigue',
    errorBody: 'Revisa tu conexión e intenta de nuevo.',
  },
  courses: {
    title: 'Mis cursos',
    seeAll: 'Ver todos mis cursos',
    progress: (percent: number) => `${percent} % visto`,
    progressLabel: (title: string, percent: number) => `${title}, ${percent} % visto`,
    lessons: (seen: number, total: number) =>
      `${seen.toLocaleString('es-MX')} de ${plural(total, 'clase', 'clases')}`,
    // Con solo una parte del curso, el avance es de lo que compró y no del curso entero
    lessonsOwned: (seen: number, total: number) =>
      `${seen.toLocaleString('es-MX')} de ${plural(total, 'clase comprada', 'clases compradas')}`,
    progressLabelOwned: (title: string, percent: number) =>
      `${title}, ${percent} % visto de lo que compraste`,
    listLabel: 'Tus cursos con su avance',
    emptyTitle: 'Todavía no tienes cursos',
    emptyBody: 'Cuando compres una clase, una unidad o un curso, aparece aquí.',
    emptyCta: 'Ver cursos',
    errorTitle: 'No pudimos cargar tus cursos',
    errorBody: 'Revisa tu conexión e intenta de nuevo.',
    more: (n: number) => `y ${plural(n, 'curso más', 'cursos más')} en Mis cursos`,
  },
  recommended: {
    title: 'Recomendados para ti',
    seeAll: 'Ver todos los cursos',
    listLabel: 'Cursos recomendados',
    emptyTitle: 'Ya tienes todos los cursos disponibles',
    emptyBody: 'Cuando se publique uno nuevo, lo verás aquí.',
    errorTitle: 'No pudimos cargar los cursos recomendados',
    errorBody: 'Revisa tu conexión e intenta de nuevo.',
  },
} as const;
