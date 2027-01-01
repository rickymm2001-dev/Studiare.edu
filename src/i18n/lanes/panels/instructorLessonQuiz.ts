// Textos de la clase y el cuestionario del instructor, con los resultados del grupo.
// panels.ts los compone, así que se leen igual que antes desde t.lanes.panels.instructor
import { rateLimitedText } from '../rateLimited';

export const instructorLessonQuizText = {
  // La clase y el cuestionario en su propia dirección
  lessonScreenPath: (subjectId: string, lessonId: string) =>
    `/instructor/materias/${subjectId}/clases/${lessonId}`,
  /** Lleva de dónde es el cuestionario, para que Volver regrese ahí */
  quizScreenPath: (
    subjectId: string,
    quizId: string,
    scope: 'lesson' | 'block' | 'subject',
    scopeId: string,
  ) =>
    `/instructor/materias/${subjectId}/cuestionarios/${quizId}${
      scope === 'lesson' ? `?clase=${scopeId}` : scope === 'block' ? `?unidad=${scopeId}` : ''
    }`,
  // La pantalla de una clase
  lessonScreen: {
    loadingTitle: 'Clase',
    back: (course: string) => `Volver a ${course}`,
    backPlain: 'Volver al curso',
    tabsLabel: 'Partes de la clase',
    tabs: {
      video: 'Video y archivos',
      transcript: 'Transcripción',
      quizzes: 'Cuestionarios',
      data: 'Datos',
      phoneOmits: ' y archivos',
    },
    rename: 'Cambiar el nombre',
    quizzesHint: 'Cada uno se publica aparte de la clase.',
    removeWaits: 'Espera a que termine la subida',
    indexFailed:
      'No se pudo cargar la lista de clases del curso. Esta clase se puede editar igual.',
    titleNeeded: 'Escribe el nombre de la clase.',
    // Al enviar o publicar con el nombre, la descripción o la duración a medio cambiar
    publishAsk: {
      body: 'Lo que cambiaste en Datos todavía no está guardado.',
      keeps: (sends: boolean) =>
        sends
          ? 'Si envías solo lo guardado, tus cambios se quedan aquí para guardarlos después.'
          : 'Si publicas solo lo guardado, los alumnos no ven tus cambios hasta que los guardes.',
      save: (sends: boolean) => (sends ? 'Guardar y enviar' : 'Guardar y publicar'),
      skip: (sends: boolean) => (sends ? 'Enviar lo guardado' : 'Publicar lo guardado'),
    },
  },
  lessonIndex: {
    label: 'Clases del curso',
    tour: 'Recorrido',
    /** En el teléfono, donde la lista va plegada */
    where: (unit: string, place: number, total: number) =>
      `${unit}, clase ${String(place)} de ${String(total)}`,
    legendLabel: 'Qué significa cada icono',
    marks: {
      uploading: 'Subiendo video',
      missing: 'Falta video',
      published: 'Publicada',
      pending: 'Pendiente',
      draft: 'Borrador',
      hidden: 'Escondida',
    },
    unitFor: (title: string, lessons: number) =>
      `${title}, ${String(lessons)} ${lessons === 1 ? 'clase' : 'clases'}`,
    unitEmpty: 'Sin clases todavía',
  },
  lessonTour: {
    label: 'Recorrido de la clase',
    step: (place: number, total: number) => `Paso ${String(place)} de ${String(total)}`,
    skip: 'Saltar',
    previous: 'Atrás',
    next: 'Siguiente',
    done: 'Terminar',
    index: 'Aquí están las clases del curso. Elige una y la editas a un lado.',
    /** La lista va arriba y plegada */
    indexPhone: 'Aquí están las clases del curso. Toca este renglón y elige cuál editar.',
    tabs: 'Cada parte de la clase tiene su pestaña.',
    video:
      'Aquí subes el video, lo cambias o agregas otro. Mientras sube puedes pasar a otra clase.',
    files: 'Los archivos que subas aquí los descargan los alumnos con acceso.',
    status: 'Aquí ves si la clase está publicada, pendiente, en borrador o escondida.',
  },
  // La pantalla de un cuestionario
  quizScreen: {
    loadingTitle: 'Cuestionario',
    backToLesson: 'Volver a la clase',
    backToCourse: 'Volver al curso',
    tabsLabel: 'Partes del cuestionario',
    questions: 'Preguntas',
    results: 'Resultados',
    menuFor: (title: string) => `Más acciones del cuestionario ${title}`,
    hideTitle: 'Esconder este cuestionario',
    hideBody:
      'Los alumnos ya no lo podrán empezar y conservan sus calificaciones. Quien va a la mitad de un intento lo puede terminar, dentro de su tiempo límite o, si no tiene, hasta 24 horas después de abrirlo.',
    deleteItem: 'Borrar el cuestionario',
    dataSave: 'Guardar cambios',
    dataClose: 'Cerrar sin guardar',
    noQuestions: 'Agrega al menos una pregunta antes de publicarlo.',
    moveUp: 'Subir',
    moveDown: 'Bajar',
    deleteQuestion: 'Borrar',
    questionMenuFor: (place: number) => `Más acciones de la pregunta ${String(place)}`,
    untitledQuestion: 'Pregunta nueva',
    untitledHint: 'Todavía sin guardar',
    switchBody: 'Si cambias de pregunta se pierde lo que escribiste en esta.',
    switchLeave: 'Cambiar sin guardar',
    published: 'Quedó publicado. Lo ven los alumnos que ya tienen acceso.',
    limit: (minutes: number) => `${String(minutes)} min de tiempo límite`,
    titleNeeded: 'Escribe el nombre del cuestionario.',
    // Al publicar con una pregunta a medias
    publishAsk: {
      body: 'La pregunta que estás escribiendo todavía no está guardada.',
      keeps:
        'Si publicas solo lo guardado, los alumnos ven el cuestionario sin ese cambio hasta que la guardes.',
      save: 'Guardar y publicar',
      skip: 'Publicar lo guardado',
      stopped: 'No se publicó, porque la pregunta no se pudo guardar. Revisa qué le falta.',
    },
  },
  lesson: {
    loadingLabel: 'Cargando la clase',
    titleLabel: 'Nombre de la clase',
    dataTitle: 'Nombre, descripción y duración',
    dataHint: 'Lo que lee el alumno en la clase.',
    minutesLabel: 'Duración en minutos',
    minutesHint:
      'Opcional. Cuando subes un video se llena sola con la suma de los videos de la clase, si cada uno tiene su duración. Si a alguno le falta, escribe tú el total.',
    sample: 'Es una clase de muestra, los alumnos la ven sin pagar.',
    // Eliminar una clase que ya se publicó. Se archiva y su historia se queda
    remove: 'Eliminar clase',
    removeChecking: 'Revisando la clase',
    removeTitle: 'Eliminar esta clase',
    removeBody: (title: string) =>
      `Vas a eliminar ${title}. Los alumnos dejan de verla, también quienes ya la tenían en su curso, y su video y sus archivos ya no se le entregan a nadie. Sale del catálogo y de este panel y deja de venderse.`,
    // Cuenta a quien la ve hoy por la clase, por su unidad, por su curso o por un plan con todos los cursos
    removeStudents: (count: number) =>
      count === 1
        ? '1 alumno la puede ver hoy, por la clase, su unidad, su curso o su plan, y la dejará de ver aunque ya la haya pagado.'
        : `${String(count)} alumnos la pueden ver hoy, por la clase, su unidad, su curso o su plan, y la dejarán de ver aunque ya la hayan pagado.`,
    removeStudentsNow: (count: number) =>
      count === 1 ? 'Hoy es 1 alumno.' : `Hoy son ${String(count)} alumnos.`,
    removeKeeps:
      'El historial de los alumnos queda guardado, con sus intentos de cuestionario, su avance, sus compras y sus accesos. No se puede deshacer desde el panel. Solo el equipo de Studiare puede recuperarla.',
    removeConfirm: 'Sí, eliminar clase',
    removeBlockedTitle: 'Esta clase no se puede eliminar todavía',
    removeHide: 'Esconder la clase',
    removeUnderstood: 'Entendido',
    videoTitle: 'Video',
    videoEmpty: 'Esta clase todavía no tiene video.',
    /** Solo lo oye el lector de pantalla */
    videoChecking: 'Revisando si la clase ya tiene un video en camino',
    videoListLabel: 'Videos de la clase',
    videoPart: (part: number) => `Video ${part}`,
    videoFallback: 'Todavía en YouTube. Falta subir el original',
    // Cuando la subida no está disponible no se pide subir nada
    videoFallbackPlain: 'En YouTube',
    videoUnavailable:
      'La subida de video todavía no está lista en el servidor, así que por ahora no se puede subir desde aquí. Avísale al administrador.',
    videoReady: 'Video cargado',
    videoView: 'Ver video',
    videoViewFor: (part: number) => `Ver el Video ${part}`,
    videoViewClose: 'Cerrar el video',
    videoViewCloseFor: (part: number) => `Cerrar el Video ${part}`,
    videoViewLabel: (part: number) => `Vista del Video ${part}`,
    videoViewLoading: 'Cargando el reproductor',
    videoViewHint:
      'Así lo ve el alumno. Si acabas de subir uno nuevo, aquí sigue el anterior hasta que el nuevo esté listo.',
    partLabel: 'Qué hacer con el video que subas',
    partNew: (part: number) => `Agregarlo como Video ${part}`,
    partReplace: (part: number) => `Cambiar el Video ${part} por este`,
    // Cortos, para que se lean completos en la lista de un teléfono. El motivo ya lo dice la etiqueta del video
    partOriginal: (part: number) => `Subir el original del Video ${part}`,
    partRetry: (part: number) => `Volver a subir el Video ${part}`,
    partReplaceHint:
      'Los alumnos siguen viendo la versión de ahora hasta que la nueva termine de subirse y de procesarse. Entonces se cambia sola.',
    videoFileLabel: 'Archivo de video',
    videoChoose: 'Elegir video',
    videoChange: 'Elegir otro video',
    videoNone: 'Ningún video elegido',
    // Con un solo video ya cargado. Cada botón dice qué hace con el archivo que se elija
    videoSwapThis: 'Cambiar',
    videoAddOther: 'Agregar otro video',
    videoDropFirst: 'Arrastra el archivo aquí o elígelo de tu equipo.',
    videoDrop: 'Arrastra aquí otro video',
    /** El primero se cortó o no se pudo procesar, y se vuelve a subir */
    videoDropAgain: 'Arrastra aquí el video',
    // Con el dedo no se arrastra nada
    videoDropFirstTouch: 'Elígelo de tu equipo.',
    videoDropTouch: 'Elige otro video',
    videoDropAgainTouch: 'Vuelve a elegir el video',
    // Qué hacer con un video que salió mal en una clase que los alumnos ya tienen
    videoFix:
      'Si el video salió mal, cámbialo aquí. Los alumnos que ya tienen la clase ven el nuevo en cuanto esté listo, sin perder su acceso.',
    videoLength: (seconds: number) => {
      const h = Math.floor(seconds / 3600);
      const m = Math.floor((seconds % 3600) / 60);
      const s = seconds % 60;
      return h > 0 ? `${h} h ${m} min ${s} s` : `${m} min ${s} s`;
    },
    videoFileDuration: (length: string) => `Este archivo dura ${length}.`,
    videoFileDurationUnknown:
      'No se pudo leer la duración de este archivo. Se puede subir igual, y se mide al procesarlo.',
    videoLimits: (size: string, types: string) =>
      `Hasta ${size} por video, en ${types}. Si la subida se corta, elige otra vez el mismo archivo y sigue donde iba.`,
    videoTooLarge: (file: string, size: string) =>
      `Ese video pesa ${file} y el máximo es ${size}. Expórtalo con menos calidad o pártelo en dos videos.`,
    videoWrongType: (types: string) =>
      `Ese archivo no es un video de los que se aceptan. Usa ${types}.`,
    videoUpload: 'Subir video',
    videoContinue: 'Seguir la subida',
    videoCancel: 'Cancelar la subida',
    videoSent: (percent: number, sent: string, total: string) =>
      `${String(percent)} %, ${sent} de ${total}`,
    videoSettling: 'Revisando cómo quedó la subida',
    videoKeepsGoing:
      'Puedes pasar a otra clase o a otra pantalla y la subida sigue. Solo no cierres ni recargues esta página.',
    /** Se cortó a media subida. 0 es que se intenta ahora mismo */
    videoReconnecting: (seconds: number) =>
      `Se cortó la conexión. Se vuelve a intentar sola${
        seconds > 0 ? ` en ${String(seconds)} ${seconds === 1 ? 'segundo' : 'segundos'}` : ''
      }. No cierres ni recargues esta página.`,
    videoOffline: 'No hay internet y la subida está en pausa. No cierres ni recargues esta página.',
    videoProgress: (percent: number) => `Subiendo el video, ${percent} por ciento`,
    videoDone:
      'El video se subió. Falta que se procese, y puede tardar unos minutos. Al terminar se pone solo en la clase, aunque cierres esta página.',
    videoDurationManual:
      'Otro video de esta clase no tiene su duración guardada, así que el total no se suma solo. Revísalo en Nombre, descripción y duración.',
    videoDurationOver:
      'Con este, los videos de la clase pasan de 600 minutos, lo más que acepta la duración, así que el total no se pone solo. Revísalo en Nombre, descripción y duración.',
    videoFailed: {
      forbidden: 'No puedes subir video a esta clase.',
      not_configured: 'La subida de video todavía no está configurada. Avísale al admin.',
      unauthorized: 'Tu sesión terminó. Entra otra vez.',
      provider: 'El servicio de video no contestó. Inténtalo en unos minutos.',
      rate_limited: rateLimitedText,
      failed: 'No se pudo subir el video. Revisa tu internet e inténtalo de nuevo.',
      too_large:
        'Ese video pesa más de lo permitido. Expórtalo con menos calidad o pártelo en dos videos.',
      type: 'Ese archivo no es un video de los que se aceptan. Prueba con uno en MP4.',
      cannot_resume:
        'La subida que se cortó ya no se puede seguir, porque pasó mucho tiempo o alguien la canceló. Vuelve a presionar Subir video y empieza desde cero.',
      aborted: 'Se canceló la subida.',
    },
    videoIncompleteAfter: {
      aborted: (part: number) =>
        `Se canceló la subida del Video ${part}. La clase sigue como estaba.`,
      failed: (part: number) =>
        `La subida del Video ${part} se cortó. La clase sigue como estaba. Revisa tu internet y vuelve a intentarlo. Si es el mismo archivo, sigue donde iba.`,
    },
    // El primer video de una clase mientras no está listo. Todavía no hay otro, así que no se habla de cambiar ni de dejar nada
    firstVideo: {
      listLabel: 'Video en camino',
      /** El curso dice que hay uno, y el servidor todavía no contesta si sigue subiendo, se procesa o espera un sí */
      onWay: (checking: boolean) =>
        `Ya hay un video en camino para esta clase.${checking ? ' Se está revisando en qué va.' : ''}`,
      processing: (percent: number | null) =>
        `El video ya subió y se está procesando${
          percent === null ? '' : `, va en ${String(Math.round(percent))} por ciento`
        }. Al terminar se pone solo en la clase.`,
      waiting:
        'El video no ha terminado de subir. Si ya no se está subiendo, elige el archivo y súbelo otra vez.',
      waitingKept: (percent: number, file: string) =>
        `La subida del video se quedó en ${String(percent)} por ciento. Elige otra vez el archivo ${file} y sigue donde iba.`,
      review: (measured: string) =>
        `El video ya está listo y dura ${measured}. Revisa que sea el correcto y ponlo en la clase.`,
      reviewUnknown:
        'El video ya subió, pero todavía no se sabe cuánto dura y sin eso no se puede poner. Revisa en unos minutos, o quítalo y súbelo otra vez.',
      failed: 'El video no se pudo procesar. Súbelo otra vez o prueba con otro archivo.',
      /** Solo si hay más de uno en camino */
      numbered: (part: number, said: string) => `Video ${String(part)}. ${said}`,
      actionFor: (action: string, part: number) => `${action}, Video ${String(part)}`,
      confirm: 'Ponerlo en la clase',
      remove: 'Quitar este video',
      drop: 'Descartar esta subida',
      checkFailed: 'No se pudo revisar en qué va el video. Inténtalo en un momento.',
      checkMissing:
        'Desde aquí todavía no se puede ver en qué va el video, porque falta una parte en el servidor. Avísale al administrador.',
      removeBody:
        'El archivo que subiste se descarta y la clase se queda sin video. Para tenerlo otra vez hay que subirlo desde el principio.',
      removeConfirm: 'Sí, quitar video',
    },
    videoSwap: {
      listLabel: 'Videos nuevos en camino',
      // El servidor todavía no sabe cambiar un video sin quitarle a la clase el que tiene
      closedMissing:
        'Por ahora no se puede subir ni cambiar video desde aquí, porque falta una parte en el servidor. La clase sigue como está y los alumnos la ven igual.',
      closedUnknown:
        'No se pudo revisar si ya se puede subir video, así que por ahora no se ofrece. La clase sigue como está y los alumnos la ven igual.',
      waiting: (part: number) =>
        `Video ${part}. El archivo nuevo no ha terminado de subir. Si ya no se está subiendo, súbelo otra vez.`,
      waitingKept: (part: number, percent: number, file: string) =>
        `Video ${part}. La subida se quedó en ${percent} por ciento. Elige otra vez el archivo ${file} y sigue donde iba.`,
      keptToday: 'hoy',
      keptTomorrow: 'mañana',
      // La hora la pone el servidor al empezar la subida, y seguirla no la alarga
      keptUntil: (day: string, time: string) =>
        `Tienes hasta ${day} ${time.startsWith('1:') ? 'a la' : 'a las'} ${time} para terminarla.`,
      keptOther: (file: string) =>
        `Este no es el archivo de la subida que se cortó, que era ${file}. Si subes este, empieza desde cero.`,
      processing: (part: number, percent: number | null) =>
        percent === null
          ? `Video ${part}. El nuevo se está procesando.`
          : `Video ${part}. El nuevo se está procesando, ${Math.round(percent)} por ciento.`,
      review: (part: number, measured: string, expected: string) =>
        `Video ${part}. El nuevo está listo, pero dura ${measured} y el de antes duraba ${expected}. Revisa que sea el correcto.`,
      reviewUnknown: (part: number) =>
        `Video ${part}. El nuevo está listo, pero todavía no se sabe cuánto dura y sin eso no se puede poner. Revisa en unos minutos o súbelo otra vez.`,
      failed: (part: number) =>
        `Video ${part}. El nuevo no se pudo procesar. Súbelo otra vez o prueba con otro archivo.`,
      reverted: (part: number) => `Video ${part}. Se ve el anterior. El otro sigue guardado.`,
      live: (part: number) => `Video ${part}. Ya se ve el nuevo.`,
      confirm: (part: number) => `Sí es el correcto, poner el nuevo Video ${part}`,
      cancel: (part: number) => `Dejar el Video ${part} como está`,
      again: (part: number) => `Volver a poner el nuevo Video ${part}`,
      restore: (part: number) => `Regresar al Video ${part} anterior`,
      youtube: (part: number) => `Regresar el Video ${part} a YouTube`,
      check: 'Revisar ahora',
      checking: 'Revisando',
      checkFailed:
        'No se pudo revisar en qué va el video nuevo. Los alumnos siguen viendo el que ya estaba.',
      actionFailed: {
        unavailable: 'Esto todavía no está listo en el servidor. Avísale al administrador.',
        not_configured:
          'El servicio de video todavía no está configurado. Avísale al administrador.',
        forbidden: 'No puedes cambiar el video de esta clase.',
        unauthorized: 'Tu sesión terminó. Entra otra vez.',
        provider: 'El servicio de video no contestó. Inténtalo en unos minutos.',
        rate_limited: rateLimitedText,
        conflict: 'Ese video cambió mientras tanto. Revisa otra vez en qué va.',
        no_duration:
          'Todavía no se sabe cuánto dura ese video, así que no se puso. Revisa en unos minutos o súbelo otra vez.',
        previous_gone:
          'El video anterior ya no está guardado, así que no se cambió nada. Si aparece la opción, regresa a YouTube.',
        failed: 'No se pudo hacer el cambio. Revisa tu internet e inténtalo de nuevo.',
      },
    },
    filesTitle: 'Archivos',
    filesHint:
      'PDF de hasta 25 MB e imágenes PNG, JPG o WebP de hasta 8 MB. Los alumnos con acceso los descargan.',
    filesEmpty: 'Esta clase todavía no tiene archivos.',
    filesListLabel: 'Archivos de la clase',
    fileKinds: { pdf: 'PDF', image: 'Imagen' } as Record<string, string>,
    fileNameLabel: 'Nombre que verá el alumno',
    fileChooseLabel: 'Archivo',
    fileChoose: 'Elegir archivo',
    fileChange: 'Elegir otro archivo',
    fileNone: 'Ningún archivo elegido',
    fileUpload: 'Subir archivo',
    fileUploading: 'Subiendo el archivo',
    fileUploaded: 'El archivo quedó subido.',
    fileRemove: 'Quitar',
    fileRemoveFor: (name: string) => `Quitar el archivo ${name}`,
    fileRemoveTitle: 'Quitar este archivo',
    fileRemoveBody: (name: string) =>
      `Los alumnos dejarán de ver ${name}. El archivo se borra del servidor y no se puede deshacer.`,
    fileRemoveConfirm: 'Sí, quitar archivo',
    fileRemoved: 'El archivo se quitó.',
    noName: 'Sin nombre',
    fileFailed: {
      forbidden: 'No puedes subir archivos a esta clase.',
      too_large: 'El archivo es muy grande. Los PDF llegan a 25 MB y las imágenes a 8 MB.',
      type: 'Solo se aceptan PDF e imágenes PNG, JPG o WebP.',
      rejected: 'No se pudo guardar el archivo. Revisa que la clase no tenga ya demasiados.',
      unauthorized: 'Tu sesión terminó. Entra otra vez.',
      unavailable: 'El servidor no pudo guardar el archivo. Inténtalo en unos minutos.',
      rate_limited: rateLimitedText,
      failed: 'No se pudo subir el archivo. Revisa tu internet e inténtalo de nuevo.',
    },
    quizzesTitle: 'Cuestionarios de la clase',
  },
  quizzes: {
    listLabel: 'Cuestionarios',
    loadingListLabel: 'Cargando los cuestionarios',
    empty: 'Todavía no hay cuestionarios aquí.',
    questions: (n: number) => `${n} ${n === 1 ? 'pregunta' : 'preguntas'}`,
    limit: (minutes: number) => `${minutes} min`,
    noLimit: 'Sin tiempo límite',
    noun: 'el cuestionario',
    createTitle: 'Nombre del cuestionario nuevo',
    titleLabel: 'Nombre del cuestionario',
    limitHint: 'Opcional, de 1 a 240. Vacío es sin tiempo límite.',
    createButton: 'Crear cuestionario',
    created: 'El cuestionario quedó creado. Agrega sus preguntas.',
    loadingLabel: 'Cargando el cuestionario',
    attemptsNote:
      'Ya tiene intentos de alumnos. Puedes corregir el texto y la respuesta de una pregunta, pero no cambiarle el tipo, y el cuestionario no se borra.',
    questionsEmpty: 'Todavía no tiene preguntas. Escribe aquí la primera.',
    questionsLabel: 'Preguntas del cuestionario',
    questionDeleted: 'La pregunta se borró.',
    questionDeleteTitle: 'Borrar esta pregunta',
    questionDeleteBody:
      'Los intentos que ya se hicieron se conservan. Quien conteste ahora ya no la verá.',
    questionDeleteConfirm: 'Sí, borrar pregunta',
    kinds: {
      single: 'Una correcta',
      multiple: 'Varias correctas',
      true_false: 'Verdadero o falso',
      fill_blank: 'Completar',
    } as Record<string, string>,
    openQuestion: 'Pregunta abierta, no se califica',
    newQuestion: 'Agregar una pregunta',
    lockedKind: 'Con intentos de alumnos ya no se cambia el tipo.',
    markOne: 'Marca la correcta',
    markSeveral: 'Marca todas las correctas',
    correctMark: 'Correcta',
    kindLabel: 'Tipo de pregunta',
    promptLabel: 'Enunciado',
    optionsLabel: 'Opciones',
    optionLabel: (n: number) => `Texto de la opción ${n}`,
    optionCorrect: (n: number) => `La opción ${n} es correcta`,
    optionRemove: (n: number) => `Quitar la opción ${n}`,
    optionAdd: 'Agregar opción',
    trueFalseLabel: 'La respuesta correcta es',
    trueLabel: 'Verdadero',
    falseLabel: 'Falso',
    acceptedLabel: 'Respuestas aceptadas',
    acceptedHint:
      'Una por línea. No importan mayúsculas, acentos ni espacios de más. Si la dejas vacía, la pregunta queda abierta y no se califica.',
    explanationLabel: 'Explicación',
    explanationHint: 'La ve el alumno después de enviar. Opcional.',
    biasLabel: 'Etiquetas de sesgo',
    biasHint: 'Las propuso la IA. Corrígelas o quítalas.',
    biasTagLabel: (n: number) => `Etiqueta de sesgo ${n}`,
    biasAi: 'Generada por IA',
    biasReviewed: (n: number) => `Ya revisé la etiqueta ${n}`,
    biasRemove: (n: number) => `Quitar la etiqueta ${n}`,
    saveQuestion: 'Guardar pregunta',
    saveAndNew: 'Guardar y agregar otra',
    questionSaved: 'La pregunta quedó guardada.',
    cancelEdit: 'Descartar cambios',
    cancelNew: 'Descartar pregunta',
    needCorrect: 'Marca al menos una respuesta correcta.',
    needSingle: 'Marca solo una respuesta correcta.',
    needOptions: 'Escribe al menos dos opciones con texto.',
    needPrompt: 'Escribe el enunciado.',
    needTrueFalse: 'Elige si es verdadero o falso.',
    // Un cuestionario escondido no es como un curso escondido. El alumno deja de poder contestarlo. Quien ya lo había
    // abierto lo termina, con tiempo límite dentro de ese tiempo y sin él hasta 24 horas después (20270209000002)
    hidden:
      'Quedó escondido. Los alumnos ya no lo pueden empezar y conservan sus calificaciones. Quien iba a la mitad de un intento lo puede terminar. Si el cuestionario tiene tiempo límite, dentro de ese tiempo, y si no, hasta 24 horas después de abrirlo.',
    dataTitle: 'Nombre y tiempo límite',
    timeLabel: 'Tiempo límite en minutos',
  },
  results: {
    note: 'Solo números del grupo, sin nombrar a nadie. Lo que llega fuera de tiempo no cuenta para el promedio.',
    loadingLabel: 'Cargando los resultados',
    subjectFilter: 'Curso',
    allSubjects: 'Todos mis cursos',
    empty: 'Todavía no tienes cuestionarios publicados.',
    listLabel: 'Resultados por cuestionario',
    where: {
      lesson: (lesson: string, unit: string) => `Clase ${lesson}, unidad ${unit}`,
      block: (unit: string) => `Unidad ${unit}`,
      subject: 'Todo el curso',
    },
    hiddenBadge: 'Escondido',
    attempts: (n: number) => `${String(n)} ${n === 1 ? 'intento' : 'intentos'}`,
    students: (n: number) => `${String(n)} ${n === 1 ? 'alumno' : 'alumnos'}`,
    late: (n: number) => `${String(n)} fuera de tiempo`,
    averageLabel: 'Promedio',
    // Un decimal como mucho, con el punto decimal de México
    average: (value: number) =>
      `${value.toLocaleString('es-MX', { maximumFractionDigits: 1 })} de 100`,
    calibrating: 'Calibrando',
    calibratingHint: (have: number, need: number) =>
      `Lleva ${String(have)} intentos dentro de tiempo. El promedio y las preguntas más falladas salen cuando lo contestan ${String(need)} alumnos distintos.`,
    noAttempts: 'Todavía nadie lo contesta.',
    open: 'Ver preguntas',
    close: 'Cerrar preguntas',
    openFor: (title: string) => `Ver las preguntas de ${title}`,
    detailLoading: 'Cargando las preguntas',
    detailLabel: (title: string) => `Preguntas de ${title}, de la más fallada a la menos`,
    detailHint: 'De la más fallada a la menos. Una pregunta sin contestar cuenta como fallada.',
    detailEmpty: 'Este cuestionario no tiene preguntas.',
    colQuestion: 'Pregunta',
    colCorrect: 'Acierto',
    colAnswers: 'Respuestas',
    questionNumber: (n: number) => `Pregunta ${String(n)}`,
    correctPct: (value: number) =>
      `${value.toLocaleString('es-MX', { maximumFractionDigits: 1 })} %`,
    correctOf: (correct: number, graded: number) =>
      `${String(correct)} de ${String(graded)} correctas`,
    unanswered: (n: number) => `${String(n)} sin contestar`,
    questionCalibrating: 'Calibrando',
    questionOpen: 'Abierta, no se califica',
    // La pestaña Resultados de un cuestionario
    countAttempts: 'Intentos',
    countStudents: 'Alumnos',
    countAverage: 'Promedio, de 100',
    mostMissed: 'De la más fallada a la menos',
    unansweredCounts: 'Una pregunta sin contestar cuenta como fallada.',
    colAnswer: 'Respuesta correcta',
    edit: 'Editar',
    editFor: (n: number) => `Editar la pregunta ${String(n)}`,
    all: 'Ver los resultados de todos tus cuestionarios',
    draft: 'Cuando lo publiques y lo contesten, aquí ves cómo les fue a los alumnos.',
    missing:
      'Este cuestionario todavía no aparece en los resultados. Si lo acabas de publicar, inténtalo en un momento.',
    updateNeeded:
      'Los resultados de tus cuestionarios estarán disponibles cuando se aplique la actualización del servidor.',
  },
} as const;
