// Textos del simulador de parcial (docs/SIMULADOR_DE_PARCIAL.md). La lista de cursos para simular, el armado, el
// reloj, la entrega y el resultado del intento. Registrado en es-MX.ts bajo t.lanes.exam. Español de México con trato
// de tú. Solo se cuenta lo que pasó en el intento, nunca una calificación estimada ni un pronóstico
import { examPaths } from './examPaths';

const n = (value: number) => value.toLocaleString('es-MX');
const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

export const examLaneText = {
  paths: examPaths,
  tab: 'Simulador',
  blockLink: 'Simular un parcial',
  index: {
    title: 'Simulador de parcial',
    kicker: 'Estudio',
    description:
      'Practica con las preguntas que tu instructor publicó en los cuestionarios de cada clase, con tiempo, como en un parcial.',
    listLabel: 'Cursos que puedes simular',
    loading: 'Buscando tus cursos',
    available: (count: number) =>
      `${n(count)} ${plural(count, 'pregunta disponible', 'preguntas disponibles')}`,
    noQuestions: 'Todavía sin preguntas publicadas',
    open: 'Simular',
    emptyTitle: 'Aún no tienes cursos para simular',
    emptyBody:
      'El simulador usa las preguntas de los cursos que tienes activos. Cuando tengas uno, aparecerá aquí.',
    goToCourses: 'Ver cursos',
  },
  setup: {
    loading: 'Preparando tu simulador',
    countLegend: '¿Cuántas preguntas?',
    countOption: (count: number) => `${n(count)} preguntas`,
    countAll: (count: number) => `Todas (${n(count)})`,
    countAllHint: 'Todas las disponibles, con el tope del simulador',
    timeRule: (seconds: number) =>
      `Tienes ${n(seconds)} segundos por pregunta. El reloj corre aunque cierres la pantalla y al terminar el tiempo se entrega solo.`,
    totalTime: (clock: string) => `Tiempo total ${clock}`,
    noFeedback: 'No verás si acertaste hasta que entregues.',
    start: 'Empezar',
    starting: 'Armando tu simulador',
    resume: 'Seguir con mi simulador',
    openAttempt: (count: number, clock: string) =>
      `Tienes un simulador abierto de ${n(count)} preguntas. Te quedan ${clock}.`,
    noQuestionsTitle: 'Este curso todavía no tiene preguntas',
    noQuestionsBody:
      'El simulador usa las preguntas que tu instructor publica en los cuestionarios de las clases. Vuelve cuando haya alguna.',
    rateLimitedTitle: 'Ya hiciste muchos simuladores hoy',
    rateLimitedBody: 'Descansa un poco y vuelve mañana. Tus resultados siguen guardados.',
  },
  history: {
    title: 'Tus intentos',
    empty: 'Aún no has hecho un simulador de este curso.',
    row: (correct: number, total: number) => `${n(correct)} de ${n(total)} correctas`,
    questions: (count: number) => `${n(count)} ${plural(count, 'pregunta', 'preguntas')}`,
    expired: 'Se acabó el tiempo',
    submitted: 'Entregado',
  },
  player: {
    clockLabel: 'Tiempo restante',
    lowTime: 'Queda poco tiempo',
    progressLabel: 'Preguntas contestadas',
    summary: (answered: number, total: number, flagged: number) =>
      `${n(answered)} de ${n(total)} contestadas · ${n(flagged)} ${plural(flagged, 'marcada', 'marcadas')} para revisar`,
    navLabel: 'Ir a una pregunta',
    navItem: (number: number, answered: boolean, flagged: boolean) =>
      `Pregunta ${n(number)}${answered ? ', contestada' : ', sin contestar'}${flagged ? ', marcada para revisar' : ''}`,
    previous: 'Anterior',
    next: 'Siguiente',
    nextUnanswered: 'Siguiente sin contestar',
    flag: 'Marcar para revisar',
    unflag: 'Quitar la marca',
    submit: 'Entregar',
    confirmTitle: '¿Entregar ahora?',
    confirmBody: (unanswered: number) =>
      unanswered === 0
        ? 'Ya contestaste todas. Al entregar ya no podrás cambiar tus respuestas.'
        : `Te ${plural(unanswered, 'falta', 'faltan')} ${n(unanswered)} sin contestar y ${plural(unanswered, 'contará', 'contarán')} como no contestadas. Al entregar ya no podrás cambiar tus respuestas.`,
    confirm: 'Sí, entregar',
    cancel: 'Seguir contestando',
    submitting: 'Entregando',
    timeUp: 'Se acabó el tiempo. Estamos entregando tus respuestas.',
    submitFailed: 'No pudimos entregar. Tus respuestas siguen aquí, intenta de nuevo.',
    retrySubmit: 'Entregar de nuevo',
    resumedNotice:
      'Retomaste tu simulador y el reloj siguió corriendo. Tus respuestas se guardan solo en este navegador.',
  },
  result: {
    title: 'Resultado de este intento',
    expiredNotice:
      'Se acabó el tiempo antes de entregar, así que este intento quedó sin respuestas.',
    score: (correct: number, graded: number) => `${n(correct)} de ${n(graded)} correctas`,
    percent: (value: number) => `${n(value)} % de aciertos en este intento`,
    noGraded: 'Este intento no tuvo preguntas calificadas.',
    byLessonTitle: 'Por clase',
    byLessonRow: (correct: number, graded: number) => `${n(correct)} de ${n(graded)}`,
    byLessonBar: (title: string) => `Aciertos en ${title}`,
    reviewTitle: 'Revisa cada pregunta',
    questionNumber: (number: number) => `Pregunta ${n(number)}`,
    yourAnswer: 'Tu respuesta',
    noAnswer: 'Sin contestar',
    correctAnswer: 'Respuesta correcta',
    correctAnswers: 'Respuestas correctas',
    explanation: 'Explicación',
    statusCorrect: 'Correcta',
    statusIncorrect: 'Incorrecta',
    statusUnanswered: 'Sin contestar',
    statusOpen: 'Abierta',
    again: 'Hacer otro simulador',
    backToList: 'Volver al simulador',
  },
  mistakes: {
    title: 'Repasa lo que fallaste',
    sourceTitle: (block: string) => `Simulador de parcial de ${block}`,
    body: (count: number) =>
      `${n(count)} ${plural(count, 'pregunta salió mal o quedó', 'preguntas salieron mal o quedaron')} sin contestar. Puedes volverlas tarjetas de su clase.`,
    send: 'Mandar a mis tarjetas',
    sending: 'Creando tus tarjetas',
    sent: (count: number) =>
      count === 1
        ? '1 falla se volvió una tarjeta de su clase'
        : `${n(count)} fallas se volvieron tarjetas de su clase`,
    nothingNew: 'Esas fallas ya estaban en tus tarjetas.',
    failed: 'No pudimos crear las tarjetas. Intenta de nuevo.',
    off: 'Las tarjetas de tus fallas están apagadas en tu configuración.',
    closed: 'Para crear tarjetas necesitas tener abiertas las herramientas de estudio.',
    undo: 'Deshacer',
    undoing: 'Quitando',
    undone: 'Listo, quitamos esas tarjetas',
    undoFailed: 'No pudimos quitar las tarjetas. Intenta de nuevo',
  },
  errors: {
    title: 'No pudimos abrir el simulador',
    body: 'Revisa tu conexión e intenta de nuevo.',
    retry: 'Intentar de nuevo',
    missingTitle: 'El simulador todavía no está listo',
    missingBody: 'Estamos terminando de prepararlo. Mientras tanto puedes practicar con los cuestionarios de cada clase.',
    noAccessTitle: 'No tienes este curso activo',
    noAccessBody: 'El simulador usa las preguntas de los cursos que tienes activos.',
    deviceTitle: 'Abre el simulador desde tu dispositivo activo',
    deviceBody: 'Tu cuenta está activa en otro dispositivo, por eso aquí no podemos abrirlo.',
    devicesLink: 'Ver mis dispositivos',
    unauthorizedTitle: 'Entra a tu cuenta',
    unauthorizedBody: 'Necesitas entrar para usar el simulador.',
    signIn: 'Entrar',
    goToStore: 'Ver cursos',
    backToStudy: 'Volver a Estudio',
  },
} as const;
