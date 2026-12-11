// Textos de lo que el alumno estudia alrededor de una clase fuera de la pantalla de clase (Clase como centro,
// docs/CLASE_COMO_CENTRO.md). Registrado en es-MX.ts bajo t.lanes.lessonStudy. Español de México con trato de tú
export const lessonStudyLaneText = {
  quizMistakes: {
    // Cuántas fallas se volvieron tarjetas, en una sola frase que lee el lector de pantalla
    notice: (count: number) =>
      count === 1
        ? '1 falla se volvió una tarjeta de esta clase'
        : `${count.toLocaleString('es-MX')} fallas se volvieron tarjetas de esta clase`,
    undo: 'Deshacer',
    undoing: 'Quitando',
    undone: 'Listo, quitamos esas tarjetas',
    undoFailed: 'No pudimos quitar las tarjetas. Intenta de nuevo',
    review: 'Repasar estas tarjetas',
  },
  outlines: {
    looseTitle: 'Sueltos',
    courseGroupLabel: (course: string) => `Apuntes del curso ${course}`,
    goToLesson: 'Ir a la clase',
    goToLessonFor: (lesson: string) => `Ir a la clase ${lesson}`,
    momentsTitle: 'Minutos de la clase',
    momentsHint: 'Cada minuto abre la clase justo ahí',
    momentLink: (clock: string, line: string) => `Ir al minuto ${clock}${line ? `, ${line}` : ''}`,
    momentLineMissing: 'Línea sin texto',
  },
  // En el repaso, la tarjeta que nació en una clase lleva de vuelta a su minuto
  review: {
    seeInLesson: (clock: string) => `Ver en la clase, minuto ${clock}`,
  },
} as const;
