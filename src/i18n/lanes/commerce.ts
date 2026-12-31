// Textos del carril Dinero. Compra, devoluciones y planes (bloques B). F0 lo deja vacío y registrado en es-MX.ts bajo t.lanes.commerce, para que
// los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú
import { commercePaths } from './commercePaths';
import { rateLimitedText } from './rateLimited';

export const commerceLaneText = {
  paths: commercePaths,
  // B1. La compra de un curso con un solo pago
  purchase: {
    regionLabel: 'Comprar este curso',
    title: 'Compra con un solo pago',
    intro: 'Pagas una vez y tu acceso se activa solo, sin renovación automática.',
    methodsLabel: 'Cómo quieres pagar',
    methods: {
      card: {
        label: 'Tarjeta',
        hint: 'Tu acceso se activa al instante.',
      },
      oxxo: {
        label: 'OXXO',
        hint: 'Te damos una ficha para pagar en tienda. Tu acceso se activa cuando llega el pago.',
      },
      spei: {
        label: 'Transferencia SPEI',
        hint: 'Te damos los datos para transferir. Tu acceso se activa cuando llega el pago.',
      },
      // Con la bandera courseWallets. Cada billetera tiene su botón, solo con su marca y su nombre
      applePay: { label: 'Apple Pay' },
      googlePay: { label: 'Google Pay' },
      // Con courseWallets y courseStripeHosted, sin Mercado Pago. La misma tarjeta de Stripe, que en su página muestra las billeteras del aparato
      wallets: {
        label: 'Apple Pay, Google Pay o tarjeta',
        hint: 'Te llevamos a la página de pago de Stripe. Si tu teléfono o tu navegador tienen Apple Pay o Google Pay, pagas con un toque. Tu acceso se activa al instante.',
        // Con la llave publicable de Stripe los botones de la billetera salen en la misma página
        hintDirect:
          'Si tu teléfono o tu navegador tienen Apple Pay o Google Pay, sus botones salen aquí mismo y pagas con un toque. Con tarjeta, Ir a pagar te lleva a la página de Stripe. Tu acceso se activa al instante.',
      },
      // Con la bandera courseMercadoPago, en el carrito y en la compra de un solo curso. Solo su marca y su nombre
      mercadopago: { label: 'Mercado Pago' },
    },
    priceLabel: 'Precio',
    priceMissing: 'Este curso todavía no tiene precio.',
    // Sin Mercado Pago la tarjeta ya viene elegida. Los botones de la billetera se piden con este botón
    showWallets: 'Mostrar Apple Pay y Google Pay',
    submit: 'Ir a pagar',
    // Plazo y porcentaje de la política de devoluciones (docs legales). Los aplica el servidor
    refundNote:
      'Puedes pedir tu devolución en los primeros 7 días si viste menos del 10 % de lo que compraste.',
    refundLink: 'Ver política de devoluciones',
    submitting: 'Preparando tu pago',
    // El enlace que acompaña al aviso de un pago en espera que estorba. Ahí se ve esa compra y se sigue su pago
    seeMyPurchases: 'Ver mis compras',
    failures: {
      invalid: 'No pudimos leer tu compra. Vuelve a intentarlo.',
      unauthorized: 'Inicia sesión para comprar.',
      unavailable: 'Este curso no está disponible por ahora.',
      no_price: 'Este curso todavía no tiene precio.',
      already_owned: 'Ya tienes acceso a este curso.',
      pending_overlap:
        'Tienes un pago en espera de otra compra que incluye este curso o que está incluido en él. No abrimos otro para que no pagues dos veces. Revisa cómo va ese pago antes de intentarlo de nuevo.',
      // Sin Mercado Pago, cuando el alumno ya abrió su pago con Ir a pagar, regresó con atrás y pidió Apple Pay o
      // Google Pay. Los botones se quitan y Ir a pagar retoma ese pago si es la orden suelta de este curso (create-course-checkout la reusa).
      // Si el pago abierto es un carrito u otro producto que se traslapa, el servidor vuelve a contestar pending_overlap
      pending_overlap_resume:
        'Ya tienes un pago abierto que incluye este curso, así que no abrimos otro. Si lo empezaste aquí, pulsa Ir a pagar para retomarlo. Si es de otra compra, termínala o espera a que venza.',
      not_configured: 'El pago todavía no está disponible. Intenta más tarde.',
      rate_limited: rateLimitedText,
      unsafe_url: 'No pudimos abrir la página de pago. Intenta de nuevo.',
      failed: 'No pudimos preparar tu pago. Intenta de nuevo en un momento.',
      // Solo con Mercado Pago, que cobra un solo curso como una compra con carrito y revisa el precio que viste
      price_changed:
        'El precio de este curso cambió. Recarga la página para ver el precio vigente y vuelve a intentarlo.',
      min_charge: 'Este curso no llega al monto mínimo de una compra en línea.',
    },
    // Una ficha de OXXO o una transferencia que el alumno dejó sin pagar y que estorba a esta compra
    waitingVoucher: {
      title: 'Tienes una ficha o una transferencia sin pagar',
      body: 'Es de una compra tuya que incluye algo de lo que vas a pagar. Puedes seguir con ese pago o cancelarlo y pagar lo que tienes aquí.',
      paidAlready:
        'Si ya la pagaste, no la canceles. Un pago en OXXO puede tardar hasta 3 días en verse aquí.',
      coupon: 'Si esa compra tenía un cupón, al cancelarla tienes que volver a escribirlo.',
      failed:
        'No pudimos confirmar que ese pago se canceló. Puede que ya esté hecho o en camino. Tu carrito sigue igual. Revisa cómo va ese pago antes de intentarlo de nuevo.',
      follow: 'Ver ese pago',
      discard: 'No la voy a pagar, cancelarla y seguir',
    },
    demoLabel: 'Demostración. Aquí no se cobra nada.',
  },
  // B1. La pantalla a la que regresa el alumno después de pagar
  result: {
    regionLabel: 'Resultado de tu compra',
    loading: 'Revisando tu pago',
    // También llega aquí quien vuelve de Mercado Pago con la tarjeta rechazada, así que no se dice que canceló
    canceledTitle: 'No se completó tu pago',
    canceledBody:
      'No se hizo ningún cobro. Si tu tarjeta fue rechazada, prueba con otra o elige otra forma de pago.',
    notFoundTitle: 'No encontramos esa compra',
    notFoundBody: 'Revisa que hayas abierto el enlace completo.',
    deviceTitle: 'Revisa tu pago desde tu dispositivo activo',
    deviceBody:
      'Tu cuenta está activa en otro dispositivo, por eso aquí no podemos mostrarte el estado. Tu pago se registra igual y tu acceso aparece cuando entres desde tu dispositivo activo.',
    signedOutTitle: 'Entra a tu cuenta para ver tu compra',
    signedOutBody:
      'Tu pago no se pierde. Si pagaste, quedó registrado en tu cuenta. Entra con el mismo correo con el que compraste y aquí mismo verás cómo va.',
    errorTitle: 'No pudimos revisar tu compra',
    errorBody: 'Tu pago no se pierde. Vuelve a intentarlo en un momento.',
    retry: 'Volver a revisar',
    paidTitle: '¡Gracias por tu pago!',
    paidBody: 'Tu acceso ya está activo.',
    paidWaitingAccess: 'Estamos activando tu acceso. Esto tarda unos segundos.',
    pendingTitle: 'Estamos esperando tu pago',
    pendingCard: 'Estamos confirmando tu pago con el banco. Esto tarda unos segundos.',
    pendingOxxo:
      'Paga la ficha en cualquier OXXO. Cuando llegue el pago, tu acceso se activa solo y esta pantalla se actualiza.',
    pendingSpei:
      'Haz la transferencia con los datos que te dimos. Cuando llegue el pago, tu acceso se activa solo y esta pantalla se actualiza.',
    pendingMercadoPago:
      'Tu pago está pendiente en Mercado Pago. Si elegiste OXXO o transferencia, Mercado Pago te mandó la ficha o los datos por correo. Tu acceso se activa solo cuando se confirme el pago y esta pantalla se actualiza.',
    pendingKeep:
      'Puedes cerrar esta pantalla. Te avisamos con tu acceso activo cuando el pago llegue.',
    expiresAt: (date: string) => `La ficha vale hasta ${date}.`,
    // El enlace a la página de Stripe con la ficha de OXXO o los datos de la transferencia. Solo sale si el servidor
    // lo tiene guardado para esa compra
    openSlip: {
      oxxo: 'Abrir mi ficha de pago',
      spei: 'Abrir los datos de mi transferencia',
    },
    slipNewTab: 'se abre en otra pestaña',
    // Sin enlace guardado, como en una compra con carrito. No se promete mostrar aquí lo que no se tiene
    noSlip:
      'Paga con la ficha o los datos que viste al terminar tu compra. Si no los guardaste, revisa tu correo. El estado de este pago lo ves en',
    noSlipLink: 'Mis compras',
    // Lo que falta mientras se espera una ficha o una transferencia. El primer paso cambia con la forma de pago
    steps: {
      label: 'Lo que sigue',
      slip: 'Pagas la ficha',
      transfer: 'Haces la transferencia',
      pay: 'Haces tu pago',
      arrives: 'Llega el pago',
      access: 'Se activa tu acceso',
    },
    itemLabel: 'Lo que compraste',
    expiredTitle: 'Tu pago venció',
    expiredBody: 'No se hizo ningún cobro. Puedes comprar de nuevo cuando quieras.',
    failedTitle: 'No se pudo completar tu pago',
    failedBody: 'No se hizo ningún cobro. Puedes intentarlo con otro método.',
    refundedTitle: 'Este pago fue devuelto',
    refundedBody: 'Tu acceso a este curso ya no está activo.',
    disputedTitle: 'Este pago está en revisión con tu banco',
    disputedBody: 'Tu acceso a este curso sigue activo mientras tu banco y nosotros lo resolvemos.',
    goToCourses: 'Ir a mis cursos',
    receipt: 'Ver mi comprobante o pedir factura',
    // La orden no trae el producto, así que no se puede volver a su ficha. Se lleva a la tienda
    tryAgain: 'Ver cursos',
    demoLabel: 'Demostración. Los estados son de ejemplo.',
  },
  demo: {
    title: 'Compra con un solo pago, demostración',
    courseTitle: 'Curso de demostración',
  },
  // Mis compras. Historial de las compras del alumno. Montos y moneda tal como los da el servidor
  myPurchases: {
    title: 'Mis compras',
    description: 'Tus compras de cursos, con su estado y la forma de pago.',
    loading: 'Cargando tus compras',
    errorTitle: 'No pudimos cargar tus compras',
    errorBody: 'Revisa tu conexión e inténtalo de nuevo.',
    emptyTitle: 'Todavía no tienes compras',
    emptyBody: 'Cuando compres un curso, aparecerá aquí.',
    goToCatalog: 'Ver cursos',
    listLabel: 'Compras',
    // Una compra con carrito cuyo contenido no se pudo leer. Lo normal es que salga con los nombres de lo que trae
    cartItems: (count: number) =>
      count === 1 ? 'Compra de 1 producto' : `Compra de ${count} productos`,
    untitled: 'Compra',
    // Lo que se compró, en una sola lista con las compras con carrito (auditoría del 17 de diciembre de 2026)
    andMore: (count: number) => `y ${count} más`,
    and: 'y',
    kinds: { lesson: 'Clase', block: 'Unidad', subject: 'Curso', plan: 'Plan' },
    itemsLabel: (purchase: string) => `Lo que trae la compra ${purchase}`,
    seeDetail: 'Ver detalle',
    seeDetailFor: (purchase: string) => `Ver el detalle de la compra ${purchase}`,
    detail: {
      title: 'Detalle de la compra',
      back: 'Volver a mis compras',
      print: 'Imprimir',
      brand: 'Studiare',
      reference: 'Folio',
      status: 'Estado',
      itemsCaption: 'Lo que compraste',
      itemColumn: 'Concepto',
      listPriceColumn: 'Precio',
      chargedColumn: 'Cobrado',
      credits: (amount: string) => `Créditos aplicados ${amount}`,
      discount: 'Descuento del cupón',
      total: 'Total cobrado',
      totalPending: 'Total por pagar',
      payBefore: 'Paga antes del',
      itemsUnknown:
        'No pudimos leer qué trae esta compra. El monto y el estado sí son los de tu pago.',
      notInvoice:
        'Este detalle es informativo y no es una factura. Si la necesitas, pídela en Pedir factura.',
      // Una compra en espera de pago sin enlace guardado a su ficha
      noSlip:
        'Paga con la ficha o los datos que viste al terminar tu compra. Si no los guardaste, revisa tu correo.',
    },
    boughtLabel: 'Fecha de compra',
    paidLabel: 'Fecha de pago',
    /** En el renglón, cuando se pagó otro día */
    paidOn: (date: string) => `Pagada el ${date}`,
    method: 'Forma de pago',
    noMethod: 'Sin definir',
    /** En lugar de la forma de pago, cuando los créditos cubrieron toda la compra */
    creditsMethod: 'Con tus créditos',
    amount: 'Monto',
    status: {
      pending: 'Pendiente',
      paid: 'Pagada',
      expired: 'Vencida',
      failed: 'Fallida',
      canceled: 'Cancelada',
      refunded: 'Devuelta',
      disputed: 'En aclaración',
    },
    refundRequested: 'Ver mi solicitud de devolución',
    refundAvailable: 'Pedir devolución',
    refundsPolicy: 'Ver política de devoluciones',
    // Los enlaces de arriba de la lista. La factura se pide en Configuración, en la tarjeta Facturas
    linksLabel: 'Facturas y devoluciones',
    invoice: 'Pedir factura',
  },
  // B2. Devolución de un curso. Los plazos y porcentajes los decide el servidor y llegan ya resueltos
  refunds: {
    title: 'Devoluciones',
    intro: 'Si tu compra cumple la política de devolución, puedes pedirla aquí.',
    loading: 'Cargando tus compras',
    errorTitle: 'No pudimos cargar tus devoluciones',
    errorBody: 'Revisa tu conexión e inténtalo de nuevo.',
    purchasedOn: (date: string) => `Comprado el ${date}`,
    deadline: (date: string) => `Puedes pedir la devolución hasta el ${date}`,
    ask: 'Pedir devolución',
    askFor: (title: string) => `Pedir la devolución de ${title}`,
    untitled: 'Curso',
    close: 'Cerrar la solicitud',
    confirmTitle: 'Confirma tu solicitud',
    confirmBody:
      'Revisaremos tu solicitud. Si se aprueba, el dinero regresa a tu forma de pago y se desactiva tu acceso a lo que devuelves. Si pagaste en OXXO o por transferencia, puede que te escribamos para pedirte una cuenta a la cual devolverlo. Los créditos que usaste regresan a tu saldo con su misma fecha de vencimiento, no en dinero.',
    /** Una compra que se cubrió completa con créditos */
    confirmBodyCredits:
      'Revisaremos tu solicitud. Si se aprueba, los créditos que usaste regresan a tu saldo con su misma fecha de vencimiento y se desactiva tu acceso a lo que devuelves. Como no pagaste dinero, no hay dinero que devolver.',
    reasonLabel: 'Cuéntanos por qué lo pides',
    reasonHint: 'Es obligatorio. Nos ayuda a revisar tu solicitud.',
    send: 'Enviar solicitud',
    cancel: 'Cancelar',
    sending: 'Enviando',
    // El resultado llega por correo (course_refund_resolved, 20270122000004_student_emails.sql) y también se ve en Mis
    // compras, que es lo que vale si el envío de correos está apagado
    sent: 'Recibimos tu solicitud. Te avisamos por correo cuando la revisemos, y aquí mismo, en Mis compras, puedes ver cómo va.',
    status: {
      requested: 'Solicitud en revisión',
      approved: 'Aprobada. Estamos preparando tu devolución',
      refunding: 'Aprobada. Tu devolución va en camino',
      refunded: 'Devuelta',
      rejected: 'Solicitud rechazada',
      void: 'Solicitud cerrada',
    },
    rejectedWhy: (note: string) => `Motivo. ${note}`,
    blocked: {
      outside_window: 'Ya pasó el plazo para pedir la devolución de esta compra.',
      too_much_watched: 'Ya viste una parte de este curso mayor al límite de la política.',
      disputed: 'Esta compra está en revisión con tu banco.',
      already_requested: 'Ya pediste la devolución de esta compra.',
      not_paid: 'Este pago todavía no se confirma.',
      not_configured: 'Las devoluciones no están disponibles por ahora.',
      not_found: 'No encontramos esta compra.',
    },
    failures: {
      invalid_reason: 'Escribe el motivo de tu solicitud.',
      unauthorized: 'Inicia sesión de nuevo para pedir la devolución.',
      device: 'Esta no es tu sesión activa. Cambia a tu dispositivo activo.',
      failed: 'No pudimos enviar tu solicitud. Inténtalo de nuevo.',
    },
    admin: {
      loading: 'Cargando devoluciones',
      errorTitle: 'No se pudieron cargar las devoluciones',
      errorBody: 'Revisa tu conexión e inténtalo de nuevo.',
      forbidden: 'Tu sesión no puede ver las devoluciones.',
      retry: 'Reintentar',
      nothingPending: 'No hay devoluciones ni cobros por resolver.',
      pendingTitle: 'Devoluciones por resolver',
      approvedTitle: 'Aprobadas, falta devolver el dinero',
      transferTitle: 'Transferencias pendientes',
      transferHint:
        'Estos pagos no se devuelven solos. Haz la transferencia por tu cuenta, o la devolución desde tu panel de Mercado Pago si se pagó ahí, anota su referencia y recién entonces se quita el acceso.',
      incidentsTitle: 'Cobros por revisar',
      incidentKinds: {
        paid_after_close: 'Un pago llegó después de cerrar la compra',
        duplicate_payment: 'Se cobró dos veces la misma compra',
      },
      exceptionTitle: 'Devolver una compra',
      exceptionSummary: 'Sin que el alumno la pida o fuera de la regla',
      exceptionHint: 'Busca por correo del alumno. Aprobar una excepción pide un motivo escrito.',
      exceptionSearch: 'Buscar compras',
      exceptionEmail: 'Correo del alumno',
      exceptionNote: 'Motivo de la excepción',
      exceptionOpen: 'Abrir como excepción',
      exceptionNoResults: 'No hay compras pagadas con ese correo.',
      exceptionHasRequest: 'Ya tiene solicitud',
      student: (alias: string | null) => alias ?? 'Alumno sin alias',
      watched: (percent: number) => `Vio ${Math.round(percent)} % antes de pedirla`,
      watchedUnknown: 'No se sabe cuánto vio',
      files: (count: number) =>
        count === 1 ? '1 archivo descargado' : `${count} archivos descargados`,
      days: (count: number) =>
        count === 1 ? '1 día desde el pago' : `${count} días desde el pago`,
      method: (label: string) => `Pagó con ${label}`,
      reasonOfStudent: (reason: string) => `Motivo del alumno. ${reason}`,
      badgeException: 'Excepción',
      badgeManual: 'Revisión manual',
      badgeStale: 'Atorada en el cobro',
      badgeNoLongerEligible: 'Hoy ya no cumple la regla',
      reviewReasons: {
        files_downloaded: 'Descargó archivos',
        no_duration: 'Hay clases sin duración registrada',
        playback_without_progress: 'Reprodujo clases sin registrar avance',
        watched_after_request: 'Vio más clases después de pedir',
        files_after_request: 'Descargó archivos después de pedir',
        playback_after_request: 'Reprodujo clases sin avance después de pedir',
      },
      noteLabel: 'Nota o motivo',
      noteRequired: 'Para esta solicitud el motivo escrito es obligatorio.',
      approve: 'Aprobar',
      reject: 'Rechazar',
      approveFor: (title: string, student: string) =>
        `Aprobar la solicitud de ${student} por ${title}`,
      rejectFor: (title: string, student: string) =>
        `Rechazar la solicitud de ${student} por ${title}`,
      approveDone:
        'Solicitud aprobada. Falta devolver el dinero, sigue en Aprobadas o en Transferencias pendientes.',
      /** Una compra cubierta completa con créditos. No hay dinero que devolver y todo queda hecho al aprobar */
      approveCreditsDone:
        'Solicitud aprobada. Los créditos regresaron al saldo del alumno y ya se quitó su acceso. No hay dinero que devolver.',
      paidWithCredits: 'Pagó con créditos. Al aprobar regresan a su saldo, sin mover dinero',
      rejectDone: 'Solicitud rechazada. El alumno conserva su acceso.',
      transferDone: 'Transferencia registrada. Ya se quitó el acceso del alumno.',
      dismissDone: 'El aviso quedó descartado y con tu motivo en la bitácora.',
      exceptionDone: 'La excepción quedó abierta. La encuentras en Devoluciones por resolver.',
      searching: 'Buscando',
      opening: 'Abriendo',
      sendRefund: 'Devolver el dinero',
      confirmRefundTitle: 'Devolver el dinero',
      confirmRefundBody: (amount: string | null, student: string) =>
        `Se devolverán ${amount ?? 'el cobro completo'} a ${student}. Cuando el banco lo confirme se le quita el acceso. No se puede deshacer.`,
      confirmRefundYes: 'Sí, devolver',
      referenceLabel: 'Referencia de la transferencia',
      registerTransfer: 'Registrar transferencia',
      divertNoteLabel: 'Motivo para pasar a transferencia',
      divertHint:
        'Solo si la devolución falla siempre y no hay una en curso. Después se registra la transferencia.',
      divert: 'Pasar a transferencia a mano',
      divertDone: 'Quedó por transferencia. Regístrala cuando la hagas.',
      rejectedTitle: 'Rechazadas recientes',
      rejectedHint: 'Reabrir regresa la solicitud a pendientes. El alumno no puede reabrirla.',
      rejectedNote: (note: string) => `Motivo del rechazo. ${note}`,
      reopenNoteLabel: 'Motivo para reabrir',
      reopen: 'Reabrir solicitud',
      reopenDone: 'La solicitud volvió a pendientes.',
      dismiss: 'Descartar',
      dismissNote: 'Motivo para descartar',
      refundIncident: 'Devolver este cobro',
      amount: (value: string) => `Monto ${value}`,
      sendDone: {
        submitted: 'La devolución va en camino. El acceso se quita cuando el banco la confirme.',
        already_refunded: 'Este cobro ya estaba devuelto.',
        transfer: 'Este pago no se devuelve solo. Quedó en Transferencias pendientes.',
      },
      failures: {
        unauthorized: 'Inicia sesión de nuevo.',
        forbidden: 'No tienes permiso para esto, o no es tu dispositivo activo.',
        invalid: 'Falta un dato. Revisa el motivo o la referencia.',
        conflict: 'La solicitud ya no está en un estado que lo permita. Recarga la lista.',
        not_configured: 'Falta configurar el cobro en el servidor.',
        rate_limited: rateLimitedText,
        failed: 'No se pudo completar. Inténtalo de nuevo.',
        not_pending: 'Esta solicitud ya fue resuelta.',
        not_rejected: 'Esta solicitud no está rechazada.',
        not_approved: 'Esta solicitud ya no está aprobada.',
        no_failed_attempt: 'Primero hace falta un intento fallido de devolverlo.',
        refund_in_flight:
          'Ya hay una devolución de este pago en curso. No se puede pasar a transferencia.',
        order_not_paid: 'La compra ya no está pagada.',
      },
    },
  },
} as const;
