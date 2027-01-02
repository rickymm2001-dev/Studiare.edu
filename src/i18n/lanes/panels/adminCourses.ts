// Textos de Cursos de Administración. Precios, quién da cada curso, cupones y encuestas.
// panels.ts los compone, así que se leen igual que antes desde t.lanes.panels.courseAdmin
import { listOf } from './listOf';

export const adminCoursesText = {
  /** Lo que el formulario de un cupón trae plegado, porque se cambia poco */
  couponExtras: {
    title: 'Más opciones',
    summary: 'Desde cuándo vale, usos por persona y nota',
    from: 'Vale desde',
    fromHint: 'Vacío, vale desde que lo creas',
    perUser: 'Usos por persona',
    perUserHint: 'Cuántas compras de una misma cuenta',
    note: 'Nota interna',
    noteHint: 'Para qué es. Solo la ve el equipo',
    errors: {
      from: 'Elige un día válido.',
      fromAfterUntil: 'El cupón tiene que empezar antes de su último día.',
      perUser: 'Escribe un número entero mayor que cero.',
      note: 'La nota lleva hasta 500 letras.',
      check: 'Revisa lo que escribiste en Más opciones.',
    },
  },
  /** El cupón que promete una encuesta de próximos cursos, cruzado con el catálogo de Cupones */
  surveyCoupon: {
    missing: 'Cupón sin crear',
    create: 'Crear este cupón',
    createFor: (code: string) => `Crear el cupón ${code}`,
    flagOff:
      'El panel de Cupones está apagado. Préndelo en Funciones, con Carrito y cupones, y créalo ahí.',
    unfit:
      'Este código no sirve como cupón. Un cupón lleva solo letras y números, de 4 a 15. Cámbialo con Editar.',
  },
  // Precios, la pantalla sencilla. Un curso a la vez, con el curso completo, sus unidades y sus clases
  prices: {
    searchLabel: 'Buscar un curso, unidad o clase',
    searchPlaceholder: 'Curso, unidad o clase',
    // En el catálogo, para que una solicitud no espere sin que se vea
    deletionsWaiting: (n: number) =>
      n === 1
        ? 'Un instructor pide eliminar su curso.'
        : `Hay ${String(n)} solicitudes para eliminar cursos.`,
    deletionsReview: (n: number) => (n === 1 ? 'Revisar la solicitud' : 'Revisar las solicitudes'),
    removedOpen: (n: number) => `Cursos eliminados (${String(n)})`,
    removedClose: 'Cerrar los cursos eliminados',
    courseMenu: (course: string) => `Más acciones de ${course}`,
    rowMenu: (name: string) => `Más acciones de ${name}`,
    openContent: 'Ver su contenido',
    searchEmpty: 'No hay coincidencias.',
    searchKinds: { subject: 'Curso', block: 'Unidad', lesson: 'Clase' },
    coursesTitle: 'Cursos',
    coursesEmpty: 'Todavía no hay cursos. Los crea su instructor en su panel.',
    newCourse: 'Un curso nuevo lo crea su instructor en su panel.',
    newCourseLink: 'Dale ese rol en Personas.',
    newCourseOwn: 'También puedes',
    newCourseOwnLink: 'crear uno a tu nombre.',
    status: {
      unpublished: 'Sin publicar',
      hidden: 'Oculto',
      pending: (n: number) => `${String(n)} por aprobar`,
      missing: (n: number) => (n === 1 ? 'Falta 1 precio' : `Faltan ${String(n)} precios`),
      done: 'Con todos sus precios',
      hiddenLessons: (n: number) => (n === 1 ? '1 clase oculta' : `${String(n)} clases ocultas`),
    },
    counts: (units: number, lessons: number) =>
      `${units === 1 ? '1 unidad' : `${String(units)} unidades`} · ${lessons === 1 ? '1 clase' : `${String(lessons)} clases`}`,
    tableCaption: (course: string) => `Precios, meses y estatus de ${course}`,
    columns: {
      name: 'Curso, unidad o clase',
      sample: 'Muestra',
      status: 'Estatus',
      onSale: 'En venta',
      months: 'Meses',
      monthsShort: 'meses',
      sum: 'Sumar',
      price: 'Precio (MXN)',
      more: 'Más acciones',
    },
    statusNames: {
      published: 'Publicado',
      pending: 'Pendiente',
      draft: 'Borrador',
      hidden: 'Oculto',
      offStore: 'Fuera de la tienda',
    },
    wholeCourse: 'Curso completo',
    noPrice: 'Sin precio',
    samplePrice: 'Gratis',
    sampleNoPrice: 'Es de muestra, se ve sin pagar. Quítale la marca para ponerle precio',
    currency: 'MXN',
    openContentFor: (name: string) => `${name}, abrir su contenido`,
    sampleFor: (name: string) => `${name} es de muestra, se ve sin pagar`,
    monthsFor: (name: string) => `Meses de acceso de ${name}`,
    monthsInvalid: 'Escribe un número de 1 a 36.',
    priceFor: (name: string) => `Precio de ${name}, en pesos con IVA`,
    useSumFor: (name: string) => `Poner en ${name} la suma de sus clases`,
    // La suma cuenta solo lo que el alumno puede comprar. Lo que deja fuera se dice debajo del nombre
    sum: {
      menu: 'Poner la suma de sus clases',
      use: (amount: string) => `Poner la suma de sus clases, ${amount}`,
      missing: (n: number) =>
        n === 1 ? 'Falta el precio de 1 clase' : `Falta el precio de ${String(n)} clases`,
      none: 'No tiene clases a la venta que sumar',
      samples: (n: number) => `${String(n)} de muestra`,
      hidden: (n: number) => (n === 1 ? '1 oculta' : `${String(n)} ocultas`),
      drafts: (n: number) => `${String(n)} en borrador`,
      note: (counted: number, total: number, out: readonly string[]) =>
        `${counted === 0 ? 'No hay clases que sumar' : `Suma ${String(counted)} de ${String(total)} clases`}. No cuenta ${out.join(' ni ')}.`,
    },
    approveCourse: 'Aprobar curso',
    // El interruptor del curso. Público es aprobado y a la venta, oculto es fuera de la tienda
    visibility: {
      public: 'Curso público',
      hiddenHint:
        'Está fuera de la tienda y nadie nuevo lo puede comprar. Quien ya lo compró lo sigue viendo.',
      hideTitle: 'Ocultar el curso',
      hideBody: (course: string) =>
        `${course} sale de la tienda, con sus unidades y sus clases, y nadie nuevo lo podrá comprar. Quien ya lo compró lo sigue viendo. Lo puedes volver a poner público cuando quieras.`,
      hide: 'Sí, ocultar',
      nowHidden: (course: string) => `Listo, ${course} quedó oculto.`,
      nowPublic: (course: string) => `Listo, ${course} ya está público.`,
    },
    // Ocultar o mostrar una clase o una unidad desde su renglón
    hiding: {
      badge: 'Oculta',
      withUnit: 'Oculta con su unidad',
      hide: 'Ocultar',
      show: 'Mostrar',
      hideFor: (name: string) => `Ocultar ${name}`,
      showFor: (name: string) => `Mostrar ${name}`,
      hidden: (name: string) =>
        `Listo, ${name} quedó oculta. Ya no sale en la tienda y quien ya la compró la sigue viendo.`,
      shown: (name: string) => `Listo, ${name} ya no está oculta.`,
      alert: (n: number) =>
        n === 1
          ? 'No sale en la tienda. Es la del renglón amarillo.'
          : 'No salen en la tienda. Son las de los renglones amarillos.',
    },
    // Las unidades se abren y se cierran. Cerrada dice qué tiene adentro
    units: {
      toggle: (name: string) => `Clases de ${name}`,
      openAll: 'Abrir todas las unidades',
      closeAll: 'Cerrar todas las unidades',
      lessons: (n: number) => (n === 1 ? '1 clase' : `${String(n)} clases`),
      unsaved: (n: number) =>
        n === 1 ? '1 cambio sin guardar' : `${String(n)} cambios sin guardar`,
    },
    // Al cambiar de curso con algo escrito en las casillas
    leaveCourse: {
      title: 'Cambios sin guardar',
      body: 'Si cambias de curso se pierde lo que escribiste en las casillas.',
      stay: 'Seguir editando',
      leave: 'Cambiar sin guardar',
    },
    approve: 'Aprobar',
    approveFor: (name: string) => `${name} está pendiente. Aprobar`,
    approveHint: 'Haz clic para aprobar',
    pendingHint:
      'Haz clic en Pendiente para aprobar esa clase o esa unidad, o aprueba todo con el botón de arriba.',
    approved: (name: string, n: number) =>
      n === 0
        ? `Listo, ${name} quedó con su aprobación.`
        : `Listo, ${name}. ${n === 1 ? 'Se publicó 1 clase' : `Se publicaron ${String(n)} clases`}.`,
    approveMissing: (titles: readonly string[]) =>
      titles.length === 1
        ? `Sigue pendiente ${listOf(titles)}, porque no tiene precio. Ponle precio, guarda y aprueba otra vez, o márcala como muestra.`
        : `Siguen pendientes ${listOf(titles)}, porque no tienen precio. Ponles precio, guarda y aprueba otra vez, o márcalas como muestra.`,
    onSaleFor: (name: string) => `${name} en venta`,
    shown: (name: string) => `Listo, ${name} ya está a la venta.`,
    selling: {
      stop: 'Dejar de vender',
      title: 'Dejar de vender',
      body: (name: string) =>
        `${name} ya no se podrá comprar en la tienda. Quien ya lo compró conserva su acceso y el precio queda guardado. Para regresarlo a la venta, prende En venta en su renglón.`,
      stopped: (name: string) => `Listo, ${name} ya no está a la venta.`,
    },
    sampleOn: (name: string) => `Listo, ${name} se ve sin pagar.`,
    sampleOff: (name: string) => `Listo, ${name} ya no es de muestra.`,
    sampleCourse: {
      onTitle: 'Poner todo el curso de muestra',
      onBody: (course: string) =>
        `Cualquiera podrá ver todas las clases de ${course} sin pagar, hasta que las desmarques.`,
      on: 'Sí, todo de muestra',
      offTitle: 'Quitar la muestra de todo el curso',
      offBody: (course: string) =>
        `Las clases de ${course} volverán a verse solo con acceso. Revisa que tengan precio.`,
      off: 'Sí, quitar la muestra',
    },
    quick: {
      save: 'Guardar',
      mixed: 'Varios',
      priceTitle: 'Precio por clase (con IVA)',
      priceLabel: (course: string) => `Precio de cada clase de ${course}, en pesos con IVA`,
      savePrice: (course: string) => `Guardar el precio de cada clase de ${course}`,
      samePrice: 'Todas las clases ya tenían ese precio.',
      confirmTitle: (amount: string) => `Poner ${amount} en todas las clases`,
      confirmBody: (others: number, total: number, amount: string) =>
        `${others === 1 ? '1 clase tiene otro precio y se va a cambiar' : `${String(others)} clases tienen otro precio y se van a cambiar`}. ${total === 1 ? 'La clase costará' : `Las ${String(total)} clases costarán`} ${amount} desde la siguiente compra.`,
      confirm: 'Sí, cambiar',
      monthsTitle: 'Meses de acceso',
      monthsUnit: 'meses',
      monthsLabel: (course: string) => `Meses de acceso de todo ${course}`,
      saveMonths: (course: string) => `Guardar los meses de acceso de todo ${course}`,
      sameMonths: 'Todo el curso ya tenía esos meses.',
      monthsWithPrice: 'Los meses quedaron en la tabla. Se guardan junto con el precio.',
    },
    draft: {
      save: 'Guardar como borrador',
      saved: 'El borrador quedó guardado. Solo tú lo ves y no cambia lo que se cobra.',
      since: (date: string) => `Borrador del ${date}. Solo tú lo ves.`,
      discard: 'Descartar borrador',
    },
    warn: {
      bigChange: (before: string) => `Revisa el monto. Antes costaba ${before}`,
      moreThanLessons: (sum: string) => `Cuesta más que sus clases sueltas, que suman ${sum}`,
      saving: (amount: string) => `El alumno ahorra ${amount} contra comprar las clases sueltas`,
      cheaperThanUnit: (name: string, amount: string) =>
        `Cuesta menos que ${name}, que vale ${amount}`,
      farFromLessons: (typical: string) =>
        `Revisa el monto. Las demás clases de este curso cuestan cerca de ${typical}`,
    },
    tags: {
      newSale: 'Se pone a la venta',
      stillHidden: 'Sigue fuera de la tienda. Para venderlo, prende En venta en su renglón',
      pending: 'Está pendiente. Se vende cuando lo apruebes',
      draft: 'El alumno no lo ve. Se vende cuando se publique',
    },
    viewStore: 'Ver la tienda como alumno',
    nextCourse: (course: string) => `Seguir con ${course}`,
    invalid: 'Escribe un monto mayor a cero, con hasta dos decimales.',
    fixInvalid: 'Corrige lo marcado en rojo para poder guardar.',
    save: (n: number) => (n === 1 ? 'Guardar 1 cambio' : `Guardar ${String(n)} cambios`),
    nothing: 'Sin cambios por guardar',
    undo: 'Deshacer cambios',
    confirmTitle: 'Guardar cambios',
    confirmBody: (n: number, course: string) =>
      `Vas a guardar ${n === 1 ? '1 cambio' : `${String(n)} cambios`} en ${course}. Vale desde la siguiente compra y lo ya vendido sigue igual.`,
    confirm: 'Sí, guardar',
    changeNew: (amount: string) => `Nuevo, ${amount}`,
    changeFromTo: (before: string, after: string) => `${before} → ${after}`,
    changeMonths: (months: number) => (months === 1 ? '1 mes' : `${String(months)} meses`),
    saving: (done: number, total: number) => `Guardando ${String(done)} de ${String(total)}`,
    saved: (n: number) =>
      n === 1 ? 'Quedó guardado 1 cambio.' : `Quedaron guardados ${String(n)} cambios.`,
    partial: (done: number, total: number) =>
      `Se guardaron ${String(done)} de ${String(total)}. Revisa tu conexión y vuelve a guardar los que faltan.`,
  },
  /** La cola Por aprobar. Clases, unidades y cursos en espera, y los cursos que su instructor pide eliminar */
  approvals: {
    caption: 'Lo que espera tu aprobación',
    filtersLabel: 'Qué mostrar',
    filters: { all: 'Todo', content: 'Clases y unidades', deletions: 'Eliminaciones' },
    searchLabel: 'Buscar por clase, curso o instructor',
    searchPlaceholder: 'Clase, curso o instructor',
    columns: {
      content: 'Contenido',
      instructor: 'Instructor',
      state: 'Estado',
      actions: 'Acción',
    },
    kinds: { subject: 'Curso', block: 'Unidad', lesson: 'Clase', deletion: 'Eliminar curso' },
    inside: (kind: string, place: string) => `${kind} de ${place}`,
    noInstructor: 'Sin instructor',
    states: {
      ready: 'Lista para aprobar',
      noPrice: 'Sin precio',
      sample: 'De muestra',
      waiting: 'En espera',
      deletion: 'Piden eliminarlo',
    },
    empty: 'No hay nada por aprobar. Cuando un instructor mande una clase sale aquí.',
    noMatch: 'Nada coincide con lo que buscas.',
    note: 'Aprobar una clase publica también su unidad y su curso si no lo estaban. Una clase sin precio que no es de muestra sigue pendiente.',
    approveFor: (name: string) => `Aprobar ${name}`,
    /** Antes de publicar. Lo mismo que hace admin_approve_course_node */
    confirm: {
      title: (name: string) => `¿Aprobar ${name}?`,
      body: {
        lesson: 'Se publica al aprobarla, junto con su unidad y su curso si no lo estaban.',
        block:
          'Se publica al aprobarla, con sus clases por aprobar y su curso si no lo estaba. Las que no tienen precio ni son de muestra siguen pendientes.',
        subject:
          'Se publica al aprobarlo, con sus unidades y clases por aprobar. Las que no tienen precio ni son de muestra siguen pendientes.',
      },
      yes: 'Sí, aprobar',
      cancel: 'Cancelar',
    },
    review: 'Revisar',
    reviewFor: (name: string) => `Revisar la solicitud de ${name}`,
    openContent: 'Ver contenido',
    goToPrice: 'Ir a su precio',
    goToPriceFor: (name: string) => `Ir al precio de ${name}`,
    close: 'Cerrar el detalle',
    facts: {
      price: 'Precio',
      months: 'Meses de acceso',
      unit: 'Unidad',
      course: 'Curso',
      instructor: 'Instructor',
      pending: 'Por aprobar adentro',
    },
    noMonths: 'Sin definir',
    pendingInside: (n: number) => (n === 1 ? '1 clase' : `${String(n)} clases`),
    count: (n: number) => (n === 1 ? '1 en espera' : `${String(n)} en espera`),
  },
  /** La tabla de Cupones */
  couponList: {
    searchLabel: 'Buscar un código',
    searchPlaceholder: 'Busca un código',
    count: (n: number) => (n === 1 ? '1 cupón' : `${String(n)} cupones`),
    create: 'Crear cupón',
    noMatch: 'Ningún cupón tiene ese código.',
    menuFor: (code: string) => `Más acciones del cupón ${code}`,
  },
  /** Próximos cursos. Las encuestas a la izquierda y los registros de la elegida a la derecha */
  surveys: {
    active: 'Activa',
    interestAndStage: 'Interés y etapa',
    activeFor: (title: string) => `Encuesta de ${title} activa`,
    menuFor: (title: string) => `Más acciones de la encuesta de ${title}`,
    searchLabel: 'Buscar por nombre o correo',
    searchPlaceholder: 'Nombre o correo',
    searchEmpty: 'Nadie coincide con lo que buscas.',
    searchBusy: 'Buscando en todos los registros',
    found: (n: number, shown: number) =>
      n > shown
        ? `${String(n)} registros coinciden. Se muestran los primeros ${String(shown)}.`
        : n === 1
          ? '1 registro coincide.'
          : `${String(n)} registros coinciden.`,
  },
  instructors: {
    listEmpty: 'Todavía no hay instructores. Dale ese rol a alguien en Personas.',
    save: 'Guardar',
    createProfile: 'Crear perfil del instructor',
    choose: 'Seleccionar instructor',
    ownerLabel: 'Instructor',
    ownerLabelFor: (title: string) => `Instructor de ${title}`,
    noOwner: 'Sin instructor, lo maneja la administración',
    assigned: 'El instructor quedó asignado.',
    assignFor: (title: string) => `Guardar al instructor de ${title}`,
    unknownOwner: 'su instructor actual',
    noOwnerShort: 'nadie, lo maneja la administración',
    current: (name: string) => `Lo da ${name}`,
    reassignTitle: 'Cambiar de instructor',
    reassignBody: (subject: string, from: string, to: string) =>
      `${subject} pasará de ${from} a ${to}. ${from} deja de poder editarlo.`,
    reassignConfirm: 'Sí, cambiar',
  },
} as const;
