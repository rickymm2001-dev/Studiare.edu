// Textos del carril Contenido. Video, tienda, Mis cursos y cuestionarios (bloques C). F0 lo deja vacío y registrado en es-MX.ts bajo t.lanes.content, para que
// los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú
export const contentLaneText = {
  paths: {
    // Solo en desarrollo y pruebas. Muestra el reproductor con datos de demostración
    videoDemo: '/video-demostracion',
    // C2. Catálogo de cursos, ficha de curso, clase y Mis cursos. Desde el replanteo la tienda es el catálogo público
    // y cada bloque es un curso. Estas tres plantillas son el único lugar de las rutas nuevas, y los constructores de
    // src/features/store/paths.ts salen de aquí
    store: '/cursos',
    subject: '/cursos/:subjectSlug',
    block: '/cursos/:subjectSlug/:blockSlug',
    // Las rutas de la tienda de antes. Solo redirigen a las nuevas, para no romper enlaces guardados
    legacy: {
      store: '/tienda',
      subject: '/tienda/:subjectSlug',
      block: '/tienda/:subjectSlug/:blockSlug',
    },
    lesson: '/clase/:lessonId',
    myCourses: '/mis-cursos',
    // C3. Reproductor de cuestionario
    quiz: '/cuestionario/:quizId',
    // Mis calificaciones de un curso (un bloque), con los intentos que guarda el servidor
    quizGrades: '/calificaciones/:blockId',
  },
  // C2. Tienda y Mis cursos
  nav: {
    myCourses: 'Mis cursos',
    store: 'Tienda',
  },
  store: {
    title: 'Tienda',
    description:
      'Elige una clase suelta, una unidad o el curso completo. Ves el precio antes de pagar.',
    /** Tres datos de la compra bajo el título de la tienda (rediseño de marca). Solo lo que ya existe */
    factsLabel: 'Cómo funciona tu compra',
    facts: [
      'Pago único, sin mensualidades',
      'Tarjeta, OXXO o SPEI',
      'Acceso por 12 meses que se activa solo',
    ],
    wholeSubjectLabel: 'Curso completo',
    wholeBlockLabel: 'Unidad completa',
    /** Lo que trae cualquier compra, junto al panel de compra de la materia y del bloque */
    includesTitle: 'Con tu compra',
    includes: [
      'Acceso en tus dispositivos',
      'Acceso por 12 meses',
      'Sistema integrado de apuntes',
      'Repetición espaciada',
    ],
    /** Solo en un curso que sí tiene cuestionarios publicados */
    includesQuizzes: 'Cuestionarios por clase',
    regionLabel: 'Cursos disponibles',
    loading: 'Cargando los cursos',
    errorTitle: 'No pudimos cargar la tienda',
    errorBody: 'Revisa tu conexión e intenta de nuevo.',
    retry: 'Volver a cargar',
    emptyTitle: 'Pronto habrá cursos aquí',
    emptyBody: 'Todavía no hay cursos publicados. Vuelve en unos días.',
    counts: (blocks: number, lessons: number) =>
      `${blocks === 1 ? '1 unidad' : `${blocks} unidades`} y ${lessons === 1 ? '1 clase' : `${lessons} clases`}`,
    owned: 'Ya es tuya',
    ownedUntil: (date: string) => `Tu acceso vence el ${date}`,
    /** El enlace que acompaña a todo aviso de que ya tienes acceso (Ya es tuyo, Ya lo tienes, Ya tienes acceso) */
    goToMyCourses: 'Ir a Mis cursos',
    notForSale: 'Sin venta por ahora',
    seeDetails: 'Ver el curso',
    sample: 'Clase de muestra',
    seeFree: 'Ver gratis',
    seeFreeFor: (title: string) => `Ver gratis, ${title}`,
    duration: (seconds: number) => {
      const minutes = Math.max(1, Math.round(seconds / 60));
      return minutes >= 60
        ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`
        : `${minutes} min`;
    },
  },
  subject: {
    notFoundTitle: 'No encontramos ese curso',
    notFoundBody: 'Puede que ya no esté publicada o que el enlace esté incompleto.',
    backToStore: 'Volver a la tienda',
    blocksTitle: 'Unidades del curso',
    blocksEmpty: 'Este curso todavía no tiene unidades publicadas.',
    blockLessonsEmpty: 'Esta unidad todavía no tiene clases publicadas.',
    seeBlock: 'Ver la unidad',
    sampleAvailable: 'Con clase de muestra',
    blockNumber: (n: number) => `Unidad ${n}`,
    ownedBlock: 'Incluido en tu acceso',
    wholeSubject: (title: string) => `Curso completo, ${title}`,
  },
  block: {
    notFoundTitle: 'No encontramos esa unidad',
    notFoundBody: 'Puede que ya no esté publicado o que el enlace esté incompleto.',
    lessonsTitle: 'Clases de la unidad',
    alsoTitle: 'También puedes comprar de otra forma',
    alsoSubject: (title: string) => `Comprar el curso completo, ${title}`,
    alsoLesson: 'O comprar una sola clase desde la página de cada una.',
    backToSubject: (title: string) => `Volver a ${title}`,
  },
  lesson: {
    regionPlayer: 'Clase en video',
    loading: 'Cargando la clase',
    errorTitle: 'No pudimos cargar la clase',
    errorBody: 'Revisa tu conexión e intenta de nuevo.',
    notFoundTitle: 'No encontramos esa clase',
    notFoundBody: 'Puede que ya no esté publicada o que el enlace esté incompleto.',
    sampleNotice: 'Esta es una clase de muestra. Puedes verla sin comprar.',
    // Sin sesión el video no se puede pedir, así que el aviso dice lo que falta y el lugar del video invita a entrar
    sampleNoticeSignedOut:
      'Esta es una clase de muestra. Puedes verla sin comprar, solo necesitas tu cuenta gratis.',
    sampleSignedOut: {
      title: 'Crea tu cuenta gratis para ver esta clase',
      body: 'Es una clase de muestra y no tienes que comprar nada. Al terminar regresas aquí para verla.',
      signUp: 'Crear cuenta',
      signIn: 'Entrar',
    },
    accessUntil: (date: string) => `Tu acceso vence el ${date}`,
    materialsTitle: 'Materiales de la clase',
    materialsLoading: 'Cargando los materiales',
    materialsEmpty: 'Esta clase no tiene materiales.',
    materialsError: 'No pudimos cargar los materiales.',
    materialsRetry: 'Volver a cargar los materiales',
    materialsNoAccess: 'Los materiales se abren cuando tienes la clase activa.',
    materialKind: { pdf: 'PDF', image: 'Imagen' },
    downloadShort: 'Descargar',
    download: (title: string) => `Descargar ${title}`,
    downloading: 'Descargando',
    downloadFailed: (title: string) => `No pudimos descargar ${title}. Intenta de nuevo.`,
    downloadRateLimited:
      'Hiciste muchas descargas seguidas. Espera un minuto y vuelve a intentarlo.',
    downloadDevice:
      'Tu cuenta está activa en otro dispositivo. Cámbiala a este desde Configuración, Dispositivos para descargar.',
    downloadUnauthorized: 'Tu sesión terminó. Entra de nuevo para descargar.',
    downloadNotConfigured: 'La descarga todavía no está disponible. Intenta más tarde.',
    downloadNoAccess: 'Tu acceso a este archivo ya no está vigente.',
    navLabel: 'Clases de la unidad',
    previous: 'Clase anterior',
    next: 'Clase siguiente',
    noAccessTitle: 'Esta clase no está incluida en tu acceso',
    // Lo que de verdad se ofrece en la clase con candado. La clase sola si tiene precio, y la ficha del curso, donde
    // están la unidad, el curso completo y el carrito
    noAccessBody: 'Cómprala sola o ve el curso, con sus unidades y sus precios.',
    noAccessBodyLessonOnly: 'Puedes comprarla sola.',
    noAccessBodyCourseOnly: 'Se abre con su unidad o con el curso completo.',
    noAccessBodyNotForSale: 'Todavía no está a la venta.',
    seeCourse: 'Ver el curso y comprar',
    /**
     * Con el carrito prendido la clase sola se compra con el carrito, donde se aplican el cupón y los créditos. Va
     * arriba de Agregar al carrito
     */
    cartIntro: 'Agrégala a tu carrito y paga desde ahí, donde puedes usar un cupón o tus créditos.',
    breadcrumbLabel: 'Dónde estás',
    backToBlock: 'Volver a la unidad',
    buyBlock: (title: string) => `Comprar la unidad, ${title}`,
    buySubject: (title: string) => `Comprar el curso completo, ${title}`,
    notForSale: 'Esta clase no se vende por separado por ahora.',
    signedOutTitle: 'Entra para comprar o ver tus clases',
    signedOutBody: 'Con tu cuenta puedes comprar y ver tus clases.',
    signIn: 'Entrar',
    quizRegionLabel: 'Cuestionario de la clase',
  },
  myCourses: {
    title: 'Mis cursos',
    description: 'Tus clases, lo que llevas visto y hasta cuándo las tienes.',
    loading: 'Cargando tus cursos',
    errorTitle: 'No pudimos cargar tus cursos',
    errorBody: 'Revisa tu conexión e intenta de nuevo.',
    retry: 'Volver a cargar',
    deviceTitle: 'Tu cuenta está activa en otro dispositivo',
    deviceBody:
      'Para ver tus cursos aquí, cambia la cuenta a este dispositivo desde Configuración, Dispositivos.',
    devicesLink: 'Ir a Dispositivos',
    unauthorizedTitle: 'Entra para ver tus cursos',
    unauthorizedBody: 'Tu sesión terminó. Entra de nuevo.',
    signIn: 'Entrar',
    emptyTitle: 'Todavía no tienes cursos',
    emptyBody: 'Cuando compres una clase, una unidad o un curso, aparece aquí.',
    goToStore: 'Ver cursos',
    // Con accesos vencidos no se le dice que nunca tuvo cursos
    endedTitle: 'No tienes cursos vigentes',
    endedBody: 'Abajo está lo que tuviste y cuándo terminó.',
    // Para quien ya pagó o viene de studiare.mx y no ve lo suyo
    missingLead: '¿Ya compraste y no lo ves? Revisa',
    missingPurchases: 'Mis compras',
    missingOr: 'o pide',
    missingHelp: 'ayuda',
    missingAccount: (email: string) => `Entraste con ${email}.`,
    pendingTitle: 'Pagos en espera',
    pendingIntro: 'Tu acceso se activa solo cuando llega el pago.',
    pendingMethod: (method: string) => `Forma de pago ${method}`,
    pendingUntil: (date: string) => `Paga antes del ${date}`,
    // El botón lleva a la pantalla con el estado del pago. La ficha, cuando el servidor guardó su enlace, se abre con
    // su propio botón. Sin enlace no se promete mostrar cómo pagar
    pendingSeeStatus: 'Ver estado del pago',
    pendingSeeStatusFor: (title: string) => `Ver estado del pago de ${title}`,
    pendingNoSlip:
      'Paga con la ficha o los datos que viste al terminar tu compra. Si no los guardaste, revisa tu correo.',
    pendingUnknown: 'Curso',
    expires: (date: string) => `Tu acceso vence el ${date}`,
    // Cuando las clases vencen en fechas distintas se muestra la más próxima
    expiresFirst: (date: string) => `Tu primer acceso vence el ${date}`,
    expiresSoon: (days: number, date: string) =>
      days <= 0
        ? `Tu acceso vence hoy, ${date}.`
        : `Tu acceso vence en ${days === 1 ? '1 día' : `${days} días`}, el ${date}.`,
    // No se ofrece renovar. El servidor solo deja volver a comprar cuando el acceso ya venció
    buyAgainWhenExpired: 'Cuando venza puedes comprarlo otra vez.',
    // Lámina 10 del PPT de vistas editado el 16 de diciembre de 2026
    continueShort: 'Continuar',
    continueFor: (course: string) => `Continuar en ${course}`,
    moreCourses: 'Ver más cursos',
    accessOf: (mine: number, total: number, date: string) =>
      `Tienes acceso a ${mine} de ${total} ${total === 1 ? 'clase' : 'clases'}. Vence el ${date}.`,
    accessCount: (mine: number, date: string) =>
      `Tienes acceso a ${mine} ${mine === 1 ? 'clase' : 'clases'}. Vence el ${date}.`,
    // Cuando las clases vencen en fechas distintas se dice la más próxima
    accessOfFirst: (mine: number, total: number, date: string) =>
      `Tienes acceso a ${mine} de ${total} ${total === 1 ? 'clase' : 'clases'}. Tu primer acceso vence el ${date}.`,
    accessCountFirst: (mine: number, date: string) =>
      `Tienes acceso a ${mine} ${mine === 1 ? 'clase' : 'clases'}. Tu primer acceso vence el ${date}.`,
    ringBottom: 'Del curso',
    ringLabel: (course: string, percent: number) => `Completaste el ${percent} % de ${course}`,
    // Con solo una parte del curso, o sin saber cuántas clases tiene, el anillo cuenta lo que compró y no el curso
    // entero. Así quien compra una unidad también llega al 100 %
    ringBottomOwned: 'De lo comprado',
    ringLabelOwned: (course: string, percent: number) =>
      `Completaste el ${percent} % de lo que compraste de ${course}`,
    lessonsLabel: (course: string) => `Clases de ${course}`,
    lessonDone: 'Vista',
    // El enlace a Mis calificaciones en la tarjeta del curso. Las calificaciones se guardan por unidad
    grades: 'Mis calificaciones',
    gradesOfUnit: (unit: string) => `Calificaciones de ${unit}`,
    gradesFor: (title: string) => `Mis calificaciones de ${title}`,
    // Lleva a Mis compras, que es donde se pide
    refundsLink: 'Pedir una devolución',
    // La tarjeta de resumen de cada curso
    goingOn: 'Vas en',
    upNext: 'Sigue',
    allSeen: 'Ya viste todas tus clases de este curso.',
    minuteOf: (minute: number, total: number) => `min ${minute} de ${total}`,
    moreOptionsFor: (course: string) => `Más opciones de ${course}`,
    // La tabla Tus clases
    lessons: {
      title: 'Tus clases',
      count: (count: number) =>
        count === 1 ? '1 clase' : `${count} clases, primero las que llevas a medias`,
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
      quizLoading: 'Cargando',
      quizNone: 'Sin cuestionario',
      quizUnknown: 'No disponible',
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
    // Junto al nombre del instructor. De qué curso resuelve dudas
    instructorDoubts: (course: string) => `Dudas de ${course}`,
    soonBadge: 'Por vencer',
    watched: (percent: number) => `Visto ${percent} %`,
    watchedLabel: (title: string, percent: number) => `${title}, visto ${percent} %`,
    openLesson: 'Abrir la clase',
    blockHeading: (title: string) => `Unidad ${title}`,
    subjectsRegion: 'Tus cursos',
    // Salieron de Inicio el 28 de diciembre de 2026
    recommended: {
      title: 'Recomendados para ti',
      seeAll: 'Ver todos los cursos',
      see: 'Ver curso',
      line: (subject: string, lessons: number) =>
        `${subject}, ${lessons === 1 ? '1 clase' : `${lessons.toLocaleString('es-MX')} clases`}`,
    },
    // Lo que ya terminó, al final de Mis cursos (auditoría del 17 de diciembre de 2026)
    expiredTitle: 'Vencidos',
    expiredIntro: 'Accesos que ya terminaron.',
    expiredKind: {
      course: 'Curso completo',
      unit: (course: string) => `Unidad de ${course}`,
      lesson: (course: string) => `Clase de ${course}`,
    },
    expiredOn: (date: string) => `Venció el ${date}`,
    refundedOn: (date: string) => `Se devolvió el ${date}`,
    revokedOn: (date: string) => `Terminó el ${date}`,
    refundedBadge: 'Devuelto',
    revokedBadge: 'Acceso retirado',
    buyAgain: 'Volver a comprar',
    buyAgainFor: (title: string) => `Volver a comprar ${title}`,
    seeCourse: 'Ver el curso',
    seeCourseFor: (title: string) => `Ver el curso de ${title}`,
    notOnSale: 'Ya no está a la venta',
  },
  // G3. Reseñas en la ficha de la materia y el botón Agendar asesoría en Mis cursos
  reviews: {
    title: 'Reseñas del curso',
    summary: (average: number, count: number) =>
      `${average.toFixed(1).replace('.', ',')} de 5, ${count === 1 ? '1 reseña' : `${count} reseñas`}`,
    listLabel: 'Lo que dicen los alumnos',
    empty: 'Todavía no hay reseñas de este curso. Quien tiene acceso a él puede dejar la primera.',
    loadFailed: 'No pudimos cargar las reseñas.',
    retry: 'Intentar de nuevo',
    ratingLabel: (rating: number) => `${rating} de 5`,
    onlyLatest: (shown: number, total: number) =>
      `Se muestran las ${shown} más recientes de ${total}.`,
    formTitle: 'Tu reseña',
    formTitleEdit: 'Editar tu reseña',
    formIntro: 'Solo la dejan quienes tienen acceso al curso. Se muestra con tu alias.',
    ratingLegend: 'Tu calificación, de 1 a 5',
    ratingOption: (rating: number) => `${rating}`,
    bodyLabel: 'Comentario, opcional',
    bodyHint: (left: number) => `Te quedan ${left} letras.`,
    submit: 'Publicar reseña',
    submitEdit: 'Guardar cambios',
    saving: 'Guardando',
    saved: 'Listo, tu reseña quedó guardada.',
    pickRating: 'Elige una calificación de 1 a 5.',
    failures: {
      unauthorized: 'Tu sesión terminó. Entra de nuevo para dejar tu reseña.',
      device: 'Tu cuenta está activa en otro dispositivo. Cámbiala a este desde Configuración.',
      no_access: 'Tu acceso a este curso ya no está vigente, así que no se puede guardar.',
      invalid_rating: 'Elige una calificación de 1 a 5.',
      invalid_text: 'El comentario puede tener hasta 600 letras.',
      failed: 'No pudimos guardar tu reseña. Inténtalo de nuevo.',
    },
  },
  booking: {
    button: 'Agendar asesoría',
    buttonFor: (instructor: string) =>
      `Agendar asesoría con ${instructor}, se abre en otra pestaña`,
  },
  toolsLock: {
    checking: 'Revisando tu acceso a las herramientas',
    checkFailedTitle: 'No pudimos comprobar tu acceso',
    checkFailedBody: 'Revisa tu conexión e intenta de nuevo. No cambia nada de lo que ya tienes.',
    retry: 'Volver a comprobar',
    apuntes: {
      id: 'apuntes-cerrado-pregrado',
      title: 'Apuntes se abre con un curso activo',
      intro:
        'Con una clase, una unidad o un curso activo, tomas apuntes en esquema y los conviertes en tarjetas.',
      points: [
        'Apuntes en esquema, con tus clases a un lado',
        'Tarjetas que salen de tus apuntes',
      ] as readonly string[],
      kept: 'Los apuntes que ya escribiste no se borran. Se quedan guardados y vuelven cuando tengas un curso activo.',
    },
    repasar: {
      id: 'repasar-cerrado-pregrado',
      title: 'Repasar se abre con un curso activo',
      intro:
        'Con una clase, una unidad o un curso activo, repasas con tarjetas el día que te toca.',
      points: [
        'Repaso espaciado que te dice qué repasar hoy',
        'Tus mazos y tus tarjetas en un solo lugar',
      ] as readonly string[],
      kept: 'Tus tarjetas y tu historial de repaso no se borran. Se quedan guardados y vuelven cuando tengas un curso activo.',
    },
    // Subir tus mazos, en Mazos. Abre con un curso activo, igual que Apuntes y Repasar (REPLANTEO_ESTRUCTURA.md)
    importar: {
      id: 'importar-cerrado-pregrado',
      title: 'Subir tus mazos se abre con un curso activo',
      intro:
        'Con una clase, una unidad o un curso activo, traes tus tarjetas de Anki o de un archivo y entran a tu repaso.',
      points: [
        'Paquetes .apkg de Anki, CSV, Excel (.xlsx) y Word (.docx)',
        'Vista previa con avisos antes de guardar',
        'Subir el mismo archivo otra vez no duplica nada',
      ] as readonly string[],
      kept: 'Los mazos que ya subiste no se borran. Siguen en Mazos y los puedes exportar cuando quieras.',
    },
    // Mazos, Buscar y Apuntes sin curso activo. Se ve y se exporta, no se crea ni se edita. Mismo criterio que el candado
    // de Repasar
    readOnly: {
      mazos: {
        id: 'mazos-consulta-pregrado',
        title: 'Tus mazos están en modo de consulta',
        body: 'Sin un curso activo puedes ver tus mazos y exportarlos. Crear mazos, editar tarjetas, subir archivos y repasar se abren con una clase, una unidad o un curso activo. Nada de lo que ya tienes se borra.',
      },
      buscar: {
        id: 'buscar-consulta-pregrado',
        title: 'Tus tarjetas están en modo de consulta',
        body: 'Sin un curso activo puedes buscar y ver tus tarjetas. Editarlas, suspenderlas, moverlas y repasar se abren con una clase, una unidad o un curso activo. Nada de lo que ya tienes se borra.',
      },
      apuntes: {
        id: 'apuntes-consulta-pregrado',
        title: 'Tus apuntes están en modo de consulta',
        body: 'Sin un curso activo puedes ver tus apuntes y buscar en ellos. Escribir, crear apuntes y sacar tarjetas de tus líneas se abren con una clase, una unidad o un curso activo. Nada de lo que ya tienes se borra.',
        // La lista vacía. Sin curso activo no se ofrece crear el primero
        empty:
          'Todavía no tienes apuntes. Los escribes cuando tengas una clase, una unidad o un curso activo.',
      },
    },
    goToStore: 'Ver cursos',
  },
  // C1. El reproductor de las clases en video
  video: {
    regionLabel: 'Reproductor de la clase',
    loading: 'Preparando tu clase',
    retry: 'Volver a cargar',
    // El botón del estado sin sesión. Regresa a la misma clase
    signIn: 'Entrar',
    states: {
      no_access: {
        title: 'Esta clase no está incluida en tu acceso',
        description: 'Cuando la tengas activa, el video aparece aquí.',
      },
      device: {
        title: 'Tu cuenta está activa en otro dispositivo',
        description:
          'Cambia la cuenta a este dispositivo desde Configuración para ver la clase aquí.',
      },
      no_video: {
        title: 'Esta clase todavía no tiene video',
        description: 'Cuando se suba, lo verás aquí.',
      },
      // La cuenta tiene una suspensión vigente (20270121000001_account_sanctions.sql). No se ofrece comprar ni reintentar
      suspended: {
        title: 'Tu cuenta está suspendida',
        description:
          'Mientras dure la suspensión no puedes ver las clases. Tus compras, tus apuntes y tus tarjetas siguen guardados. Si crees que es un error, escríbenos al correo de contacto que aparece en los Términos.',
      },
      unauthorized: {
        title: 'Tu sesión terminó',
        description: 'Entra de nuevo para ver la clase.',
      },
      not_configured: {
        title: 'El video todavía no está disponible',
        description: 'Estamos terminando de prepararlo. Intenta de nuevo más tarde.',
      },
      rate_limited: {
        title: 'Abriste la clase muchas veces seguidas',
        description: 'Espera un minuto y vuelve a cargarla.',
      },
      failed: {
        title: 'No pudimos cargar la clase',
        description: 'Revisa tu conexión e intenta de nuevo.',
      },
    },
    tampered: {
      title: 'La clase se detuvo',
      description:
        'Detectamos que la marca de agua con tu correo cambió o se quitó. Vuelve a cargar la clase para seguir viéndola.',
    },
    // El acceso terminó mientras la clase estaba abierta. No es un error de la app
    stopped: {
      check: 'Comprobar de nuevo',
      no_access: {
        title: 'Ya no puedes ver esta clase',
        description:
          'El video se detuvo aquí porque tu acceso terminó o tu cuenta tiene una suspensión. Lo que ya viste, tus apuntes y tus tarjetas siguen guardados. Comprueba de nuevo para saber cuál de las dos es y qué puedes hacer.',
      },
      device: {
        title: 'Tu cuenta se abrió en otro dispositivo',
        description:
          'El video se detuvo aquí porque la cuenta se usa en un dispositivo a la vez. Para seguir en este, cambia la cuenta desde Configuración y comprueba de nuevo.',
      },
    },
    captureShield: {
      title: 'El video se oculta mientras usas atajos de captura',
      description:
        'Vuelve solo en unos segundos. Después dale reproducir para seguir con la clase.',
    },
    fullscreen: {
      enter: 'Pantalla completa',
      exit: 'Salir de pantalla completa',
    },
    frameTitle: 'Video de la clase',
    play: 'Reproducir la clase',
    controls: {
      label: 'Controles del video',
      play: 'Reproducir',
      pause: 'Pausar',
      pauseLesson: 'Pausar la clase',
      seek: 'Avance del video',
      speed: 'Velocidad',
      speedOption: (rate: number) => `${rate.toLocaleString('es-MX')}x`,
      mute: 'Silenciar',
      unmute: 'Activar el sonido',
      back: (seconds: number) => `Retroceder ${seconds} segundos`,
      forward: (seconds: number) => `Adelantar ${seconds} segundos`,
      // Lo que se ve al dejar el puntero encima. Dice también la tecla
      backHint: (seconds: number) => `Retroceder ${seconds} segundos. Flecha izquierda o J`,
      forwardHint: (seconds: number) => `Adelantar ${seconds} segundos. Flecha derecha o L`,
      skipAmount: (seconds: number) => String(seconds),
    },
    nextLesson: {
      action: 'Siguiente clase',
      label: (title: string) => `Ir a la siguiente clase, ${title}`,
    },
    parts: {
      label: 'Partes de la clase',
      part: (number: number) => `Parte ${number}`,
    },
    staffNotice: 'Vista del equipo. Tu paso por aquí no cuenta como progreso.',
    demo: {
      title: 'Reproductor de video',
      label: 'Demostración',
      notice: 'Demostración. Esto no es el video de una clase real.',
      body: 'Aquí va el video. Mira cómo se mueve la marca de agua y cómo sigue visible en pantalla completa.',
      email: 'alumno.demostracion@ejemplo.mx',
    },
  },
  // C3. Cuestionarios de curso
  quiz: {
    sectionTitle: 'Cuestionarios',
    slotLoading: 'Cargando los cuestionarios de la clase',
    slotError: 'No pudimos cargar los cuestionarios de la clase.',
    slotRetry: 'Volver a cargar',
    start: 'Contestar',
    startFor: (title: string) => `Contestar ${title}`,
    retryShort: 'Mejorar',
    retryFor: (title: string) => `Volver a contestar ${title}`,
    lastScore: (score: number) => `Tu último resultado ${score.toLocaleString('es-MX')} %`,
    lastDone: 'Ya lo contestaste',
    questions: (count: number) => (count === 1 ? '1 pregunta' : `${count} preguntas`),
    timeLimit: (minutes: number) => `${minutes} min de tiempo`,
    scopeBlock: 'De toda la unidad',
    scopeSubject: 'De todo el curso',
    draftBadge: 'Borrador, solo lo ves tú',
    hiddenBadge: 'Escondido',
    loading: 'Cargando el cuestionario',
    errorTitle: 'No pudimos cargar el cuestionario',
    errorBody: 'Revisa tu conexión e intenta de nuevo.',
    retry: 'Volver a cargar',
    noAccessTitle: 'Este cuestionario no está incluido en tu acceso',
    noAccessBody:
      'Para contestarlo necesitas la clase, la unidad o el curso a los que pertenece. Si ya los tienes, puede que tu instructor lo haya retirado.',
    goToStore: 'Ver cursos',
    deviceTitle: 'Tu cuenta está activa en otro dispositivo',
    deviceBody:
      'Para contestar aquí, cambia la cuenta a este dispositivo desde Configuración, Dispositivos.',
    devicesLink: 'Ir a Dispositivos',
    unauthorizedTitle: 'Entra para contestar el cuestionario',
    unauthorizedBody: 'Tu sesión terminó. Entra de nuevo.',
    signIn: 'Entrar',
    emptyTitle: 'Este cuestionario todavía no tiene preguntas',
    emptyBody: 'Vuelve más tarde.',
    back: 'Volver',
    backToLesson: 'Volver a la clase',
    backToCourses: 'Ir a Mis cursos',
    questionOf: (n: number, total: number) => `Pregunta ${n} de ${total}`,
    questionNumber: (n: number) => `Pregunta ${n}`,
    kindSingle: 'Elige una respuesta',
    kindMultiple: 'Elige todas las que apliquen',
    kindTrueFalse: 'Verdadero o falso',
    kindFill: 'Escribe la respuesta',
    fillLabel: 'Tu respuesta',
    openNotice: 'Esta pregunta no cuenta para tu calificación.',
    answered: (done: number, total: number) => `Contestaste ${done} de ${total}`,
    unansweredNote: (count: number) =>
      count === 1
        ? 'Te falta 1 pregunta por contestar.'
        : `Te faltan ${count} preguntas por contestar.`,
    submit: 'Enviar respuestas',
    submitting: 'Enviando',
    timeLeft: 'Tiempo restante',
    /** Solo mientras el envío automático falla por la conexión. Al llegar, la pantalla cambia al resultado */
    timeUpRetrying:
      'Se acabó el tiempo y no pudimos enviar tus respuestas. Siguen aquí y lo volvemos a intentar solos. Revisa tu conexión.',
    submitErrorFailed: 'No pudimos enviar tus respuestas. Revisa tu conexión e intenta de nuevo.',
    submitErrorRate: 'Enviaste muchos intentos seguidos. Espera unos minutos.',
    submitErrorStart: 'Tu intento ya no está vigente. Vuelve a empezar.',
    submitErrorAlready:
      'Ya enviaste este intento. Si lo enviaste desde otra pestaña, ahí quedó tu resultado. También puedes empezar de nuevo.',
    submitErrorInvalid: 'Alguna respuesta no es válida. Revísalas e intenta de nuevo.',
    submitErrorDevice:
      'Tu cuenta está activa en otro dispositivo. Cámbiala a este desde Configuración, Dispositivos.',
    submitErrorNoAccess: 'Ya no tienes acceso a este cuestionario.',
    submitErrorUnauthorized: 'Tu sesión terminó. Entra de nuevo para enviar.',
    restart: 'Empezar de nuevo',
    resultTitle: 'Resultado',
    score: (percent: string) => `${percent} %`,
    scoreSummary: (correct: number, graded: number) =>
      graded === 1
        ? `${correct} de 1 pregunta correcta`
        : `${correct} de ${graded} preguntas correctas`,
    noScore: 'Este cuestionario no tiene preguntas que se califiquen.',
    openCount: (count: number) =>
      count === 1
        ? '1 pregunta abierta, no cuenta para tu calificación'
        : `${count} preguntas abiertas, no cuentan para tu calificación`,
    lateNotice:
      'Enviaste fuera de tiempo, así que esta vez no suma calificación. Puedes volver a intentarlo.',
    retryQuiz: 'Intentar de nuevo',
    reviewTitle: 'Revisa tus respuestas',
    statusCorrect: 'Correcta',
    statusIncorrect: 'Incorrecta',
    statusUnanswered: 'Sin contestar',
    statusOpen: 'Abierta',
    yourAnswer: 'Tu respuesta',
    noAnswer: 'Sin respuesta',
    correctAnswer: 'Respuesta correcta',
    correctAnswers: 'Respuestas correctas',
    explanation: 'Explicación',
    optionLabel: (letter: string, text: string) => `${letter}. ${text}`,
    trueLabel: 'Verdadero',
    falseLabel: 'Falso',
    // Pantalla de inicio. El intento y el reloj empiezan al dar Empezar, no al abrir la pantalla
    intro: {
      kicker: 'Cuestionario',
      noTimeLimit: 'Sin límite de tiempo',
      timedRule:
        'El tiempo empieza a correr cuando das Empezar y no se puede pausar. Si se acaba con el cuestionario abierto, se envía lo que lleves contestado. Si lo cierras, el tiempo sigue corriendo y lo que no enviaste no cuenta.',
      untimedRule:
        'Tus respuestas se guardan en este dispositivo mientras contestas. Puedes salir y continuar después.',
      start: 'Empezar',
      starting: 'Abriendo',
      resume: 'Continuar',
      restart: 'Empezar de nuevo',
      savedAnswers: (count: number, date: string) =>
        count === 1
          ? `Tienes 1 respuesta guardada en este dispositivo, del ${date}.`
          : `Tienes ${count} respuestas guardadas en este dispositivo, del ${date}.`,
      running: (clock: string) =>
        `Tienes un intento en curso. Te quedan ${clock} y el tiempo sigue corriendo.`,
      runningEstimated: (clock: string) =>
        `Tienes un intento en curso en este dispositivo. Te quedan cerca de ${clock} y el tiempo sigue corriendo.`,
      runningExpired:
        'Se acabó el tiempo de tu intento en curso. Quedó registrado sin las respuestas que no enviaste. Puedes empezar uno nuevo.',
      runningSaved: (count: number) =>
        count === 1
          ? 'Guardamos 1 respuesta tuya en este dispositivo.'
          : `Guardamos ${count} respuestas tuyas en este dispositivo.`,
      restartTimedNote: 'Empezar de nuevo borra tus respuestas guardadas. El reloj no se reinicia.',
      openFailed: 'No pudimos abrir el cuestionario. Revisa tu conexión e intenta de nuevo.',
      resultsLabel: 'Tus resultados',
      bestLabel: 'Tu mejor resultado',
      lastLabel: 'Tu último resultado',
      attemptsLabel: 'Intentos enviados',
      noScoreValue: 'Sin calificación',
      neverTaken: 'Todavía no contestas este cuestionario.',
      localLastLabel: 'Tu último resultado en este dispositivo',
      localLastNote:
        'No pudimos leer tu historial del servidor. Este dato está guardado solo en este dispositivo.',
      restoredNotice: (count: number) =>
        count === 1
          ? 'Recuperamos 1 respuesta que tenías guardada en este dispositivo.'
          : `Recuperamos ${count} respuestas que tenías guardadas en este dispositivo.`,
    },
    // Historial de intentos, leído del servidor. Solo fecha y calificación, nunca las respuestas
    history: {
      title: 'Tus intentos',
      empty: 'Aquí verás cada intento que envíes, con su fecha y su calificación.',
      unavailable: 'No pudimos leer tus intentos. Vuelve a cargar más tarde.',
      row: (correct: number, graded: number) =>
        graded === 1 ? `${correct} de 1 correcta` : `${correct} de ${graded} correctas`,
      ungraded: 'Sin preguntas calificadas',
      late: 'Fuera de tiempo',
      older: (count: number) =>
        count === 1 ? 'Ver 1 intento anterior' : `Ver ${count} intentos anteriores`,
      truncated: (shown: number, total: number) =>
        `Se muestran los ${shown} intentos más recientes de ${total}.`,
      gradesLink: 'Ver mis calificaciones de la unidad',
    },
    // Mis calificaciones de una unidad
    grades: {
      title: 'Mis calificaciones',
      lead: (course: string) => `Tus cuestionarios de ${course}, con cada intento que has enviado.`,
      loading: 'Cargando tus calificaciones',
      summary: (done: number, total: number) =>
        total === 1
          ? `Contestaste ${done} de 1 cuestionario de esta unidad.`
          : `Contestaste ${done} de ${total} cuestionarios de esta unidad.`,
      listLabel: 'Cuestionarios de la unidad',
      emptyTitle: 'Esta unidad todavía no tiene cuestionarios para ti',
      emptyBody: 'Cuando contestes uno, aquí verás tus calificaciones.',
      notTaken: 'Sin contestar',
      bestLabel: 'Mejor',
      lastLabel: 'Último',
      attempts: (count: number) => (count === 1 ? '1 intento' : `${count} intentos`),
      lastDate: (date: string) => `Último intento el ${date}`,
      /** Sigue a Ver intentos para el lector de pantalla */
      attemptsOf: (title: string) => `de ${title}`,
      seeAttempts: 'Ver intentos',
      noLongerOpen: 'Ya no puedes abrir este cuestionario. Tus calificaciones se conservan.',
      unavailableTitle: 'Tus calificaciones por unidad todavía no están disponibles',
      unavailableBody: 'Mientras tanto, cada cuestionario te muestra tus intentos al abrirlo.',
      noAccessTitle: 'No encontramos esta unidad',
      noAccessBody: 'Revisa el enlace o entra desde una de tus clases.',
      unauthorizedTitle: 'Entra para ver tus calificaciones',
      errorTitle: 'No pudimos cargar tus calificaciones',
    },
  },
} as const;
