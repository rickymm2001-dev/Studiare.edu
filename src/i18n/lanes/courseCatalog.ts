// Textos del catálogo de cursos nuevo (lámina 18 del rediseño de Ricardo, 14 de diciembre de 2026). Aquí un curso es
// la materia completa, una unidad es un bloque y una clase es una clase. Se importa directo, sin pasar por es-MX.ts.
// Español de México con trato de tú. Ningún precio ni porcentaje va escrito aquí. Los precios salen de product_prices
// por la vitrina y el descuento del registro anticipado llega del servidor
export const courseCatalogLaneText = {
  title: 'Tienda',
  /** Corta, porque el pago seguro y cuándo llega el acceso los dice la franja del pie (trust) */
  lead: 'Elige el curso completo, una unidad o solo las clases que necesitas. Pagas una vez, sin suscripciones.',
  /** Títulos de las dos zonas, solo para el lector de pantalla */
  treeTitle: 'Temario de los cursos',
  listTitle: 'Cursos disponibles',
  tree: {
    seeUnits: 'Ver todas las unidades',
    unitCount: (n: number) => `(${String(n)})`,
    lessonCount: (n: number) => (n === 1 ? '(1 clase)' : `(${String(n)} clases)`),
    /** Nombres de los botones que abren y cierran, para quien no ve el renglón completo */
    unitsOf: (course: string, units: number) =>
      units === 1
        ? `Ver todas las unidades de ${course}, 1 unidad`
        : `Ver todas las unidades de ${course}, ${String(units)} unidades`,
    lessonsOf: (unit: string) => `Ver las clases de ${unit}`,
    unitsListOf: (course: string) => `Unidades de ${course}`,
    lessonsListOf: (unit: string) => `Clases de ${unit}`,
    noLessons: 'Todavía sin clases publicadas',
    soon: 'Próximamente…',
    /** Bajo el título de cada curso, cuando no va su precio */
    owned: 'Ya lo tienes',
    ownedUnits: (n: number) => (n === 1 ? 'Tienes 1 unidad' : `Tienes ${String(n)} unidades`),
    loose: 'Por unidad o por clase',
    notForSale: 'Sin venta por ahora',
  },
  /** La franja al pie. No promete acceso inmediato, porque un pago en efectivo tarda en confirmarse */
  trust: {
    label: 'Tu compra',
    secure: 'Pago seguro',
    access: 'Acceso en cuanto se confirma tu pago',
    methods: 'Medios de pago',
  },
  card: {
    units: (n: number) => (n === 1 ? '1 unidad' : `${String(n)} unidades`),
    lessons: (n: number) => (n === 1 ? '1 clase' : `${String(n)} clases`),
    quizzes: (n: number) => (n === 1 ? '1 evaluación' : `${String(n)} evaluaciones`),
    perLesson: 'Por clase',
    perLessonFrom: 'Por clase, desde',
    perUnitFrom: 'Por unidad, desde',
    fullCourse: 'Curso completo',
    seeAll: '+ Ver todas las unidades y clases',
    seeAllOf: (course: string) => `Ver todas las unidades y clases de ${course}`,
    owned: 'Ya es tuyo',
  },
  upcoming: {
    soon: 'Próximamente…',
    interest: '¿Te interesa este curso?',
    /** El enlace al registro anticipado. La segunda parte solo sale si el servidor fijó un descuento */
    earlyLead: 'Regístrate anticipadamente',
    earlyJoin: 'y obtén',
    earlyDiscount: (pct: number) => `${pct.toLocaleString('es-MX')}% de descuento`,
    working: 'Seguimos trabajando en ello…',
    boost: 'Impulsamos tu aprendizaje',
  },
  /** Lo que lee un buscador al abrir la tienda. Sin precios, que cambian y el buscador los guardaría */
  seo: {
    description:
      'Cursos de ciencias básicas de medicina en Studiare. Ve el temario y el precio de cada clase, unidad y curso completo, sin crear cuenta.',
  },
} as const;
