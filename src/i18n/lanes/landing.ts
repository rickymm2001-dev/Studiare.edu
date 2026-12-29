// Textos del carril Interfaz. Portada de venta, marca y textos de pregrado (bloques G1). Registrado en es-MX.ts bajo t.lanes.landing, para
// que los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú,
// sin prometer calificaciones ni resultados. Ningún precio va escrito aquí. Viven en product_prices y la tienda los muestra
export const landingLaneText = {
  /** Portada de venta de la construcción de pregrado, replanteo del 10 de diciembre de 2026 (docs/REPLANTEO_ESTRUCTURA.md).
   *  Vende el estudio completo y sus tres herramientas. Los precios salen siempre de la base. Solo promete lo que ya
   *  existe, y lo que no (simulador con IA) va marcado como próximamente */
  pregrado: {
    documentTitle: 'Ciencias básicas de medicina, con clases, cuestionarios y repaso',
    title: 'Estudia ciencias básicas con repetición espaciada, apuntes y simuladores.',
    /** El titular mientras el simulador de parcial está apagado (bandera partialExam). No promete lo que no se ve */
    titleWithoutExam: 'Estudia ciencias básicas con repetición espaciada, apuntes y cuestionarios.',
    subtitle:
      'Aprende mejor en menos tiempo.\nDomina las ciencias básicas con un método diseñado para que comprendas a fondo y el conocimiento se quede contigo.',
    catalogCta: 'Ver cursos y precios',
    cta: 'Crear cuenta gratis',
    facts: ['Pago único por curso', 'En tu teléfono y en tu computadora', 'Acceso por 12 meses'],
    factsLabel: 'Lo básico de tu compra',
    nav: {
      label: 'Secciones de la portada',
      catalog: 'Tienda',
      method: 'Nuestro método',
      plans: 'Planes',
      faq: 'Preguntas',
      blog: 'Blog',
      about: '¿Quiénes somos?',
      login: 'Entrar',
      signUp: 'Crear cuenta',
    },
    /** La composición del héroe, hecha en HTML. Todo es ilustrativo y va marcado. Se sustituye por capturas reales */
    classArt: {
      label: 'Cómo se ve una clase, con su video, una nota y una tarjeta de repaso',
      note: 'Ilustración con datos de ejemplo.',
      lessonTitle: 'Glucólisis, paso a paso',
      lessonTime: '12:40',
      lessonLength: '24:10',
      card: {
        question: '¿En qué parte de la célula ocurre la glucólisis?',
        /** Los cuatro botones del repaso. El tono decide el color de cada uno */
        actions: [
          ['Otra vez', 'plain'],
          ['Difícil', 'ink'],
          ['Bien', 'sky'],
          ['Fácil', 'sky'],
        ],
      },
      noteBox: {
        label: 'Tu nota',
        minute: 'Minuto 12:40',
        text: 'Al inicio se gastan 2 ATP y al final se obtienen 4.',
        action: 'Hacer tarjeta',
      },
    },
    subjectsLabel: 'Materias',
    /**
     * Respaldo de la franja de materias, solo para cuando el catálogo no carga. Con el catálogo a la mano la franja
     * sale de las materias publicadas y de los cursos próximos del servidor (SubjectsBand). Aquí van solo las dos
     * materias que la portada destaca y la que viene. El segundo valor marca la que todavía no abre
     */
    subjectsFallback: [
      ['Biología celular y molecular', false],
      ['Bioquímica', false],
      ['Investigación', true],
    ],
    subjectSoon: '(próximamente)',
    catalog: {
      title: 'Estudia a tu ritmo, según tus necesidades.',
      intro:
        'Cada curso incluye clases en video, y varios traen cuestionarios para comprobar lo que aprendiste',
      // Igual que el catálogo de antes. Con OXXO o SPEI el acceso no es inmediato
      perks: '🔒 Pago seguro · ⚡ Acceso en cuanto se confirma tu pago',
      /** Renglón de la tarjeta. Las clases se cuentan del catálogo y los meses salen de la oferta de la base */
      cardLessons: (lessons: number) =>
        lessons === 1 ? '1 clase en video' : `${String(lessons)} clases en video`,
      cardQuiz: 'Cuestionario',
      cardAccess: (months: number) =>
        months === 1 ? 'Acceso 1 mes' : `Acceso ${String(months)} meses`,
      perLesson: 'Por clase',
      perLessonFrom: 'Por clase, desde',
      perBlockFrom: 'Por unidad, desde',
      fullCourse: 'Curso completo',
      notForSale: 'Sin venta por ahora',
      /** Tarjeta de un curso próximo. El porcentaje llega del servidor, nunca de aquí */
      soon: 'Próximamente…',
      soonSubject: 'Investigación',
      earlyLead: 'Regístrate anticipadamente',
      earlyJoin: 'y obtén',
      earlyDiscount: (pct: number) => `${pct.toLocaleString('es-MX')}% de descuento`,
      more: '+ Ver más cursos',
      /** Los textos de CatalogSlot, que se conserva sin usarse en la portada */
      subjectsLabel: 'Materias disponibles',
      regionLabel: 'Cursos destacados',
      loading: 'Cargando los cursos',
      errorTitle: 'No pudimos cargar los cursos',
      errorBody: 'Revisa tu conexión e intenta de nuevo. También puedes verlos en el catálogo.',
      retry: 'Volver a cargar',
      /** Nombre de la lista de bloques de una materia, para quien navega con lector de pantalla */
      blocksLabel: (subject: string) => `Unidades de ${subject}`,
      blockLessons: (lessons: number) => (lessons === 1 ? '1 clase' : `${lessons} clases`),
      seeSubjectFor: (subject: string) => `Ver el curso, ${subject}`,
      /** Lo que dice el renglón de conteos mientras la lista de bloques está cerrada */
      seeBlocks: 'Ver unidades',
      seeBlocksAndPrices: 'Ver unidades y precios',
      /** Un bloque sin precio propio dentro de una materia que sí se vende */
      blockWithSubject: 'Con el curso completo',
      /** Aviso único cuando la vitrina todavía no trae ningún precio */
      notOnSaleYet:
        'Todavía no abrimos la venta de estos cursos. Mientras tanto puedes ver qué trae cada uno, unidad por unidad.',
      placeholderBadge: 'Próximamente',
      placeholderTitle: 'Los cursos se abren pronto',
      placeholderText: 'Crea tu cuenta hoy y entra a ver las clases en cuanto abramos la tienda.',
      all: 'Ver todos los cursos',
    },
    /** Sección Instructores. Solo dice quién da cada materia, sin semblanzas que nadie ha escrito */
    instructors: {
      title: '¿Quiénes somos?',
      intro: 'Cada curso lo prepara y lo explica su instructor, de principio a fin.',
    },
    /** Dos renglones, partidos como en el diseño */
    toolsTitle: ['Todo para dominar el tema,', 'sin cambiar de pestaña'],
    /** Dos renglones. El segundo cierra con la frase resaltada y el punto */
    toolsIntro: [
      'Olvídate de saltar entre cuadernos, documentos y aplicaciones.',
      'Entiende el tema, guarda tus apuntes, repasa y practica',
    ],
    toolsIntroStrong: 'en un solo lugar',
    mocksNote: 'Ilustraciones con datos de ejemplo.',
    soonBadge: 'Próximamente',
    tools: {
      spaced: {
        title: 'Repetición espaciada',
        lead: 'Tu repaso diario, resuelto en minutos.',
        body: 'El sistema te muestra qué necesitas reforzar para que retengas lo estudiado sin saturarte.',
        mock: {
          label: 'Ejemplo de repaso de hoy',
          heading: 'Tu repaso',
          rows: [
            ['Glucólisis', 'Toca hoy'],
            ['Ciclo de Krebs', 'Toca mañana'],
            ['Cadena respiratoria', 'Toca en unos días'],
          ],
        },
      },
      notes: {
        title: 'Toma notas, haz tarjetas',
        lead: 'Tomas apuntes junto al video',
        body: 'Escribes mientras ves la clase. Marcas la idea y ya está en tu repaso, sin copiarla dos veces.',
        mock: {
          label: 'Ejemplo de notas junto al video',
          heading: 'Notas de la clase',
          lines: [
            ['2:10', 'La hexoquinasa fosforila la glucosa\ny la atrapa en la célula.', false],
            ['5:40', 'La PFK-1 controla la velocidad de la vía.', false],
            ['9:10', 'Resultado neto por glucosa:\n2 piruvatos, 2 ATP y 2 NADH.', true],
          ],
          made: 'Tarjeta creada',
        },
      },
      simulators: {
        /** Describe el simulador de parcial que ya existe (docs/SIMULADOR_DE_PARCIAL.md). Solo sale con partialExam */
        title: 'Simulador de parcial',
        lead: 'Un examen contra reloj antes de tu parcial.',
        body: 'Lo armas con las preguntas que tu instructor ya publicó en las clases de tu curso y lo contestas con el reloj a la vista. Al entregar ves tus aciertos y la explicación de cada pregunta, y puedes mandar tus fallas a tarjetas.',
        mock: {
          label: 'Ejemplo de un simulador de parcial',
          heading: 'Simulador de Bioquímica',
          timeLeft: 'Tiempo restante',
          time: '38:12',
          question: '¿Dónde se lleva a cabo la glucólisis?',
          options: ['Mitocondria', 'Citosol', 'Núcleo'],
          selected: 1,
          level: 'Nivel de dificultad con IA',
        },
      },
    },
    methodTitle: 'Así es una clase en Studiare',
    methodIntro:
      'Todo pasa en la misma pantalla. Primero entiendes, luego compruebas qué te quedó y al final lo fijas con repasos cortos.',
    method: [
      ['Ves la clase', 'El video del tema, con su temario a un lado, cuando y donde quieras.'],
      [
        'Tomas notas y haces tarjetas ahí mismo',
        'Escribes junto al video y marcas lo importante para volverlo tarjeta, sin salir de la clase.',
      ],
      [
        'Contestas el cuestionario',
        'Preguntas de esa misma clase. Al enviar ves qué acertaste y cuál era la respuesta, y lo que fallas se vuelve tarjeta.',
      ],
      [
        'Repasas unos minutos al día',
        'El repaso espaciado te dice qué tarjetas tocan hoy, para que lo aprendido dure.',
      ],
    ],
    plans: {
      title: 'Planes para estudiar con más herramientas',
      intro: 'Elige el que se ajuste a lo que necesitas. Cancelas cuando quieras.',
      regionLabel: 'Planes por suscripción',
      loading: 'Cargando precio',
      pricePending: 'Precio disponible pronto',
      errorBody: 'No pudimos cargar los precios. Intenta de nuevo en unos minutos.',
      retry: 'Volver a cargar',
      perMonth: (price: string) => `${price} al mes`,
      perYear: (price: string) => `${price} al año`,
      taxIncluded: 'IVA incluido. Se renueva solo hasta que lo canceles.',
      choose: (plan: string) => `Crear cuenta para elegir ${plan}`,
      chooseShort: 'Crear cuenta',
      tiers: {
        pro: {
          name: 'Pro',
          summary: 'Repaso y apuntes.',
          items: ['Repaso espaciado con tus tarjetas', 'Apuntes junto a tus clases'],
        },
        max: {
          name: 'Max',
          summary: 'Lo de Pro, más IA y simuladores.',
          items: [
            'Todo lo de Pro',
            'Inteligencia artificial para redactar tus tarjetas',
            'Simuladores de parcial',
          ],
        },
        ultra: {
          name: 'Ultra',
          summary: 'Todos los cursos, asesorías e IA.',
          items: [
            'Todos los cursos',
            'Asesorías con tu instructor',
            'Todas las herramientas con IA',
          ],
        },
      },
    },
    /** Sección Todo tu estudio en una sola pantalla (lámina 12 del rediseño). Una imagen de la pantalla de la clase */
    screens: {
      title: 'Todo tu estudio en una sola pantalla',
      intro:
        'Un espacio limpio y sin distracciones donde ves tu clase en video, ubicas cada tema con su duración exacta y avanzas a tu propio ritmo.',
      alt: 'La pantalla de una clase de Studiare. Arriba tu ruta para dominar la clase con el temporizador de enfoque, a la izquierda el video de Glucólisis y a la derecha tus apuntes con el minuto guardado y la pestaña de tarjetas',
      note: 'Imagen de muestra de una clase de Bioquímica.',
    },
    /** Invita y gana créditos. Apagada hasta que existan los créditos (E3). Las reglas son las de docs/PLAN_PREGRADO.md */
    referral: {
      title: 'Estudia con tus amigos y gana créditos',
      intro:
        'Cuando alguien compra con tu enlace, tú recibes en créditos el 10 % de lo que pagó. Los usas para pagar menos en tu siguiente curso.',
      cta: 'Crear cuenta e invitar',
      mock: {
        label: 'Ejemplo del saldo de créditos por invitar',
        heading: 'Tus créditos',
        balance: '120 disponibles',
        rows: [
          ['Un amigo compró un curso', '+120', 'Disponible'],
          ['Una amiga compró una unidad', '+45', 'Llega en 4 días'],
        ],
        note: 'Ilustración con datos de ejemplo.',
      },
      steps: [
        [
          'Comparte tu enlace',
          'Lo encuentras en tu cuenta, en Invitar. Mándalo al grupo de tu generación o a quien quieras.',
        ],
        [
          'Tu amigo se registra y compra',
          'Crea su cuenta desde tu enlace y elige la clase, la unidad o el curso que necesita.',
        ],
        [
          'Tú recibes créditos',
          'Llegan cuando terminan los 7 días para devolver su compra. Cada uno vale 1 peso.',
        ],
      ],
      rules:
        'Los créditos duran 12 meses, sirven para clases y cursos, y no se cambian por dinero. Si tu amigo pide su devolución, esos créditos no se entregan.',
    },
    faqTitle: 'Antes de comprar',
    faqIntro: 'Lo que conviene saber antes de pagar tu primera clase.',
    faq: [
      [
        '¿Cuánto tiempo tengo acceso?',
        'Doce meses desde el día de tu compra. Ves las clases las veces que quieras durante ese tiempo.',
      ],
      [
        '¿Cómo pago?',
        'Con tarjeta, en OXXO o por transferencia SPEI. Es un solo pago, y tu acceso se activa solo en cuanto se confirma.',
      ],
      [
        '¿Puedo comprar solo una clase?',
        'Sí. Puedes comprar una clase suelta, una unidad o el curso completo. Cada opción muestra su precio antes de pagar.',
      ],
      [
        '¿Y si no es para mí?',
        'Puedes pedir tu devolución en los primeros días si casi no has visto el curso. Las condiciones exactas están en la política de devoluciones.',
      ],
      [
        '¿En cuántos dispositivos lo uso?',
        'En los que quieras, por ejemplo tu teléfono y tu computadora, con una sola sesión abierta a la vez. Si entras en otro, se cierra en el anterior. Es una página web que funciona completa en el navegador, y si quieres la instalas como app.',
      ],
      [
        '¿Me aseguran una calificación?',
        'No. Te damos clases, práctica y repaso para que estudies mejor, y el resultado depende de tu estudio y de tu curso.',
      ],
    ],
    refundsLink: 'Leer la política de devoluciones',
    finalTitle: 'Empieza por el tema que hoy se te complica',
    finalText:
      'Crear tu cuenta es gratis. Ves los cursos y sus precios, y pagas solo cuando eliges.',
    footer: {
      sections: 'Secciones',
      legal: 'Legal',
      account: 'Tu cuenta',
      refunds: 'Política de devoluciones',
    },
  },
  /** Inicio del alumno en pregrado, sin simuladores ni preguntas del ENARM */
  home: {
    lead: (due: number) =>
      due === 0
        ? 'Vas al día con tus repasos. Hoy es buen momento para avanzar con tu siguiente clase.'
        : due === 1
          ? 'Hoy te toca 1 tarjeta. Unos minutos y sigues con tu clase.'
          : `Hoy te tocan ${due.toLocaleString('es-MX')} tarjetas. Unos minutos y sigues con tu clase.`,
  },
  /** Calendario del alumno en pregrado, sin examen, plan por semanas ni simuladores */
  calendar: {
    heroLead: 'Los repasos que ya están programados y lo que has estudiado, día por día.',
    /**
     * Lo que un día de pregrado dice que hiciste. Sin preguntas ni sesiones, que son del ENARM. Las clases y los
     * cuestionarios salen de las marcas de estudio de este dispositivo, que dicen si hubo y no cuántos
     */
    day: {
      lessonShort: 'Clase',
      lessonLong: 'Clase vista',
      quizShort: 'Cuestionario',
      quizLong: 'Cuestionario enviado',
      cards: (cards: number) =>
        cards === 1
          ? 'Repasaste 1 tarjeta.'
          : `Repasaste ${cards.toLocaleString('es-MX')} tarjetas.`,
      lesson: 'Viste al menos una clase.',
      quiz: 'Enviaste al menos un cuestionario.',
      minutes: (minutes: number) =>
        minutes === 1
          ? 'Estudiaste 1 minuto.'
          : `Estudiaste ${minutes.toLocaleString('es-MX')} minutos.`,
    },
    legendDone: 'Lo que ya hiciste',
    legend:
      'Los días pasados muestran lo que hiciste. Las clases y los cuestionarios son los que registró este dispositivo. Los que vienen muestran lo que se proyecta con tu repaso de hoy, que cambia si repasas más o menos.',
    /** El archivo .ics de pregrado. Lleva los repasos programados, sin exámenes */
    export: {
      title: 'Tus repasos en tu calendario',
      action: 'Llevar mis repasos a mi calendario (.ics)',
      hint: 'Se baja un archivo que abren Google Calendar, Apple Calendario y Outlook, con los repasos programados como están hoy. Si repasas antes o después las fechas se mueven, así que puedes bajarlo otra vez cuando quieras.',
      empty: 'Todavía no hay repasos programados que llevar a tu calendario.',
      eventTitle: (cards: number) =>
        cards === 1
          ? 'Studiare. 1 tarjeta por repasar'
          : `Studiare. ${cards.toLocaleString('es-MX')} tarjetas por repasar`,
      eventDescription:
        'Repasos programados en Studiare. La cifra es la del día en que bajaste el archivo.',
      fileName: 'studiare-repasos.ics',
    },
  },
  /** Progreso del alumno en pregrado */
  progress: {
    description:
      'Tus días seguidos de estudio, cuántas tarjetas repasas, cuánto estudias y la carga de repaso que viene.',
    /**
     * Los días seguidos de estudio de pregrado. Un día cuenta con cualquiera de tres cosas. A la vista no se le dice
     * racha, palabra que en pregrado sigue reservada a lo del ENARM (tests/e2e/pregrado/sinEnarm.spec.ts)
     */
    streak: {
      title: 'Días seguidos de estudio',
      days: (days: number) => (days === 1 ? '1 día' : `${days.toLocaleString('es-MX')} días`),
      best: (days: number) =>
        days === 1
          ? 'Tu mejor marca es de 1 día.'
          : `Tu mejor marca es de ${days.toLocaleString('es-MX')} días seguidos.`,
      rule: 'Un día cuenta si repasas al menos una tarjeta, ves al menos un minuto de una clase o envías un cuestionario. Con una de las tres cosas basta.',
      deviceNote:
        'Las clases que viste en otro dispositivo se suman al abrir esta pantalla. Los cuestionarios cuentan en el dispositivo donde los envías.',
      todayTitle: 'Hoy',
      todayDone: 'Hoy ya cuenta.',
      todayPending: 'Hoy todavía no cuenta. Te falta una de las tres cosas.',
      items: {
        cards: 'Repasar tarjetas',
        lesson: 'Ver una clase',
        quiz: 'Enviar un cuestionario',
      },
      done: 'Hecho hoy',
      pending: 'Pendiente hoy',
    },
  },
} as const;
