// Textos del carrito con cupones. La pantalla del carrito, el botón de agregar, el resultado de una compra con carrito y el
// panel de cupones del admin. Registrado en es-MX.ts bajo t.lanes.cart. El contador de la barra superior no vive aquí
// sino en shellNav.ts, porque va en el JavaScript inicial. Español de México con trato de tú. Ningún monto va escrito
import { shellNavText } from './shellNav';

/** Por qué el servidor no acepta un cupón. Las llaves son las de coupon_reason de la base */
const couponReasons = {
  not_found: 'Ese código no existe. Revisa que esté bien escrito.',
  inactive: 'Ese cupón ya no está activo.',
  not_started: 'Ese cupón todavía no empieza.',
  expired: 'Ese cupón ya venció.',
  exhausted: 'Ese cupón ya se agotó.',
  user_limit: 'Ya usaste este cupón todas las veces que permite.',
  not_applicable: 'Ese cupón no aplica a los cursos de tu carrito.',
  too_many_attempts: 'Probaste muchos códigos seguidos. Espera una hora y vuelve a intentar.',
} as const;

export const cartLaneText = {
  paths: {
    cart: shellNavText.paths.cart,
  },
  screen: {
    title: 'Tu carrito',
    description: 'Revisa tus cursos, aplica un cupón y paga todo en una sola compra.',
    linesLabel: 'Cursos en tu carrito',
    summaryLabel: 'Resumen de tu compra',
    loading: 'Calculando tu total',
    empty: {
      title: 'Tu carrito está vacío',
      description: 'Agrega cursos desde el catálogo y págalos juntos, con un solo pago.',
      action: 'Ver cursos',
    },
    error: {
      title: 'No pudimos calcular tu total',
      description: 'Tu carrito sigue guardado. Intenta de nuevo en un momento.',
      retry: 'Volver a calcular',
    },
    device: {
      title: 'Revisa tu carrito desde tu dispositivo activo',
      description:
        'Tu cuenta está activa en otro dispositivo, por eso aquí no podemos calcular tu total. Tu carrito sigue guardado.',
    },
    remove: 'Quitar',
    removeLabel: (title: string) => `Quitar ${title} del carrito`,
    removed: (title: string) => `Quitaste ${title} de tu carrito.`,
    unknownCourse: 'Un curso de tu carrito',
    kinds: { lesson: 'Clase', block: 'Curso', subject: 'Materia' },
    flags: {
      already_owned: 'Ya tienes acceso a este curso. No se cobra y no entra en el total.',
      unavailable: 'Este curso dejó de venderse. No entra en el total.',
      no_price: 'Este curso todavía no tiene precio. No entra en el total.',
      cart_overlap:
        'Se traslapa con otro curso de tu carrito y no entra en el total. Quítalo, o quita el otro para incluir este.',
    },
    flagsSummary: (count: number) =>
      count === 1
        ? 'Un curso de tu carrito no entra en el total. Está señalado abajo.'
        : `${String(count)} cursos de tu carrito no entran en el total. Están señalados abajo.`,
    tooMany: (max: number) => `Tu carrito pasa de ${String(max)} cursos. Quita algunos para pagar.`,
    minCharge: (min: string) =>
      `El total mínimo de una compra es ${min}. Agrega otro curso o quita el cupón.`,
    invalid: 'No pudimos leer tu carrito. Quita los cursos y vuelve a agregarlos.',
  },
  coupon: {
    label: 'Cupón de descuento',
    hint: 'Si tienes un código, escríbelo aquí.',
    apply: 'Aplicar',
    applying: 'Revisando el cupón',
    remove: 'Quitar cupón',
    applied: (code: string) => `Cupón ${code} aplicado.`,
    removed: 'Quitaste el cupón.',
    reasons: couponReasons,
  },
  summary: {
    subtotal: 'Subtotal',
    discount: (code: string | null) => (code ? `Descuento, cupón ${code}` : 'Descuento'),
    total: 'Total',
    courses: (count: number) => (count === 1 ? '1 curso' : `${String(count)} cursos`),
    noDiscountChange: 'El descuento ya viene en el precio de cada curso.',
  },
  pay: {
    methodsLabel: 'Cómo quieres pagar',
    oxxoOver: (max: string) => `OXXO acepta hasta ${max} por compra y tu total lo pasa.`,
    submit: 'Ir a pagar',
    submitting: 'Preparando tu pago',
    blocked: 'Quita los cursos señalados o resuelve el aviso para poder pagar.',
    refundNote: 'Puedes pedir tu devolución en los primeros 7 días si viste menos del 10 %.',
    refundLink: 'Ver política de devoluciones',
    totalChanged: (total: string) =>
      `El total cambió a ${total}. Revísalo y vuelve a pulsar Ir a pagar.`,
    failures: {
      invalid: 'No pudimos leer tu compra. Vuelve a intentarlo.',
      unauthorized: 'Inicia sesión para pagar.',
      unavailable: 'Uno de tus cursos no está disponible por ahora. Lo señalamos en tu carrito.',
      no_price: 'Uno de tus cursos todavía no tiene precio. Lo señalamos en tu carrito.',
      already_owned: 'Ya tienes acceso a uno de tus cursos. Lo señalamos en tu carrito.',
      pending_overlap:
        'Tienes un pago en espera de otra compra que incluye alguno de estos cursos. Termina ese pago o espera a que venza. Si era una transferencia SPEI, vuelve a esa compra y elige otra forma de pago para cancelarla.',
      cart_overlap:
        'Dos de tus cursos incluyen el mismo contenido. Quita uno de los dos para pagar.',
      too_many_items: 'Tu carrito tiene más cursos de los que caben en una compra. Quita algunos.',
      method_limit: 'OXXO no acepta compras de este monto. Elige tarjeta o SPEI.',
      min_charge: 'El total no llega al mínimo de una compra. Agrega otro curso o quita el cupón.',
      coupon_invalid: 'No pudimos aplicar el cupón.',
      price_changed: 'El total cambió. Revísalo y vuelve a pulsar Ir a pagar.',
      provider: 'No pudimos preparar tu pago. Intenta de nuevo en un momento.',
      not_configured: 'El pago todavía no está disponible. Intenta más tarde.',
      unsafe_url: 'No pudimos abrir la página de pago. Intenta de nuevo.',
      failed: 'No pudimos preparar tu pago. Intenta de nuevo en un momento.',
    },
  },
  guest: {
    title: 'Entra para ver tu total y pagar',
    body: 'Tu carrito se queda guardado en este dispositivo. Al entrar calculamos tu total, con tu cupón si tienes uno.',
    signIn: 'Entrar',
    signUp: 'Crear cuenta',
    listLabel: 'Precio de lista',
  },
  add: {
    add: 'Agregar al carrito',
    inCart: 'Ver carrito',
    added: (title: string) => `Agregaste ${title} a tu carrito.`,
    full: (max: number) => `Tu carrito ya tiene ${String(max)} cursos. Págalos o quita alguno.`,
    invalid: 'No pudimos agregar este curso. Intenta de nuevo.',
  },
  // La pantalla de /compra/resultado cuando viene de una compra con carrito (?carrito=)
  result: {
    itemsLabel: 'Cursos de esta compra',
    itemActive: 'Acceso activo',
    itemWaiting: 'En espera del pago',
    itemRefunded: 'Devuelto',
    itemInactive: 'Sin acceso',
    backToCart: 'Volver al carrito',
    totalLabel: 'Total de la compra',
    couponLine: (code: string) => `Cupón ${code}`,
    paidBody: 'Tus cursos ya están activos.',
    paidWaitingAccess: 'Estamos activando tus cursos. Esto tarda unos segundos.',
  },
  // El panel de cupones del admin, una pestaña de Cursos
  admin: {
    tab: 'Cupones',
    title: 'Cupones',
    description:
      'Crea códigos de descuento para el carrito. El código, el tipo y el valor no cambian después de crear el cupón, para que nadie vea un descuento distinto al que se anunció.',
    listLabel: 'Cupones',
    empty: 'Todavía no hay cupones.',
    retry: 'Intentar de nuevo',
    columns: {
      code: 'Código',
      discount: 'Descuento',
      scope: 'Aplica a',
      validity: 'Vigencia',
      uses: 'Usos',
      status: 'Estado',
      actions: 'Acciones',
    },
    kinds: { percent: 'Porcentaje', fixed: 'Monto fijo' },
    percentOf: (value: string) => `${value} %`,
    scopes: {
      all: 'Todo el catálogo',
      products: 'Productos elegidos',
      subjects: 'Materias elegidas',
    },
    scopeCount: (kind: 'products' | 'subjects', count: number) =>
      kind === 'products'
        ? count === 1
          ? '1 producto'
          : `${String(count)} productos`
        : count === 1
          ? '1 materia'
          : `${String(count)} materias`,
    validity: {
      from: (date: string) => `Desde ${date}`,
      until: (date: string) => `hasta ${date}`,
      noEnd: 'sin fecha final',
    },
    uses: {
      paid: (n: number, max: number | null) =>
        max === null ? `${String(n)} pagados` : `${String(n)} de ${String(max)} pagados`,
      pending: (n: number) => `${String(n)} en espera de pago`,
      overLimit: (n: number) => `${String(n)} fuera del tope`,
      given: (amount: string) => `Descontado, ${amount}`,
      perUser: (n: number) => (n === 1 ? '1 uso por alumno' : `${String(n)} usos por alumno`),
    },
    status: { active: 'Activo', inactive: 'Apagado', ended: 'Vencido' },
    deactivate: 'Apagar',
    activate: 'Activar',
    deactivateLabel: (code: string) => `Apagar el cupón ${code}`,
    activateLabel: (code: string) => `Activar el cupón ${code}`,
    updated: (code: string) => `Listo, cambió el cupón ${code}.`,
    form: {
      title: 'Crear un cupón',
      code: 'Código',
      codeHint: 'De 4 a 32 letras, números o guiones. Se guarda en mayúsculas.',
      kind: 'Tipo de descuento',
      percent: 'Porcentaje',
      fixed: 'Monto fijo en pesos',
      value: 'Valor',
      valuePercentHint: 'Un porcentaje mayor a 0 y menor a 100.',
      valueFixedHint: 'Pesos, con hasta dos decimales.',
      validFrom: 'Empieza',
      validFromHint: 'Si lo dejas vacío, empieza al crearlo.',
      validUntil: 'Termina',
      validUntilHint: 'Si lo dejas vacío, no termina.',
      maxRedemptions: 'Tope total de usos',
      maxRedemptionsHint: 'Si lo dejas vacío, no hay tope.',
      maxPerUser: 'Usos por alumno',
      scope: 'Qué cubre',
      scopeAll: 'Todo el catálogo',
      scopeProducts: 'Productos elegidos',
      scopeSubjects: 'Materias elegidas',
      targetsLabel: 'Elige a qué aplica',
      targetsEmpty: 'No hay nada para elegir todavía.',
      targetsLoading: 'Cargando productos y materias',
      note: 'Nota interna',
      noteHint: 'Solo la ve el equipo. Hasta 500 letras.',
      submit: 'Crear cupón',
      submitting: 'Creando el cupón',
      created: (code: string) => `Listo, creaste el cupón ${code}.`,
      errors: {
        code: 'El código lleva de 4 a 32 letras, números o guiones.',
        value: 'Escribe un valor válido.',
        valuePercent: 'El porcentaje debe ser mayor a 0 y menor a 100.',
        valueFixed: 'El monto debe ser mayor a 0 y llevar hasta dos decimales.',
        dates: 'La fecha final debe ser después de la inicial.',
        maxRedemptions: 'El tope total debe ser un número entero mayor a 0, o déjalo vacío.',
        maxPerUser: 'Los usos por alumno deben ser un número entero mayor a 0.',
        targets: 'Elige al menos una opción de la lista.',
        duplicate: 'Ese código ya existe.',
        failed: 'No pudimos crear el cupón. Intenta de nuevo.',
        denied: 'Tu cuenta no puede crear cupones.',
      },
    },
    failed: {
      network: 'No pudimos conectar con el servidor. Intenta de nuevo.',
      denied: 'Tu cuenta no puede ver ni cambiar cupones.',
      invalid: 'No pudimos leer la respuesta del servidor.',
      failed: 'No pudimos completar la acción. Intenta de nuevo.',
    },
  },
} as const;
