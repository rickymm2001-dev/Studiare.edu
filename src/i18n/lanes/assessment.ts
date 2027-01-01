// Textos del intento de un cuestionario o de un examen, con la estructura del intento de Moodle. Los datos de la
// pregunta, la navegación, el resumen, el envío y el reloj. Los importan directo las piezas de src/features/assessment.
// Español de México con trato de tú
const n = (value: number) => value.toLocaleString('es-MX');
const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

export const assessmentText = {
  question: {
    title: (number: number) => `Pregunta ${n(number)}`,
    ofTotal: (total: number) => `de ${n(total)}`,
    answered: 'Respondida',
    unanswered: 'Sin responder aún',
    /** Cada pregunta calificable pesa lo mismo */
    points: 'Puntúa como 1.00',
    ungraded: 'Esta pregunta no cuenta para tu calificación.',
    flag: 'Marcar pregunta',
    unflag: 'Quitar marca',
    clearChoice: 'Quitar mi elección',
  },
  navigation: {
    title: 'Navegación por el cuestionario',
    item: (number: number, answered: boolean, flagged: boolean) =>
      `Pregunta ${n(number)}, ${answered ? 'respondida' : 'sin responder'}${flagged ? ', marcada' : ''}`,
    answeredCount: (count: number) => `${n(count)} ${plural(count, 'respondida', 'respondidas')}`,
    unansweredCount: (count: number) => `${n(count)} sin responder`,
    flaggedCount: (count: number) => `${n(count)} ${plural(count, 'marcada', 'marcadas')}`,
    /** El botón que abre la navegación en el teléfono */
    open: (answered: number, total: number) => `${n(answered)} de ${n(total)} respondidas`,
    /** Lo mismo cuando comparte la barra del teléfono con el reloj. El nombre accesible sí va completo */
    openShort: (answered: number, total: number) => `${n(answered)} de ${n(total)}`,
    openHint: 'Ver las preguntas',
    close: 'Cerrar la navegación',
    previous: 'Página anterior',
    next: 'Siguiente página',
    finish: 'Terminar intento',
  },
  summary: {
    title: 'Resumen del intento',
    allAnswered:
      'Respondiste todas las preguntas. Todavía puedes volver a cualquiera antes de enviar.',
    missing: (count: number) =>
      count === 1
        ? 'Te falta 1 pregunta por responder. Tócala para volver a ella.'
        : `Te faltan ${n(count)} preguntas por responder. Toca una para volver a ella.`,
    tableLabel: 'Preguntas del intento y su estado',
    question: 'Pregunta',
    state: 'Estado',
    flagged: 'Marcada',
    back: 'Volver al intento',
    submit: 'Enviar todo y terminar',
    submitting: 'Enviando',
  },
  confirm: {
    title: '¿Enviar todo y terminar?',
    body: (unanswered: number) =>
      unanswered === 0
        ? 'Respondiste todas. Después de enviar ya no podrás cambiar tus respuestas.'
        : `Te ${plural(unanswered, 'falta 1 pregunta', `faltan ${n(unanswered)} preguntas`)} por responder. Después de enviar ya no podrás cambiar tus respuestas.`,
    cancel: 'Seguir en el intento',
  },
  timer: {
    label: 'Tiempo restante',
    low: 'Queda poco tiempo',
    /** Al llegar a cero, mientras sale el envío automático */
    sending: 'Se acabó el tiempo. Estamos enviando tus respuestas.',
  },
  review: {
    unanswered: 'Sin responder',
    /** Lo correcto que no se eligió en una pregunta de varias */
    missed: (count: number) => plural(count, 'Te faltó', 'Te faltaron'),
    /** En el teléfono, el enlace del resultado a la primera que salió mal o quedó en blanco */
    seeMistakes: (count: number) => plural(count, 'Ver mi falla', `Ver mis ${n(count)} fallas`),
  },
} as const;
