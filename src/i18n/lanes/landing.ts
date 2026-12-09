// Textos del carril Interfaz. Portada de venta, marca y textos de pregrado (bloques G1). Registrado en es-MX.ts bajo t.lanes.landing, para
// que los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú,
// sin prometer calificaciones ni resultados. Ningún precio va escrito aquí. Viven en product_prices y la tienda los muestra
export const landingLaneText = {
  /** Portada de venta de la construcción de pregrado, sobre el diseño D-150 */
  pregrado: {
    documentTitle: 'Ciencias básicas de medicina, con clases, cuestionarios y repaso',
    eyebrow: 'Para alumnos de medicina de pregrado',
    titleTop: 'Entiende y retén',
    titleHighlight: 'ciencias básicas',
    tagline: 'Clases en video, cuestionarios, apuntes y repaso en un solo lugar',
    subtitle:
      'Anatomía, Bioquímica, Biología celular y molecular, Fisiología e Inmunología. Compras solo lo que necesitas y estudias a tu ritmo.',
    cta: 'Crear cuenta',
    login: 'Ya tengo cuenta',
    trust: 'Pagas con tarjeta, OXXO o SPEI y tu acceso se activa solo.',
    nav: {
      label: 'Secciones de la portada',
      home: 'Inicio',
      includes: 'Qué incluye',
      method: 'Cómo estudias',
      catalog: 'Catálogo',
      login: 'Inicia sesión',
    },
    includesTitle: 'Todo para estudiar una materia en un mismo lugar',
    includesIntro:
      'Ves la clase, practicas con el cuestionario, anotas lo importante y repasas lo que se te va olvidando, sin cambiar de aplicación.',
    includes: [
      [
        'Clases en video',
        'Clases de tus materias de ciencias básicas, que ves cuando quieras y desde el teléfono o la computadora.',
      ],
      [
        'Cuestionarios',
        'Contestas preguntas de cada clase, bloque o materia y ves tus respuestas con su explicación.',
      ],
      ['Apuntes', 'Tomas apuntes en esquema y los conviertes en tarjetas para repasar después.'],
      [
        'Repaso con tarjetas',
        'Un algoritmo de repaso espaciado te dice qué repasar hoy, para que lo recuerdes más tiempo.',
      ],
      [
        'Asesorías de fin de semana',
        'Con un curso activo, agendas una cita con tu instructor para resolver tus dudas.',
      ],
      [
        'Acceso por 12 meses',
        'Lo que compras queda abierto para ti durante 12 meses desde el día de tu compra.',
      ],
    ],
    methodTitle: 'Cómo estudias',
    methodIntro:
      'Un camino sencillo para cada tema. Entiendes primero, practicas después y repasas a lo largo del tiempo.',
    methodLabel: 'Pasos para estudiar un tema',
    method: [
      ['Ves la clase', 'Empiezas con el video del tema, en el orden que armó tu instructor.'],
      [
        'Contestas el cuestionario',
        'Pruebas qué entendiste con preguntas del mismo tema y revisas cada explicación.',
      ],
      ['Tomas apuntes', 'Escribes lo importante con tus palabras y lo guardas junto a la clase.'],
      [
        'Repasas con tarjetas',
        'Vuelves al tema justo antes de olvidarlo, con unos minutos al día.',
      ],
    ],
    subjectsTitle: 'Las materias',
    subjectsNote: 'Materias de ciencias básicas de la carrera de medicina.',
    subjects: [
      'Anatomía',
      'Bioquímica',
      'Biología celular y molecular',
      'Fisiología',
      'Inmunología',
    ],
    catalog: {
      title: 'Catálogo',
      intro:
        'Compras una clase, un bloque o una materia completa. Cada una muestra su precio antes de pagar.',
      levels: [
        ['Clase', 'Un tema puntual, para cuando solo necesitas reforzar una parte.'],
        ['Bloque', 'Varias clases de una materia, agrupadas como las ve tu instructor.'],
        ['Materia completa', 'Todas las clases y cuestionarios de la materia.'],
      ],
      subjectsLabel: 'Materias disponibles',
      placeholderBadge: 'Próximamente',
      placeholderTitle: 'El catálogo se abre pronto',
      placeholderText:
        'Crea tu cuenta y entra para ver las clases disponibles cuando abramos la tienda.',
    },
    faqTitle: 'Preguntas frecuentes',
    faq: [
      [
        '¿Cuánto tiempo tengo acceso?',
        'Lo que compras queda abierto durante 12 meses desde el día de tu compra.',
      ],
      [
        '¿Cómo pago?',
        'Con tarjeta, en OXXO o por transferencia SPEI. Tu acceso se activa solo en cuanto se confirma el pago.',
      ],
      [
        '¿Me aseguran una calificación?',
        'No. Te damos clases, práctica y repaso para que estudies mejor, y el resultado depende de tu estudio y de tu curso.',
      ],
      [
        '¿Funciona en el teléfono?',
        'Sí. Es una página web que funciona completa en el navegador y, si quieres, la instalas como app desde el navegador.',
      ],
      [
        '¿Qué pasa con mis datos?',
        'Tus datos son tuyos. Puedes exportarlos o borrarlos cuando quieras desde Configuración.',
      ],
    ],
    finalTitle: 'Empieza con la clase que necesitas',
    footer: {
      sections: 'Secciones',
      legal: 'Legal',
      account: 'Tu cuenta',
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
