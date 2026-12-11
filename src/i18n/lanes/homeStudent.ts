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
    ctaFor: (title: string) => `Continuar la clase ${title}`,
    progress: (percent: number) => `Visto ${percent} %`,
    progressLabel: (title: string, percent: number) => `${title}, visto ${percent} %`,
    notStarted: 'Todavía no la empiezas',
    emptyTitle: 'Aún no tienes cursos',
    emptyBody: 'Elige un curso del catálogo y aquí te esperará tu siguiente clase.',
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
  review: {
    title: 'Tu repaso de hoy',
    none: 'Hoy no tienes repasos pendientes',
    dueWord: (n: number) => (n === 1 ? 'tarjeta toca hoy' : 'tarjetas tocan hoy'),
    dueLabel: 'Tarjetas por repasar hoy',
    start: 'Empezar repaso',
    startEmpty: 'Ver mis tarjetas',
    empty: 'Cuando repases o crees tarjetas, aquí verás las que te tocan.',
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
    expiringCta: 'Renovar',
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
    listLabel: 'Tus cursos con su avance',
    emptyTitle: 'Todavía no tienes cursos',
    emptyBody: 'Cuando compres una clase, un bloque o una materia, aparece aquí.',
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
