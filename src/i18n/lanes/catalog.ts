// Textos del catálogo público de cursos y de la ficha de curso. Registrado en es-MX.ts bajo t.lanes.catalog. Para el
// alumno cada bloque es un curso y la materia es su categoría. Español de México con trato de tú. Ningún precio va
// escrito aquí, salen de product_prices por la vitrina. Nada de ENARM, residencia ni especialidad (pregradoWords)
export const catalogLaneText = {
  catalog: {
    title: 'Cursos',
    description:
      'Elige un curso, revisa su temario y ve su precio antes de pagar. Para explorar no necesitas cuenta.',
    searchLabel: 'Buscar un curso',
    searchPlaceholder: 'Busca por nombre o por tema',
    subjectsLabel: 'Materias',
    allSubjects: 'Todas las materias',
    sortLabel: 'Ordenar por',
    sort: {
      recommended: 'Recomendados',
      priceAsc: 'Precio, de menor a mayor',
      name: 'Nombre',
    },
    resultCount: (n: number) => (n === 1 ? '1 curso' : `${String(n)} cursos`),
    regionLabel: 'Cursos disponibles',
    loading: 'Cargando los cursos',
    errorTitle: 'No pudimos cargar los cursos',
    errorBody: 'Revisa tu conexión e intenta de nuevo.',
    emptyTitle: 'Pronto habrá cursos aquí',
    emptyBody: 'Todavía no hay cursos publicados. Vuelve en unos días.',
    noResultsTitle: 'Ningún curso coincide con tu búsqueda',
    noResultsBody: 'Prueba con otra palabra o quita los filtros para ver todos los cursos.',
    clearFilters: 'Quitar filtros',
    unknownSubjectTitle: 'No encontramos esa materia',
    unknownSubjectBody: 'Puede que ya no esté publicada. Aquí están todos los cursos.',
    wholeSubject: {
      regionLabel: (subject: string) => `Materia completa, ${subject}`,
      title: (subject: string) => `Materia completa, ${subject}`,
      body: (blocks: number) =>
        blocks === 1
          ? 'Un solo pago abre el curso de esta materia.'
          : `Un solo pago abre los ${String(blocks)} cursos de esta materia.`,
      buy: 'Comprar la materia completa',
      close: 'Cerrar la compra',
      owned: 'Ya es tuya',
    },
  },
  card: {
    lessons: (n: number) => (n === 1 ? '1 clase' : `${String(n)} clases`),
    owned: 'Ya es tuyo',
    notForSale: 'Sin venta por ahora',
  },
  detail: {
    notFoundTitle: 'No encontramos ese curso',
    notFoundBody: 'Puede que ya no esté publicado o que el enlace esté incompleto.',
    backToCatalog: 'Ver todos los cursos',
    breadcrumbLabel: 'Ruta de navegación',
    crumbCatalog: 'Cursos',
    tabsLabel: 'Secciones del curso',
    tabs: {
      content: 'Contenido',
      syllabus: 'Temario',
      reviews: 'Reseñas',
    },
    months: (n: number) => (n === 1 ? '1 mes de acceso' : `${String(n)} meses de acceso`),
    ratingLabel: (average: number, count: number) =>
      `Calificación ${average.toLocaleString('es-MX', { maximumFractionDigits: 1 })} de 5, ${String(count)} ${count === 1 ? 'reseña' : 'reseñas'}`,
    aboutTitle: 'Sobre este curso',
    aboutFallback: 'Este curso todavía no tiene descripción.',
    partOf: (subject: string) => `Es parte de la materia ${subject}.`,
    sampleNotice: 'Tiene clase de muestra, para que la veas antes de comprar.',
    syllabusTitle: 'Temario',
    syllabusEmpty: 'Este curso todavía no tiene clases publicadas.',
    lockedLabel: 'Se abre con tu compra',
    watch: 'Ver clase',
    watchFree: 'Ver gratis',
    watchFor: (title: string) => `Ver la clase ${title}`,
    singleLesson: 'Se vende suelta',
    buyLesson: 'Comprar esta clase',
    closeLesson: 'Cerrar la compra',
    reviewsNote: (subject: string) => `Las reseñas son de la materia ${subject}.`,
    sidebar: {
      regionLabel: 'Compra del curso',
      priceLabel: 'Precio del curso',
      owned: 'Ya es tuyo',
      goToCourse: 'Ir al curso',
      alsoTitle: 'También puedes llevarte la materia',
      alsoLink: (subject: string) => `Ver la materia completa, ${subject}`,
      signInTitle: 'Crea tu cuenta para comprar',
      signInBody: 'Es gratis. Al terminar regresas a este curso para pagar.',
      signUp: 'Crear cuenta',
      signIn: 'Ya tengo cuenta',
      /** Un curso publicado que todavía no tiene precio. No se ofrece comprar ni se promete avisar */
      notForSaleBody:
        'Este curso todavía no tiene precio publicado. Mientras tanto puedes revisar su temario.',
    },
    mobileBar: {
      label: 'Compra del curso',
      buy: 'Comprar',
      signUp: 'Crear cuenta',
      owned: 'Ya es tuyo',
      goToCourse: 'Ir al curso',
    },
  },
} as const;
