// Textos de Mis cursos y de Mis calificaciones que solo usan esas pantallas. Viven aparte de content.ts porque ese archivo
// entra en el JavaScript inicial, y estos componentes cargan por demanda. No se importa desde es-MX.ts
export const myCoursesText = {
  /** El menú junto a las pestañas */
  moreOptions: 'Más opciones de Mis cursos',
  /** Sin cursos vigentes, para quien da cursos. Lo suyo está en su panel y la tienda queda de segunda */
  teacher: {
    title: 'Los cursos que das están en tu panel',
    body: 'Aquí solo salen los cursos que compras para estudiar.',
    toPanel: 'Ir a tu panel',
  },
  card: {
    goingOn: 'Vas en',
    upNext: 'Sigue',
    allSeen: 'Ya viste todas tus clases de este curso.',
    /** Sigue al nombre de la clase en que va, después de una coma */
    seen: (percent: number) => `visto ${percent} %`,
    continueShort: 'Continuar',
    moreOptionsFor: (course: string) => `Más opciones de ${course}`,
  },
  /** Junto al nombre del instructor. De qué curso resuelve dudas */
  instructorDoubts: (course: string) => `Dudas de ${course}`,
  /** La tabla Tus clases */
  lessons: {
    title: 'Tus clases',
    /** El orden solo se dice si en la lista hay alguna clase a medias */
    count: (count: number, started: boolean) =>
      count === 1
        ? '1 clase'
        : started
          ? `${count} clases, primero las que llevas a medias`
          : `${count} clases`,
    filterLabel: 'Filtrar por materia',
    all: 'Todas',
    lesson: 'Clase',
    unit: 'Unidad',
    progress: 'Avance',
    quiz: 'Cuestionario',
    empty: 'No hay clases en esta materia.',
    notStarted: 'Sin empezar',
    showAll: (count: number) => `Ver las ${count} clases`,
    showLess: 'Ver menos',
    /** Una sola vez para el lector de pantalla. A la vista cada renglón lleva un marcador gris */
    quizLoading: 'Cargando cuestionarios…',
    quizNone: 'Sin cuestionario',
    /** La clase sí tiene uno, pero hoy no se puede abrir y nunca se contestó */
    quizClosed: 'Cuestionario cerrado',
    quizUnknown: 'No disponible',
    /** Cuando no cargó ninguno y la columna no sale */
    quizFailed: 'No pudimos cargar tus cuestionarios.',
    quizRetry: 'Reintentar',
    quizBest: (score: number) => `Mejor ${score} %`,
    quizBestFor: (score: number, lesson: string) =>
      `Mejor ${score} %, mis calificaciones de ${lesson}`,
    quizNoScore: 'Sin calificación',
    quizNoScoreFor: (lesson: string) => `Sin calificación, mis calificaciones de ${lesson}`,
    quizSeveral: (count: number) => `Ver ${count} calificaciones`,
    quizSeveralFor: (count: number, lesson: string) => `Ver ${count} calificaciones de ${lesson}`,
    quizAnswer: 'Contestar',
    quizAnswerFor: (title: string) => `Contestar ${title}`,
  },
} as const;

export const quizGradesText = {
  columns: { quiz: 'Cuestionario', questions: 'Preguntas', attempts: 'Intentos' },
  ofLesson: (lesson: string) => `De la clase ${lesson}`,
  /** Sigue a cuántas preguntas tiene, después de una coma */
  minutes: (minutes: number) => `${minutes} min`,
  seeAttempts: (count: number) => (count === 1 ? 'Ver 1 intento' : `Ver ${count} intentos`),
  seeAttemptsFor: (count: number, title: string) =>
    `${count === 1 ? 'Ver 1 intento' : `Ver ${count} intentos`} de ${title}`,
  again: 'Contestar de nuevo',
  againFor: (title: string) => `Contestar de nuevo ${title}`,
} as const;
