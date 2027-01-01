// Textos del carrito con cupones. La pantalla del carrito, el botón de agregar, el resultado de una compra con carrito y el
// panel de cupones del admin. Registrado en es-MX.ts bajo t.lanes.cart. El contador de la barra superior no vive aquí
// sino en shellNav.ts, porque va en el JavaScript inicial. Español de México con trato de tú. Ningún monto va escrito
import { shellNavText } from './shellNav';
import { rateLimitedText } from './rateLimited';

/** Por qué el servidor no acepta un cupón. Las llaves son las de coupon_reason de la base */
const couponReasons = {
  not_found: 'Ese código no existe. Revisa que esté bien escrito.',
  inactive: 'Ese cupón ya no está activo.',
  not_started: 'Ese cupón todavía no empieza.',
  expired: 'Ese cupón ya venció.',
  exhausted: 'Ese cupón ya se agotó.',
  user_limit: 'Ya usaste este cupón todas las veces que permite.',
  not_applicable: 'Ese cupón no aplica a los productos de tu carrito.',
  too_many_attempts: 'Probaste muchos códigos seguidos. Espera una hora y vuelve a intentar.',
} as const;

export const cartLaneText = {
  paths: {
    cart: shellNavText.paths.cart,
  },
  screen: {
    title: 'Tu carrito',
    /** De la maqueta de interiores. Ricardo aprobó decir que el acceso llega al confirmarse el pago */
    introTitle: 'Estás a un paso de empezar a estudiar',
    intro: 'Pago único, sin mensualidades.',
    /** Sigue al de arriba. En el teléfono no va, para que las formas de pago y el botón quepan sin bajar */
    introAccess: 'Tu acceso se activa en cuanto se confirma tu pago.',
    linesLabel: 'Productos en tu carrito',
    summaryLabel: 'Resumen de tu compra',
    loading: 'Calculando tu total',
    empty: {
      title: 'Tu carrito está vacío',
      description:
        'Agrega clases, unidades o cursos desde el catálogo y págalos juntos, con un solo pago.',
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
    unknownProduct: 'Un producto de tu carrito',
    /** Bajo el nombre de cada cosa, qué es y de qué curso */
    about: {
      course: 'Curso completo',
      unit: (course: string) => `Unidad de ${course}`,
      lesson: (course: string) => `Clase de ${course}`,
    },
    includesTitle: 'Incluye',
    kinds: { lesson: 'Clase', block: 'Curso', subject: 'Materia' },
    flags: {
      already_owned: 'Ya tienes acceso. No se cobra y no entra en el total.',
      unavailable: 'Ya no está a la venta. No entra en el total.',
      no_price: 'Todavía no tiene precio. No entra en el total.',
      cart_overlap:
        'Se traslapa con otro producto de tu carrito y no entra en el total. Quítalo, o quita el otro para incluir este.',
    },
    flagsSummary: (count: number) =>
      count === 1
        ? 'Un producto de tu carrito no entra en el total. Está señalado abajo.'
        : `${String(count)} productos de tu carrito no entran en el total. Están señalados abajo.`,
    tooMany: (max: number) =>
      `Tu carrito pasa de ${String(max)} productos. Quita algunos para pagar.`,
    minCharge: (min: string) =>
      `El total mínimo de una compra es ${min}. Agrega otro producto o quita el cupón.`,
    minChargeCredits: (min: string) =>
      `El total mínimo de una compra es ${min}. Usa tus créditos para cubrirla completa, agrega otro producto o quita el cupón.`,
    invalid: 'No pudimos leer tu carrito. Quita los productos y vuelve a agregarlos.',
  },
  coupon: {
    label: 'Cupón de descuento',
    placeholder: 'Agregar cupón',
    apply: 'Aplicar',
    applying: 'Revisando el cupón',
    remove: 'Quitar cupón',
    applied: (code: string) => `Cupón ${code} aplicado.`,
    removed: 'Quitaste el cupón.',
    reasons: couponReasons,
  },
  // Usar los créditos por invitar. Las cantidades las manda el servidor
  credits: {
    label: 'Usar mis créditos',
    balance: (available: string) => `Tienes ${available}.`,
    usable: (usable: string, share: number) =>
      share >= 100
        ? `En esta compra puedes usar ${usable}. También los puedes juntar con un cupón.`
        : `En esta compra puedes usar ${usable}. Cubren hasta el ${String(share)} % de lo que queda por pagar de cada producto, también con un cupón.`,
    // Cabían más y se frenaron. La pasarela no cobra montos tan chicos
    held: (min: string) =>
      `No caben más porque el pago mínimo es de ${min}. Cuando tus créditos alcancen para todo, no pagas nada.`,
    notHere:
      'En esta compra no se pueden usar, porque lo que faltaría por pagar no llega al pago mínimo.',
    // La regla de antes, mientras el servidor no tenga la nueva
    before: {
      usable: (usable: string, share: number) =>
        `En esta compra puedes usar ${usable}. Cubren hasta el ${String(share)} % del precio de cada producto y no se juntan con un cupón.`,
      withCoupon: 'No se juntan con un cupón. Quita el cupón si prefieres usarlos.',
      notHere: 'En esta compra no se pueden usar, porque el total quedaría debajo del mínimo.',
    },
    added: 'Tus créditos ya están en el total.',
    removed: 'Quitaste tus créditos del total.',
  },
  summary: {
    subtotal: 'Subtotal',
    credits: 'Tus créditos',
    discount: (code: string | null) => (code ? `Descuento, cupón ${code}` : 'Descuento'),
    total: 'Total',
    // Lo del carrito puede ser una clase, una unidad o un curso, por eso se cuentan productos
    courses: (count: number) => (count === 1 ? '1 producto' : `${String(count)} productos`),
    noDiscountChange: 'El descuento ya viene en el precio de cada producto.',
  },
  // Cuánto se ahorra y a cuántas clases equivale. La cuenta vive en src/features/cart/savings.ts
  savings: {
    label: 'Lo que te ahorras',
    total: (amount: string) => `Te ahorras ${amount}`,
    bundle: 'Frente a comprar lo mismo por separado.',
    coupon: 'Con tu cupón.',
    both: (bundle: string, coupon: string) =>
      `${bundle} frente a comprar lo mismo por separado y ${coupon} con tu cupón.`,
    equals: (count: number) =>
      count === 1 ? 'Equivale a 1 clase' : `Equivale a ${String(count)} clases`,
    equalsMore: (count: number) =>
      count === 1 ? 'Equivale a más de 1 clase' : `Equivale a más de ${String(count)} clases`,
    basis: (amount: string) =>
      `Calculado con el precio normal de las clases que llevas, ${amount} en promedio.`,
  },
  pay: {
    methodsLabel: 'Elige tu método de pago',
    /** Junto a las marcas de lo que hoy se acepta. Un medio apagado no sale */
    acceptedLabel: 'Puedes pagar con',
    oxxoOver: (max: string) => `OXXO acepta hasta ${max} por compra y tu total lo pasa.`,
    submit: 'Ir a pagar',
    submitting: 'Preparando tu pago',
    // Una compra que el cupón y los créditos dejan en 0
    confirm: 'Confirmar compra',
    confirming: 'Confirmando tu compra',
    freeNote:
      'No tienes que pagar nada. Al confirmar se usan tus créditos y tu acceso se activa enseguida. Si pides una devolución, regresan tus créditos y no dinero.',
    blocked: 'Quita los productos señalados o resuelve el aviso para poder pagar.',
    // Junto al botón de pagar. Lo mismo dice la Ayuda
    accountNote: 'El acceso queda en la cuenta con la que pagas.',
    refundNote:
      'Puedes pedir tu devolución en los primeros 7 días si viste menos del 10 % de lo que compraste.',
    refundLink: 'Ver política de devoluciones',
    totalChanged: (total: string, button: string) =>
      `El total cambió a ${total}. Revísalo y vuelve a pulsar ${button}.`,
    failures: {
      invalid: 'No pudimos leer tu compra. Vuelve a intentarlo.',
      unauthorized: 'Inicia sesión para pagar.',
      unavailable: 'Uno de tus productos no está disponible por ahora. Lo señalamos en tu carrito.',
      no_price: 'Uno de tus productos todavía no tiene precio. Lo señalamos en tu carrito.',
      already_owned: 'Ya tienes acceso a uno de tus productos. Lo señalamos en tu carrito.',
      pending_overlap:
        'Tienes un pago en espera de otra compra que incluye alguno de estos productos. No abrimos otro para que no pagues dos veces. Revisa cómo va ese pago antes de intentarlo de nuevo.',
      cart_overlap:
        'Dos de tus productos incluyen el mismo contenido. Quita uno de los dos para pagar.',
      too_many_items:
        'Tu carrito tiene más productos de los que caben en una compra. Quita algunos.',
      method_limit: 'OXXO no acepta compras de este monto. Elige tarjeta o SPEI.',
      min_charge:
        'El total no llega al mínimo de una compra. Agrega otro producto o quita el cupón.',
      coupon_invalid: 'No pudimos aplicar el cupón.',
      price_changed: 'El total cambió. Revísalo y vuelve a intentarlo.',
      provider: 'No pudimos preparar tu pago. Intenta de nuevo en un momento.',
      not_configured: 'El pago todavía no está disponible. Intenta más tarde.',
      rate_limited: rateLimitedText,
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
    /** Bajo Ver carrito, para que se sepa que ya quedó agregado. Quitar lo saca sin ir al carrito */
    listed: 'En tu carrito',
    remove: 'Quitar',
    added: (title: string) => `Agregaste ${title} a tu carrito.`,
    // El botón agrega cursos, unidades y clases, así que estos avisos no dicen curso
    full: (max: number) => `Tu carrito ya tiene ${String(max)} productos. Págalos o quita alguno.`,
    invalid: 'No pudimos agregarlo a tu carrito. Intenta de nuevo.',
  },
  // La pantalla de /compra/resultado cuando viene de una compra con carrito (?carrito=)
  result: {
    itemsLabel: 'Productos de esta compra',
    itemActive: 'Acceso activo',
    itemWaiting: 'En espera del pago',
    itemRefunded: 'Devuelto',
    itemInactive: 'Sin acceso',
    backToCart: 'Volver al carrito',
    // La compra sigue pendiente y no tiene ficha ni datos de transferencia. Puede ser que el alumno no terminó
    unfinished:
      'Si no terminaste el pago, tu carrito sigue como lo dejaste. Puedes volver y elegir otra forma de pago.',
    totalLabel: 'Total de la compra',
    couponLine: (code: string) => `Cupón ${code}`,
    creditsLine: 'Tus créditos',
    creditsBack: 'Los créditos que ibas a usar ya están de vuelta en tu saldo.',
    paidBody: 'Lo que compraste ya está activo.',
    paidWaitingAccess: 'Estamos activando tu acceso. Esto tarda unos segundos.',
    // Una compra que quedó en 0 con cupón, créditos o los dos. No hubo ningún pago
    freeTitle: 'Tu compra quedó lista',
    freeBody: 'Tu acceso ya está activo.',
    itemActivating: 'Activando tu acceso',
  },
  // El panel de cupones del admin, una pestaña de Cursos
  admin: {
    tab: 'Cupones',
    title: 'Cupones',
    listLabel: 'Catálogo de códigos',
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
      products: 'Lo que elegiste',
      subjects: 'Cursos elegidos',
    },
    scopeCount: (kind: 'products' | 'subjects', count: number) =>
      kind === 'products'
        ? count === 1
          ? '1 producto'
          : `${String(count)} productos`
        : count === 1
          ? '1 curso'
          : `${String(count)} cursos`,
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
    renew: 'Renovar',
    edit: 'Editar',
    remove: 'Eliminar',
    renewLabel: (code: string) => `Renovar el cupón ${code}`,
    editLabel: (code: string) => `Editar el cupón ${code}`,
    removeLabel: (code: string) => `Eliminar el cupón ${code}`,
    updated: (code: string) => `Listo, cambió el cupón ${code}.`,
    renewTitle: (code: string) => `Renovar ${code}`,
    renewBody: 'Elige hasta qué día sirve. Ese día también cuenta.',
    renewUntil: 'Vigencia',
    renewNeeded: 'Elige un día de hoy en adelante.',
    removeTitle: (code: string) => `Eliminar ${code}`,
    removeBody:
      'Sale del catálogo y deja de servir. Las compras que ya lo usaron conservan su descuento. El código no se puede volver a crear.',
    removeConfirm: 'Sí, eliminar',
    removed: (code: string) => `El cupón ${code} quedó eliminado.`,
    form: {
      title: 'Crear un cupón',
      editTitle: (code: string) => `Editar el cupón ${code}`,
      code: 'Código',
      codeHint: 'De 4 a 15 letras o números.',
      kind: 'Tipo de descuento',
      kindPlaceholder: 'Elegir…',
      percent: 'Porcentaje',
      fixed: 'Monto fijo',
      value: 'Valor',
      valuePercent: 'Por ciento',
      valueFixed: 'Pesos',
      uses: 'Usos',
      usesHint: 'Cuántas veces sirve en total. Vacío es sin tope.',
      until: 'Vigencia',
      untilHint: 'El último día que sirve. Vacío es sin fecha final.',
      emptyHint:
        'Usos vacío es sin tope y Vigencia vacía es sin fecha final. Cada alumno lo usa una vez.',
      editHint: 'Los cambios cuentan para compras nuevas.',
      scopeAll: 'Todo el catálogo',
      scopeProducts: 'Unidades y clases sueltas',
      scopeSubjects: 'Cursos completos',
      targets: 'Aplicar a',
      targetsPlaceholder: 'Elija uno o más elementos…',
      targetsCount: (kind: 'products' | 'subjects', n: number) =>
        kind === 'subjects'
          ? `${String(n)} ${n === 1 ? 'curso' : 'cursos'}`
          : `${String(n)} ${n === 1 ? 'elemento' : 'elementos'}`,
      targetsHint:
        'Marca de un solo grupo. Para pasar a otro, quita antes lo marcado. Un curso completo incluye lo que le agregues después.',
      targetsSearch: 'Buscar una unidad o clase',
      targetsEmpty: 'No hay nada para elegir todavía.',
      targetsLoading: 'Cargando los cursos',
      targetsFailed: 'No pudimos cargar los cursos. Cierra la lista y ábrela de nuevo.',
      submit: 'Crear cupón',
      save: 'Guardar',
      cancel: 'Cancelar',
      submitting: 'Guardando…',
      created: (code: string) => `Listo, creaste el cupón ${code}.`,
      errors: {
        code: 'El código lleva de 4 a 15 letras o números.',
        kind: 'Elige un tipo.',
        value: 'Escribe un valor válido.',
        valuePercent: 'El porcentaje debe ser mayor a 0 y menor a 100.',
        valueFixed: 'El monto debe ser mayor a 0 y llevar hasta dos decimales.',
        until: 'Elige un día de hoy en adelante.',
        uses: 'Un número entero mayor a 0, o vacío.',
        targets: 'Elige al menos un elemento.',
        duplicate: 'Ese código ya existe.',
        failed: 'No pudimos guardar el cupón. Intenta de nuevo.',
        denied: 'Tu cuenta no puede crear ni cambiar cupones.',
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
