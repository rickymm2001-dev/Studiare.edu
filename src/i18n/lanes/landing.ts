// Textos del carril Interfaz. Portada de venta, marca y textos de pregrado (bloques G1). Registrado en es-MX.ts bajo t.lanes.landing, para
// que los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú,
// sin prometer calificaciones ni resultados. Ningún precio va escrito aquí. Viven en product_prices y la tienda los muestra
export const landingLaneText = {
  /**
   * Portada de venta de pregrado, la de la maqueta que Ricardo aprobó (1 de enero de 2027). Un bloque por sección, en el
   * orden en que se leen. Solo promete lo que ya existe. Los precios, las materias, las clases que trae cada una y los
   * meses de acceso salen del catálogo, nunca de aquí. Las cifras del equipo viven en
   * src/features/landing/portada/figures.ts
   */
  pregrado: {
    documentTitle: 'Ciencias básicas de medicina, con clases, cuestionarios y repaso',
    /** Los dos botones que se repiten en la página, siempre con el mismo nombre */
    cta: 'Crear cuenta gratis',
    catalogCta: 'Ver cursos y precios',
    /** El pie de las capturas. Son pantallas reales y lo que se ve dentro es de ejemplo. Va una vez por sección */
    shotsNote: 'Capturas reales de Studiare, con datos de ejemplo.',
    nav: {
      label: 'Secciones de la portada',
      home: 'Studiare, ir al inicio de la página',
      tour: 'Cómo se ve',
      subjects: 'Materias',
      tools: 'Funciones',
      plans: 'Planes',
      faq: 'Preguntas',
      blog: 'Blog',
      invite: 'Invita y gana',
      login: 'Entrar',
      openMenu: 'Abrir el menú',
      closeMenu: 'Cerrar el menú',
      menuLabel: 'Menú de la portada',
    },
    hero: {
      /** Dos renglones. Juntos son el titular, que también va en la imagen para compartir */
      titleLines: ['Lo que estudias hoy,', 'que se te quede.'],
      lead: 'Ciencias básicas de medicina con clases en video, apuntes, cuestionarios y repaso espaciado, en un solo lugar.',
      note: 'El visor de clase de Studiare, en captura real con datos de ejemplo.',
    },
    tour: {
      title: 'Recorre Studiare por dentro',
      intro: 'Cuatro pantallas reales que pasan solas. Toca la que quieras ver.',
      tabsLabel: 'Pantallas del recorrido',
      play: 'Reproducir el recorrido',
      pause: 'Pausar el recorrido',
      screens: {
        review: {
          label: 'Repaso',
          text: 'Las tarjetas que te tocan hoy y cuatro botones para decir qué tan bien las recordaste.',
        },
        decks: {
          label: 'Mazos',
          text: 'Los mazos que importas y los que creas a mano, en el mismo lugar.',
        },
        notes: {
          label: 'Apuntes',
          text: 'Escribes en esquema y vuelves tarjeta cualquier línea con una marca.',
        },
        calendar: {
          label: 'Calendario',
          text: 'Tus clases, tus exámenes y los repasos de cada día, cada materia con su color.',
        },
      },
    },
    subjects: {
      title: 'Elige tu materia',
      intro:
        'Cada materia es un curso. Toca una y ve su temario, cuántas clases trae y cuánto cuesta.',
      listLabel: 'Materias de Studiare',
      /** Lo que trae cada materia, contado del catálogo */
      count: (lessons: number, units: number) =>
        `${lessons.toLocaleString('es-MX')} ${lessons === 1 ? 'clase' : 'clases'} en ${units.toLocaleString('es-MX')} ${
          units === 1 ? 'unidad' : 'unidades'
        }`,
      soon: 'Próximamente',
      soonHint: 'Ya puedes registrarte.',
      loading: 'Cargando las materias',
      emptyTitle: 'Los cursos se abren pronto',
      emptyText: 'Crea tu cuenta hoy y entra a ver las clases en cuanto abramos la tienda.',
      errorTitle: 'No pudimos cargar las materias',
      errorText: 'Revisa tu conexión e intenta de nuevo. También puedes verlas en la tienda.',
      retry: 'Volver a cargar',
    },
    tools: {
      title: 'Todo para dominar el tema, sin cambiar de pestaña',
      intro:
        'Olvídate de saltar entre cuadernos, documentos y aplicaciones. Aquí ves el tema, lo apuntas, lo repasas y lo practicas.',
      cardsLabel: 'Lo que haces en Studiare',
      cards: {
        lesson: {
          title: 'La clase en video, con su temario',
          text: 'El video del tema y el temario de la unidad a un lado. Marcas cada clase como vista y avanzas a tu ritmo.',
        },
        minuteNotes: {
          title: 'Apuntes que guardan el minuto',
          text: 'Escribes junto al video y cada apunte recuerda en qué minuto lo tomaste. Un clic y la clase se abre justo ahí.',
        },
        noteCards: {
          title: 'Tarjetas desde tu apunte',
          text: 'Marcas la idea con el botón Crear tarjeta o escribes >> entre la pregunta y la respuesta. Queda en tu repaso sin copiarla dos veces.',
        },
        review: {
          title: 'Repaso espaciado',
          text: 'Tu repaso diario, resuelto en minutos. Studiare te muestra las tarjetas que te tocan hoy, para que refuerces sin saturarte.',
        },
        quiz: {
          title: 'Cuestionarios de la misma clase',
          text: 'Varias clases traen su cuestionario. Al enviarlo ves tus aciertos y la respuesta correcta, y tus fallas se vuelven tarjetas.',
        },
        progress: {
          title: 'Tu progreso, a la vista',
          text: 'Ves cuántos días seguidos llevas, cuántas tarjetas repasaste, cuánto tiempo estudiaste y las tarjetas que te tocan esta semana.',
        },
      },
    },
    /** La tira bajo las seis tarjetas. Qué compras, cómo pagas y qué pasa después */
    benefits: {
      label: 'Compra y acceso',
      level: {
        title: 'Clase, unidad o curso completo',
        text: 'Compras solo lo que necesitas, desde una clase suelta.',
      },
      payment: {
        title: 'Un solo pago con tarjeta, OXXO o SPEI',
        text: 'Pagas una vez por lo que eliges. Tu acceso se activa en cuanto se confirma.',
      },
      /** Los meses salen de las ofertas del catálogo. Si no todas duran lo mismo, o no hay catálogo, va el otro texto */
      access: {
        title: (months: number) =>
          months === 1 ? 'Acceso por 1 mes' : `Acceso por ${String(months)} meses`,
        text: 'Cuentan desde el día de tu compra.',
        titleByCourse: 'Sabes cuánto dura tu acceso',
        textByCourse: 'Cada curso lo dice antes de que pagues y cuenta desde el día de tu compra.',
      },
      support: {
        title: 'Dudas por WhatsApp en algunos cursos',
        text: 'La ficha de cada curso te dice si lo incluye.',
      },
      refund: {
        title: 'Devolución en los primeros 7 días',
        text: 'Si viste menos del 10\u00a0% de lo que compraste.',
        link: 'Leer la política de devoluciones',
      },
      /** Solo sale con un curso próximo que anuncie el servidor, y con su nombre */
      soon: {
        title: (course: string) => `${course}, próximamente`,
        text: 'Ya puedes ver de qué tratará.',
        link: 'Registrarme desde su página',
      },
    },
    moments: {
      title: 'En clase, en tu repaso y antes del examen',
      tabsLabel: 'Momentos de estudio',
      items: {
        class: {
          title: 'Mientras ves la clase',
          hint: 'Apuntes, tarjetas y dudas junto al video.',
          text: 'Tomas apuntes junto al video, creas una tarjeta con un botón y guardas tus dudas ahí mismo.',
        },
        review: {
          title: 'Tu repaso de hoy',
          hint: 'Unos minutos al día, tarjeta por tarjeta.',
          text: 'Repasas unos minutos al día. Si una tarjeta no te queda clara, desde ella vuelves al minuto de la clase.',
        },
        decks: {
          title: 'Con tus propios mazos',
          hint: 'Los que importas y los que escribes tú.',
          text: 'Importas las tarjetas que ya tienes en Anki o en Quizlet, o las escribes a mano. Son privadas, solo las ves tú.',
        },
        exam: {
          title: 'Antes de tu examen',
          hint: 'Los cuestionarios de tus clases y tus fallas.',
          text: 'Contestas los cuestionarios de tus clases, ves cómo te fue y repasas las tarjetas que salieron de tus fallas.',
          /** Ese momento enseña una parte de la pantalla, así que la descripción de la captura completa no le queda */
          alt: 'El resultado de un cuestionario de Glucólisis, con lo que salió bien y una falla con su respuesta correcta y su explicación.',
        },
      },
    },
    /** El carrusel que pasa solo. Se detiene con el puntero, con el teclado y con su botón */
    more: {
      title: 'Más herramientas para tu estudio',
      listLabel: 'Más herramientas',
      previous: 'Herramienta anterior',
      next: 'Herramienta siguiente',
      play: 'Seguir pasando las herramientas',
      pause: 'Detener las herramientas',
      items: {
        pomodoro: {
          title: 'Pomodoro',
          text: 'Un temporizador de enfoque que tienes a la mano en la clase y en el repaso.',
        },
        calendar: {
          title: 'Calendario de repasos',
          text: 'Tus repasos programados y lo que estudiaste, día por día. Los llevas a Google Calendar, Apple Calendario u Outlook.',
        },
        search: {
          title: 'Buscador de tarjetas',
          text: 'Encuentras cualquier tarjeta de tus mazos sin recorrerlos uno por uno.',
        },
        links: {
          title: 'Enlaces entre apuntes',
          text: 'Conectas un apunte con otro y pasas de un tema al que se relaciona con él.',
        },
        doubts: {
          title: 'Mis dudas',
          text: 'Guardas la duda que te surge en la clase, junto a tus apuntes, y vuelves a ella después.',
        },
      },
    },
    anywhere: {
      /** Dos renglones */
      titleLines: ['Estudia donde quieras,', 'cuando quieras'],
      intro: 'Entra con tu cuenta desde el navegador de tu computadora, tu tableta o tu teléfono.',
      tabsLabel: 'Dispositivos',
      devices: {
        computer: {
          label: 'Computadora',
          title: 'En tu computadora',
          text: 'El video de la clase en grande, con tus apuntes y el temario de la unidad a un lado.',
        },
        tablet: {
          label: 'Tableta',
          title: 'En tu tableta',
          text: 'La misma clase se acomoda al tamaño de tu tableta.',
        },
        phone: {
          label: 'Teléfono',
          title: 'En tu teléfono',
          text: 'La misma clase, completa, al tamaño de tu mano. El video arriba y tus apuntes debajo.',
        },
      },
      facts: [
        ['Sin instalar nada', 'Studiare funciona completa en el navegador que ya usas.'],
        [
          'En los dispositivos que quieras',
          'Con una sesión abierta a la vez. Si entras en otro, se cierra en el anterior.',
        ],
        [
          'Con conexión a internet',
          'Las clases se ven en línea. No se descargan para verlas sin conexión.',
        ],
      ],
    },
    /** Los rótulos de las cifras. Los números salen de src/features/landing/portada/figures.ts y del catálogo */
    stats: {
      title: 'Nuestra experiencia en cifras',
      intro: 'Los años del equipo dando clase y lo que hoy ya está publicado en Studiare.',
      years: (years: number) => (years === 1 ? 'año dando clase' : 'años dando clase'),
      students: 'alumnos acompañados',
      lessons: (lessons: number) => (lessons === 1 ? 'clase en video' : 'clases en video'),
      units: (units: number, subjects: number) =>
        `${units === 1 ? 'unidad' : 'unidades'} en ${
          subjects === 1 ? '1 materia' : `${subjects.toLocaleString('es-MX')} materias`
        }`,
    },
    /** Invita y gana créditos. Solo sale con la bandera referralRewards. Las reglas son las de docs/PLAN_PREGRADO.md */
    referral: {
      title: 'Estudia con tus amigos y gana créditos',
      intro:
        'Cuando alguien compra con tu enlace, tú recibes en créditos el 10\u00a0% de lo que pagó. Los usas para pagar menos en tu siguiente curso.',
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
    faq: {
      title: 'Antes de comprar',
      intro: 'Lo que conviene saber antes de pagar tu primera clase.',
      items: [
        [
          '¿Cuánto tiempo tengo acceso?',
          'Cada curso dice cuánto dura antes de que pagues, y se cuenta desde el día de tu compra. Ves las clases las veces que quieras durante ese tiempo.',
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
      helpLead: '¿Tienes otra duda?',
      helpText: 'En Ayuda están las demás preguntas y la forma de escribirnos.',
      helpLink: 'Ir a Ayuda',
    },
    final: {
      title: 'Inicia ahora y comienza a impulsar tu aprendizaje con Studiare',
      text: 'Crear tu cuenta es gratis. Ves los cursos y sus precios, y pagas solo cuando eliges.',
      note: 'Así se ve hoy tu inicio en Studiare, con datos de ejemplo.',
    },
    footer: {
      slogan: 'Impulsamos tu aprendizaje',
      sections: 'Secciones',
      account: 'Tu cuenta',
      legal: 'Legal',
      refunds: 'Política de devoluciones',
      rights: (year: number) => `© ${String(year)} Studiare. Todos los derechos reservados.`,
      backToTop: 'Volver arriba',
    },
    /** Sección Instructores. Solo dice quién da cada materia, sin semblanzas que nadie ha escrito */
    instructors: {
      title: '¿Quiénes somos?',
      intro: 'Cada curso lo prepara y lo explica su instructor, de principio a fin.',
    },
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
      todayDone: 'Hoy ya cuenta',
      todayPending: 'Todavía no cuenta. Te falta una de las tres cosas.',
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
