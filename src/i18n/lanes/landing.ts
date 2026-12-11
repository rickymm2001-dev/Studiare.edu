// Textos del carril Interfaz. Portada de venta, marca y textos de pregrado (bloques G1). Registrado en es-MX.ts bajo t.lanes.landing, para
// que los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú,
// sin prometer calificaciones ni resultados. Ningún precio va escrito aquí. Viven en product_prices y la tienda los muestra
export const landingLaneText = {
  /** Portada de venta de la construcción de pregrado, replanteo del 10 de diciembre de 2026 (docs/REPLANTEO_ESTRUCTURA.md).
   *  Vende el estudio completo y sus tres herramientas. Los precios salen siempre de la base. Solo promete lo que ya
   *  existe, y lo que no (simulador con IA) va marcado como próximamente */
  pregrado: {
    documentTitle: 'Ciencias básicas de medicina, con clases, cuestionarios y repaso',
    eyebrow: 'Ciencias básicas para medicina de pregrado',
    title: 'Estudia ciencias básicas con repaso espaciado, notas y simuladores.',
    subtitle:
      'Ves la clase, tomas notas que se vuelven tarjetas y repasas justo cuando toca. Después practicas con simuladores de parcial.',
    catalogCta: 'Ver cursos y precios',
    cta: 'Crear cuenta gratis',
    facts: [
      'Pago único por curso',
      'Tarjeta, OXXO o SPEI',
      'Acceso por 12 meses que se activa solo',
      'En tu teléfono y en tu computadora',
    ],
    factsLabel: 'Lo básico de tu compra',
    nav: {
      label: 'Secciones de la portada',
      catalog: 'Cursos',
      method: 'Cómo funciona',
      team: 'Quiénes somos',
      plans: 'Planes',
      faq: 'Preguntas',
      login: 'Entrar',
      signUp: 'Crear cuenta',
    },
    /** La composición del héroe, hecha en HTML. Todo es ilustrativo y va marcado. Se sustituye por capturas reales */
    classArt: {
      label: 'Cómo se ve una clase, con su video, su temario, una tarjeta de repaso y una nota',
      note: 'Ilustración con datos de ejemplo.',
      lessonTitle: 'Glucólisis, paso a paso',
      lessonTime: '12:40',
      lessonLength: '24:10',
      syllabusTitle: 'Temario',
      syllabus: [
        ['Qué es la glucólisis', 'done'],
        ['Fase de inversión de energía', 'done'],
        ['Glucólisis, paso a paso', 'current'],
        ['Cuestionario de la clase', 'todo'],
      ],
      syllabusStates: { done: 'Vista', current: 'Estás aquí', todo: 'Pendiente' },
      card: {
        label: 'Tarjeta de repaso',
        due: 'Toca hoy',
        question: '¿En qué parte de la célula ocurre la glucólisis?',
        answer: 'En el citosol.',
        actions: ['Otra vez', 'Bien'],
      },
      noteBox: {
        label: 'Tu nota',
        minute: 'Minuto 12:40',
        text: 'Al inicio se gastan 2 ATP y al final se obtienen 4.',
        action: 'Hacer tarjeta',
      },
    },
    subjectsLabel: 'Materias',
    subjects: [
      'Anatomía',
      'Bioquímica',
      'Biología celular y molecular',
      'Fisiología',
      'Inmunología',
    ],
    catalog: {
      title: 'Elige tu curso y ve su precio',
      intro:
        'Cada curso trae sus clases en video y su cuestionario. Ves el precio antes de crear tu cuenta y pagas solo lo que eliges.',
      /** Los textos de CatalogSlot, que se conserva sin usarse en la portada */
      subjectsLabel: 'Materias disponibles',
      chipsLabel: 'Ver los cursos de una materia',
      regionLabel: 'Cursos destacados',
      loading: 'Cargando los cursos',
      errorTitle: 'No pudimos cargar los cursos',
      errorBody: 'Revisa tu conexión e intenta de nuevo. También puedes verlos en el catálogo.',
      retry: 'Volver a cargar',
      /** Nombre de la lista de bloques de una materia, para quien navega con lector de pantalla */
      blocksLabel: (subject: string) => `Bloques de ${subject}`,
      blockLessons: (lessons: number) => (lessons === 1 ? '1 clase' : `${lessons} clases`),
      seeSubjectFor: (subject: string) => `Ver la materia, ${subject}`,
      /** Lo que dice el renglón de conteos mientras la lista de bloques está cerrada */
      seeBlocks: 'Ver bloques',
      seeBlocksAndPrices: 'Ver bloques y precios',
      /** Un bloque sin precio propio dentro de una materia que sí se vende */
      blockWithSubject: 'Con la materia completa',
      /** Aviso único cuando la vitrina todavía no trae ningún precio */
      notOnSaleYet:
        'Todavía no abrimos la venta de estas materias. Mientras tanto puedes ver qué trae cada una, bloque por bloque.',
      placeholderBadge: 'Próximamente',
      placeholderTitle: 'Los cursos se abren pronto',
      placeholderText: 'Crea tu cuenta hoy y entra a ver las clases en cuanto abramos la tienda.',
      all: 'Ver todos los cursos',
    },
    /** Sección Instructores. Solo dice quién da cada materia, sin semblanzas que nadie ha escrito */
    instructors: {
      title: 'Quién te da clase',
      intro: 'Cada materia la prepara y la explica su instructor, de principio a fin.',
    },
    toolsTitle: 'Tres herramientas para que lo estudiado se quede',
    toolsIntro:
      'No es solo ver videos. En la misma clase tienes con qué repasar, apuntar y practicar.',
    mockNote: 'Ilustración con datos de ejemplo.',
    soonBadge: 'Próximamente',
    tools: {
      spaced: {
        title: 'Repaso espaciado',
        lead: 'La app decide qué repasar hoy para que no se te olvide.',
        body: 'Cada tarjeta vuelve justo antes de que la olvides. Abres, contestas unos minutos y listo, sin armar tu propio calendario.',
        mock: {
          label: 'Ejemplo de repaso de hoy',
          heading: 'Tu repaso de hoy',
          rows: [
            ['Glucólisis', 'Toca hoy'],
            ['Ciclo de Krebs', 'Toca mañana'],
            ['Cadena respiratoria', 'Toca en unos días'],
          ],
          question: '¿Qué molécula entra al ciclo de Krebs?',
          reveal: 'Mostrar respuesta',
        },
      },
      notes: {
        title: 'Notas que se vuelven tarjetas',
        lead: 'Tomas apuntes junto al video y una marca los convierte en tarjetas.',
        body: 'Escribes mientras ves la clase, con el minuto guardado. Marcas la idea importante y ya está en tu repaso, sin copiarla dos veces.',
        mock: {
          label: 'Ejemplo de notas junto al video',
          heading: 'Notas de la clase',
          lines: [
            ['2:10', 'La glucosa entra a la célula y se fosforila.', false],
            ['12:40', 'Al inicio se gastan 2 ATP y al final se obtienen 4.', true],
            ['18:05', 'El piruvato sigue a la mitocondria si hay oxígeno.', false],
          ],
          made: 'Tarjeta creada',
        },
      },
      simulators: {
        title: 'Simuladores de parcial',
        lead: 'Practica con un examen cronometrado antes de tu parcial.',
        body: 'Contestas con el tiempo corriendo, con preguntas de tu instructor, y al final revisas qué fallaste y por qué.',
        ai: 'Con el plan Max, un simulador con inteligencia artificial te pone preguntas por nivel de dificultad.',
        mock: {
          label: 'Ejemplo de un simulador de parcial',
          heading: 'Simulador de parcial',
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
        'Preguntas de esa misma clase. Al enviar ves qué acertaste y la explicación, y lo que fallas se vuelve tarjeta.',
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
    /** Sección Así se ve por dentro. Capturas reales del sitio, sin cuenta y sin precios (scripts/landing-captures.ts) */
    screens: {
      title: 'Así se ve por dentro',
      intro: 'Antes de comprar ves qué trae cada materia, clase por clase y con su duración.',
      shots: {
        'subject-desktop': {
          alt: 'Tres cursos de una materia en el catálogo de Studiare, cada uno con su portada, su nombre y cuántas clases trae',
          caption: 'Cada materia se divide en cursos, y cada curso dice cuántas clases trae.',
        },
        'block-phone': {
          alt: 'El temario de un curso visto en un teléfono, con las clases numeradas y su duración',
          caption:
            'El temario de un curso en tu teléfono, con las clases en el orden en que se estudian.',
        },
      },
      capturedNote: (date: string) => `Capturas del catálogo de Studiare, tomadas el ${date}.`,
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
        'Sí. Puedes comprar una clase suelta, un curso o la materia completa. Cada opción muestra su precio antes de pagar.',
      ],
      [
        '¿Y si no es para mí?',
        'Puedes pedir tu devolución en los primeros días si casi no has visto el curso. Las condiciones exactas están en la política de devoluciones.',
      ],
      [
        '¿En cuántos dispositivos lo uso?',
        'En dos, por ejemplo tu teléfono y tu computadora. Es una página web que funciona completa en el navegador, y si quieres la instalas como app.',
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
        ? 'Hoy no tienes repasos pendientes. Puedes aprender tarjetas nuevas o avanzar con tus clases.'
        : due === 1
          ? 'Hoy toca 1 repaso. Vamos con calma.'
          : `Hoy toca ${due.toLocaleString('es-MX')} repasos. Vamos con calma.`,
  },
  /** Calendario del alumno en pregrado, sin examen, plan por semanas ni simuladores */
  calendar: {
    heroLead: 'Los repasos que ya están programados y lo que has estudiado, día por día.',
  },
  /** Progreso del alumno en pregrado */
  progress: {
    description: 'Cuántas tarjetas repasas, cuánto estudias y la carga de repaso que viene.',
  },
} as const;
