// Textos de la ficha nueva de un curso (rediseño de Ricardo del 14 de diciembre de 2026, láminas 20 y 23). Un curso es
// la materia completa, con sus unidades (bloques) y sus clases. Se importa directo, sin pasar por es-MX.ts. Español de
// México con trato de tú. Ningún precio va escrito aquí, salen del catálogo. Lo que ya existía se reutiliza de su
// carril: los beneficios (content.store.includes), la nota de devolución y los avisos del carrito (cart)
export const courseDetailLaneText = {
  breadcrumbLabel: 'Ruta de navegación',
  crumbCatalog: 'Cursos',
  loading: 'Cargando el curso',
  prices: {
    label: 'Precios del curso',
    perLesson: 'Por clase',
    perLessonFrom: 'Por clase, desde',
    perUnit: 'Por unidad',
    perUnitFrom: 'Por unidad, desde',
    perCourse: 'Por curso',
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
    buyCourse: 'Comprar curso completo',
    buyCourseLabel: (course: string) => `Comprar curso completo, ${course}, agregar al carrito`,
    addUnit: 'Agregar unidad',
    addUnitLabel: (unit: string) => `Agregar unidad ${unit} al carrito`,
    addLesson: 'Agregar clase',
    addLessonLabel: (lesson: string) => `Agregar clase ${lesson} al carrito`,
    inCart: 'En tu carrito',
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
    row: (course: string, kind: string) => `${course} (${kind})`,
    /** Un producto del carrito que el catálogo público ya no trae. Su importe lo da el servidor al pagar */
    unknownRow: 'Otros productos',
    unknownAmount: 'Se calcula al pagar',
    total: 'Total',
    taxes: 'Impuestos incluidos',
    empty: 'Tu carrito está vacío. Agrega una clase, una unidad o el curso completo.',
    benefitsLabel: 'Con tu compra',
    pay: 'Ir a pagar',
    mobileBarLabel: 'Total de tu carrito',
  },
} as const;
