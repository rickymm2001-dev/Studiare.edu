// Textos del carril Interfaz. Portada de venta, marca y textos de pregrado (bloques G1). Registrado en es-MX.ts bajo t.lanes.landing, para
// que los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú,
// sin prometer calificaciones ni resultados. Ningún precio va escrito aquí. Viven en product_prices y la tienda los muestra
export const landingLaneText = {
  /** Portada de venta de la construcción de pregrado, dirección Lámina del rediseño de marca. Solo promete lo
   *  que ya existe (clases en video, cuestionarios por clase, apuntes, repaso, pago único y 12 meses de acceso) */
  pregrado: {
    documentTitle: 'Ciencias básicas de medicina, con clases, cuestionarios y repaso',
    eyebrow: 'Ciencias básicas para medicina de pregrado',
    title: 'Ciencias básicas, explicadas para que se te queden.',
    subtitle:
      'Clases en video de Anatomía, Bioquímica, Biología celular y molecular, Fisiología e Inmunología. Después de cada clase practicas con su cuestionario y el repaso espaciado te ayuda a llegar al examen con el tema fresco.',
    cta: 'Crear cuenta gratis',
    login: 'Ya tengo cuenta',
    facts: [
      'Pago único, sin mensualidades',
      'Tarjeta, OXXO o SPEI',
      'Acceso por 12 meses que se activa solo',
      'En tu teléfono y en tu computadora',
    ],
    factsLabel: 'Lo básico de tu compra',
    nav: {
      label: 'Secciones de la portada',
      catalog: 'Catálogo',
      method: 'Cómo estudias',
      includes: 'Qué incluye',
      faq: 'Preguntas',
      login: 'Inicia sesión',
    },
    /** La ilustración del héroe. Explica los tres niveles de compra, sin productos ni precios */
    levelsArt: {
      label: 'Cómo se ordena una materia, de lo más grande a lo más puntual',
      note: 'Ilustración. Cada materia muestra sus bloques, sus clases y sus precios en el catálogo.',
      layers: [
        ['Materia completa', 'Todas sus clases y cuestionarios'],
        ['Bloque', 'Un tema grande, con varias clases'],
        ['Clase suelta', 'Un tema puntual, con su cuestionario'],
      ],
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
      title: 'Compra solo lo que te falta',
      intro:
        '¿Te atoraste en un tema? Compra solo esa clase. Si prefieres repasar un bloque antes del parcial o llevarte la materia entera, también puedes. Ves el precio de cada opción antes de pagar.',
      levels: [
        ['Clase suelta', 'Un tema puntual, para reforzar justo la parte que se te complica.'],
        ['Bloque', 'Varias clases de un mismo tema, en el orden en que las arma tu instructor.'],
        ['Materia completa', 'Todas las clases y cuestionarios de la materia, de principio a fin.'],
      ],
      subjectsLabel: 'Materias disponibles',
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
      placeholderTitle: 'El catálogo se abre pronto',
      placeholderText: 'Crea tu cuenta hoy y entra a ver las clases en cuanto abramos la tienda.',
    },
    /** Sección Instructores. Solo dice quién da cada materia, sin semblanzas que nadie ha escrito */
    instructors: {
      title: 'Quién te da clase',
      intro: 'Cada materia la prepara y la explica su instructor, de principio a fin.',
    },
    methodTitle: 'Así estudias cada tema',
    methodIntro:
      'Primero entiendes, luego compruebas qué te quedó y al final lo fijas con repasos cortos, justo antes de que se te olvide.',
    method: [
      [
        'Ves la clase',
        'El video del tema, en el orden que armó tu instructor, cuando y donde quieras.',
      ],
      [
        'Contestas el cuestionario',
        'Preguntas de esa misma clase. Al enviar ves qué acertaste y la explicación de cada respuesta.',
      ],
      ['Tomas apuntes', 'Escribes lo importante con tus palabras y lo conviertes en tarjetas.'],
      [
        'Repasas unos minutos al día',
        'El repaso espaciado te dice qué tarjetas tocan hoy, para que lo aprendido dure.',
      ],
    ],
    /** Sección Así se ve por dentro. Capturas reales del sitio, sin cuenta y sin precios (scripts/landing-captures.ts) */
    screens: {
      title: 'Así se ve por dentro',
      intro: 'Antes de comprar ves qué trae cada materia, clase por clase y con su duración.',
      shots: {
        'subject-desktop': {
          alt: 'Dos bloques de una materia en la tienda de Studiare, cada uno con la lista de sus clases y la duración de cada una',
          caption: 'Cada materia se divide en bloques, y cada bloque lista sus clases.',
        },
        'block-phone': {
          alt: 'Las clases de un bloque vistas en un teléfono, numeradas y con su duración',
          caption: 'Un bloque en tu teléfono, con las clases en el orden en que se estudian.',
        },
      },
      capturedNote: (date: string) => `Capturas de la tienda de Studiare, tomadas el ${date}.`,
    },
    includesTitle: 'Qué incluye tu acceso',
    includesIntro: 'Esto tienes en tu cuenta desde tu primera compra.',
    includes: [
      [
        'Clases en video',
        'Por materia, por bloque o por clase. Las ves en el teléfono o en la computadora, sin descargar nada.',
      ],
      [
        'Cuestionarios por clase',
        'Practicas con preguntas del mismo tema y revisas la explicación de cada respuesta.',
      ],
      ['Apuntes', 'Tomas apuntes en esquema junto a tus clases y los vuelves tarjetas.'],
      [
        'Repaso espaciado',
        'Un algoritmo de repaso decide qué repasar cada día, para que no estudies todo de nuevo.',
      ],
      [
        'Pago único',
        'Pagas una vez, con tarjeta, en OXXO o por SPEI. Cuando termina tu acceso no se te cobra de nuevo.',
      ],
      [
        'Acceso por 12 meses',
        'Tu acceso se activa solo en cuanto se confirma el pago y dura 12 meses desde tu compra.',
      ],
    ],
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
        'Sí. Puedes comprar una clase suelta, un bloque o la materia completa. Cada opción muestra su precio antes de pagar.',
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
      'Crear tu cuenta es gratis. Pagas solo cuando eliges una clase, un bloque o una materia.',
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
