// Textos de Personas de Administración. Los cursos que puede ver cada quien.
// panels.ts los compone, así que se leen igual que antes desde t.lanes.panels.courseAdmin

export const adminPeopleText = {
  accessStates: {
    active: 'Vigente',
    upcoming: 'Por empezar',
    expired: 'Vencido',
    revoked: 'Quitado',
  },
  access: {
    noAlias: 'Sin alias',
    grantsTitle: 'Cursos que puede ver',
    grantsEmpty: 'Todavía no tiene ningún curso.',
    colWhat: 'Qué abre',
    colSource: 'Origen',
    colState: 'Estado',
    colEnds: 'Termina',
    colNote: 'Nota',
    colActions: 'Acciones',
    allTools: 'Herramientas de estudio',
    allCourses: 'Todas las clases',
    revokedOn: (date: string, reason: string | null) =>
      reason ? `Quitado el ${date}, motivo ${reason}` : `Quitado el ${date}`,
    revoke: 'Quitar',
    revokeFor: (what: string) => `Quitar el acceso a ${what}`,
    revokeConfirmTitle: 'Quitar este acceso',
    revokeConfirmBody: (what: string, who: string) =>
      `${who} dejará de ver ${what} en cuanto lo quites. El acceso no se borra, queda marcado como quitado.`,
    revokeReasonLabel: 'Motivo',
    revokeReasonHint:
      'De 3 a 300 letras. No escribas nombres ni correos, porque la bitácora no se borra.',
    revokeByRefund: 'Se quita con una devolución',
    revokeReasonNeeded: 'Escribe el motivo, de 3 a 300 letras.',
    revokeConfirm: 'Sí, quitar acceso',
    revoked: 'El acceso quedó quitado.',
    revokeAlready: 'Ese acceso ya estaba quitado.',
    giveTitle: 'Dar acceso',
    giveClose: 'Cerrar dar acceso',
    grantsCount: (n: number) => (n === 1 ? '1 acceso' : `${n.toLocaleString('es-MX')} accesos`),
    scopeLabel: 'Qué se abre',
    scopeOptions: {
      course: 'Curso, unidad o clase',
      tools: 'Herramientas',
      all_courses: 'Todos los cursos',
    },
    wholeSubject: 'Todo el curso',
    wholeBlock: 'Toda la unidad',
    subjectLabel: 'Curso',
    blockLabel: 'Unidad',
    lessonLabel: 'Clase',
    choosePlaceholder: 'Elige una opción',
    loadingOptions: 'Cargando opciones',
    noOptions: 'No hay opciones.',
    endsLabel: 'Fecha en que termina',
    endsUsual: '6 meses a partir de ahora.',
    endsHint: 'Hasta cinco años.',
    endsNeeded: 'Elige una fecha futura.',
    targetNeeded: 'Elige qué se abre.',
    noteLabel: 'Nota',
    noteHint: 'Opcional, hasta 500 letras.',
    giveButton: 'Habilitar acceso',
    giving: 'Habilitando',
    theTools: 'las herramientas',
    theRest: 'todos los cursos',
    /** Una unidad o una clase, con el curso de donde sale */
    partOf: (part: string, course: string) => `${part}, de ${course}`,
    given: (who: string, what: string) => `Listo. ${who} ya tiene acceso a ${what}.`,
    // El aviso por correo de un acceso dado a mano (20270122000004_student_emails.sql). Apagado de fábrica, y al
    // marcarlo se confirma antes, porque manda un correo a una persona
    notifyLabel: 'Avisarle por correo',
    notifyHint:
      'Le llega un correo que dice qué se le abrió y hasta cuándo. Sin marcar no se manda nada.',
    notifyConfirmTitle: 'Habilitar el acceso y avisar por correo',
    notifyConfirmBody: (who: string) =>
      `Se va a habilitar el acceso y se va a enviar un correo a 1 persona, ${who}, a la dirección de su cuenta. Le dice qué se le abrió y hasta cuándo. Un correo enviado no se puede retirar.`,
    notifyConfirm: 'Sí, habilitar y enviar 1 correo',
    // Cómo quedó su correo. Va después de decir a quién y a qué se le dio el acceso
    // La ficha no sabe si ese tipo está en pausa, y en pausa el correo espera en la cola
    notified:
      'Su correo quedó en la cola. Sale en unos minutos, o al reanudar si ese tipo de correo está en pausa.',
    notNotified: {
      delivery_off: 'Su correo no se mandó porque el envío de correos está apagado.',
      already_sent: 'El correo de este acceso ya se había mandado.',
      other: 'Su correo no se pudo mandar. Avísale por otro medio.',
    },
  },
} as const;
