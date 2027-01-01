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
    /** Cuando solo hay una cantidad posible y no se elige */
    countLabel: 'Preguntas',
    countOption: (count: number) => `${n(count)} preguntas`,
    countAll: (count: number) => `Todas (${n(count)})`,
    countAllHint: 'Todas las disponibles',
    timeRule: (seconds: number) =>
      `Tienes ${n(seconds)} segundos por pregunta. El reloj corre aunque cierres la pantalla y al terminar el tiempo se envía solo.`,
    totalLabel: 'Tiempo total',
    noFeedback: 'No verás si acertaste hasta que envíes tu intento.',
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
    submitted: 'Enviado',
  },
  // Lo demás del intento (navegación, resumen, envío y reloj) es el texto común de assessment.ts
  player: {
    navTitle: 'Navegación por el simulador',
    timeUp: 'Se acabó el tiempo. Estamos enviando tus respuestas.',
    submitFailed: 'No pudimos enviar tu intento. Tus respuestas siguen aquí, intenta de nuevo.',
    retrySubmit: 'Enviar de nuevo',
    resumedNotice:
      'Retomaste tu simulador y el reloj siguió corriendo. Tus respuestas se guardan solo en este navegador.',
  },
  result: {
    title: 'Resultado de este intento',
    expiredNotice: 'Se acabó el tiempo antes de enviar, así que este intento quedó sin respuestas.',
    score: (correct: number, graded: number) => `${n(correct)} de ${n(graded)} correctas`,
    /** Lo que acompaña a la cifra grande de aciertos */
    scoreRest: (graded: number) => `de ${n(graded)} correctas`,
    stripLabel: 'Ir a una pregunta',
    stripItem: (number: number, status: string) => `Pregunta ${n(number)}, ${status.toLowerCase()}`,
    percent: (value: number) => `${n(value)} % de aciertos en este intento`,
    noGraded: 'Este intento no tuvo preguntas calificadas.',
    byLessonTitle: 'Por clase',
    byLessonRow: (correct: number, graded: number) => `${n(correct)} de ${n(graded)}`,
    byLessonBar: (title: string) => `Aciertos en ${title}`,
    reviewTitle: 'Revisa cada pregunta',
    questionNumber: (number: number) => `Pregunta ${n(number)}`,
    yourAnswer: 'Tu respuesta',
    noAnswer: 'Sin responder',
    correctAnswer: 'Respuesta correcta',
    correctAnswers: 'Respuestas correctas',
    explanation: 'Explicación',
    statusCorrect: 'Correcta',
    statusIncorrect: 'Incorrecta',
    statusUnanswered: 'Sin responder',
    statusOpen: 'Abierta',
    again: 'Hacer otro simulador',
    backToList: 'Volver al simulador',
  },
  mistakes: {
    title: 'Repasa lo que fallaste',
    sourceTitle: (block: string) => `Simulador de parcial de ${block}`,
    body: (count: number) =>
      `${n(count)} ${plural(count, 'pregunta salió mal o quedó', 'preguntas salieron mal o quedaron')} sin responder. Puedes volverlas tarjetas de su clase.`,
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
    review: 'Ir a repasar',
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
    missingBody:
      'Estamos terminando de prepararlo. Mientras tanto puedes practicar con los cuestionarios de cada clase.',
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
