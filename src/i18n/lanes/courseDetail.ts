// Textos de la ficha nueva de un curso (rediseño de Ricardo del 14 de diciembre de 2026, láminas 20 y 23). Un curso es
// la materia completa, con sus unidades (bloques) y sus clases. Se importa directo, sin pasar por es-MX.ts. Español de
// México con trato de tú. Ningún precio va escrito aquí, salen del catálogo. Lo que ya existía se reutiliza de su
// carril: los beneficios (content.store.includes), la nota de devolución y los avisos del carrito (cart)
export const courseDetailLaneText = {
  breadcrumbLabel: 'Ruta de navegación',
  /** El enlace de arriba de la ficha, en lugar de las migas */
  backToStore: 'Volver a la tienda',
  loading: 'Cargando el curso',
  prices: {
    label: 'Precios del curso',
    perLesson: 'Por clase',
    perLessonFrom: 'Por clase, desde',
    perUnit: 'Por unidad',
    perUnitFrom: 'Por unidad, desde',
    perCourse: 'Por curso',
  },
  /** El renglón bajo el título. Cuántas unidades y clases trae el curso y cuánto video suman */
  facts: {
    video: (duration: string) => `${duration} de video`,
    /** Cuando a alguna clase le falta su duración, el total solo suma las demás y lo dice */
    videoAtLeast: (duration: string) => `más de ${duration} de video`,
    unitAtLeast: (duration: string) => `más de ${duration}`,
  },
  /**
   * Lo que se ahorra con el curso completo. El importe y el porcentaje se calculan con los precios del catálogo
   * (src/engines/courseFacts.ts), aquí no va ninguno escrito. Con un ahorro menor a 1 % solo se dice el importe
   */
  saving: {
    lessons: (amount: string, percent: number) =>
      `Con el curso completo ahorras ${amount}${percent > 0 ? ` (${String(percent)} %)` : ''} frente a comprar las clases por separado.`,
    units: (amount: string, percent: number) =>
      `Con el curso completo ahorras ${amount}${percent > 0 ? ` (${String(percent)} %)` : ''} frente a comprar las unidades por separado.`,
  },
  /** Lo que lee un buscador cuando el curso no trae descripción propia */
  seo: {
    description: (course: string, units: string, lessons: string) =>
      `${course} en Studiare. ${units} y ${lessons} en video, con cuestionarios, apuntes y repaso espaciado.`,
  },
  tabsLabel: 'Secciones del curso',
  tabs: {
    syllabus: 'Temario',
    reviews: 'Reseñas',
  },
  units: {
    title: 'Unidades y clases',
    empty: 'Este curso todavía no tiene unidades publicadas.',
    unitEmpty: 'Esta unidad todavía no tiene clases publicadas.',
    /** La línea sobre la lista. Las unidades nacen cerradas */
    note: 'Abre cada unidad para ver las clases que incluye.',
    /** La pista de cada unidad, según se use ratón o pantalla táctil */
    showHint: { click: 'Haz clic para ver las clases', touch: 'Toca para ver las clases' },
    hideHint: { click: 'Haz clic para ocultar las clases', touch: 'Toca para ocultar las clases' },
    buyCourse: 'Comprar curso completo',
    buyCourseLabel: (course: string) => `Comprar curso completo, ${course}, agregar al carrito`,
    addUnit: 'Agregar unidad',
    addUnitLabel: (unit: string) => `Agregar unidad ${unit} al carrito`,
    addLesson: 'Agregar clase',
    addLessonLabel: (lesson: string) => `Agregar clase ${lesson} al carrito`,
    inCart: 'En tu carrito',
    /** Quitar va junto al aviso, para no tener que ir al carrito. El nombre accesible sale de cart.removeLabel */
    remove: 'Quitar',
    /** En el teléfono Comprar curso completo va también bajo los precios. Esto dice cuando ya está en el carrito */
    courseInCart: 'El curso completo ya está en tu carrito',
    openLesson: 'Abrir clase',
    openLessonLabel: (lesson: string) => `Abrir clase ${lesson}`,
    sample: 'Ver clase de muestra',
    sampleLabel: (lesson: string) => `Ver clase de muestra ${lesson}`,
    ownedCourse: 'Ya lo tienes',
    ownedUnit: 'Ya la tienes',
    inCourse: 'Incluida en el curso',
    inUnit: 'Incluida en la unidad',
    onlyWithUnit: 'Solo con la unidad',
    onlyWithCourse: 'Solo con el curso',
    unavailable: 'No disponible',
    /** Lo que se anuncia cuando agregar el curso o una unidad saca del carrito lo que ya queda incluido */
    addedReplacing: (title: string, removed: number) =>
      removed === 1
        ? `Agregaste ${title} a tu carrito. Quitamos 1 producto que ya incluye.`
        : `Agregaste ${title} a tu carrito. Quitamos ${String(removed)} productos que ya incluye.`,
  },
  cart: {
    banner: '¡Impulsa tu aprendizaje!',
    title: 'Tu carrito',
    columns: { item: 'En tu carrito', quantity: 'Cant.', amount: 'Importe' },
    kinds: { lesson: 'clases', unit: 'unidades', course: 'curso' },
    /** Con una sola clase o unidad el renglón dice cuál es, no solo de qué curso */
    kindOne: { lesson: 'clase', unit: 'unidad', course: 'curso' },
    row: (course: string, kind: string) => `${course} (${kind})`,
    /** Un producto del carrito que el catálogo público ya no trae. Su importe lo da el servidor al pagar */
    unknownRow: 'Otros productos',
    unknownAmount: 'Se calcula al pagar',
    total: 'Total',
    taxes: 'Impuestos incluidos',
    empty: 'Tu carrito está vacío. Agrega una clase, una unidad o el curso completo.',
    benefitsLabel: 'Con tu compra',
    /** El título de los beneficios, como en la lámina 3 del 16 de diciembre de 2026 */
    includesTitle: 'Incluye:',
    /** Los renglones del seguimiento que entran sin costo con lo que lleva (láminas 5, 6 y 8) */
    perks: {
      whatsapp: 'Asesoría por WhatsApp',
      live: 'Sesiones semanales en vivo',
      /** Con dos cursos o más en el carrito se dice de cuál es cada renglón */
      of: (perk: string, course: string) => `${perk} (${course})`,
      quantity: '-',
      free: 'Gratis',
    },
    /** El mensaje del seguimiento según cuánto del curso tendría con su carrito */
    support: {
      full: '¡Excelente elección! Desbloqueaste el 100% del curso. Tienes acceso a todas las clases y a las sesiones semanales en vivo.',
      group: (saved: number) =>
        saved > 0
          ? `¡Sesiones semanales incluidas! Estás a un paso de llevarte el 100% del curso. Agrega el curso hoy y ahorra el equivalente a ${saved === 1 ? '1 clase' : `${String(saved)} clases`}.`
          : '¡Sesiones semanales incluidas! Estás a un paso de llevarte el 100% del curso.',
      whatsapp: (missing: number) =>
        `Agrega ${missing === 1 ? '1 clase' : `${String(missing)} clases`} o accede al curso completo para desbloquear las sesiones en vivo, y ahorra mientras dominas el temario.`,
      of: (course: string, message: string) => `${course}. ${message}`,
    },
    pay: 'Ir a pagar',
    mobileBarLabel: 'Total de tu carrito',
  },
} as const;
