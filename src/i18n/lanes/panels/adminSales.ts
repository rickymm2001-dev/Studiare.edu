// Textos de Ventas de Administración. Compras, devoluciones, facturas y cobros por revisar.
// panels.ts los compone, así que se leen igual que antes desde t.lanes.panels.courseAdmin
import { rateLimitedText } from '../rateLimited';

export const adminSalesText = {
  // Las pestañas de Ventas y lo que no viene de las devoluciones (commerce.ts) ni de las facturas (invoices.ts)
  salesDesk: {
    tabs: { toSolve: 'Por resolver', refunds: 'Devoluciones', invoices: 'Facturas' },
    close: 'Cerrar',
    emptyBody: 'Lo que llegue aparece aquí y en el contador del menú.',
    seeOrders: 'Ver las compras',
    rejectNeedsNote: 'Para rechazar escribe el motivo.',
    noteToReject: 'Nota, obligatoria para rechazar',
    noteAlways: 'Nota, obligatoria en esta solicitud',
    studentReason: 'Motivo del alumno.',
    facts: {
      asked: (days: number) =>
        days === 0
          ? 'Pedida el mismo día del pago'
          : days === 1
            ? 'Pedida 1 día después del pago'
            : `Pedida ${String(days)} días después del pago`,
      askedOn: (day: string) => `Solicitud del ${day}`,
      daysLimit: (days: number) =>
        days === 1 ? 'El plazo es de 1 día' : `El plazo es de ${String(days)} días`,
      daysOver: (days: number) =>
        days === 1 ? 'Pasó el plazo de 1 día' : `Pasó el plazo de ${String(days)} días`,
      watchedLimit: (percent: number) => `Debe ser menos de ${String(percent)} %`,
      watchedOver: (percent: number) => `Llegó al límite de ${String(percent)} %`,
      watchedToday: (percent: number) => `Hoy lleva visto ${String(Math.round(percent))} %`,
      paidOn: (day: string) => `El ${day}`,
    },
    chargeData: 'Datos para buscar el cobro',
    chargedOn: (day: string) => `Cobro del ${day}`,
    refunds: {
      filterLabel: 'Ver las devoluciones por estado',
      filters: {
        all: 'Todas',
        pending: 'Por decidir',
        owed: 'Falta el dinero',
        done: 'Devueltas',
        rejected: 'Rechazadas',
        void: 'Sin efecto',
      },
      capped: (limit: number) =>
        `Aquí salen las ${String(limit)} más recientes, y las cuentas son de esas.`,
      empty: 'Todavía no hay devoluciones.',
      emptyFilter: 'No hay devoluciones con ese estado.',
      colRequested: 'Pedida',
      colAmount: 'Monto',
      solve: 'Resolver',
      solveFor: (title: string, who: string) => `Resolver la devolución de ${title}, ${who}`,
      detail: 'Ver detalle',
      detailFor: (title: string, who: string) =>
        `Ver el detalle de la devolución de ${title}, ${who}`,
      reopenRow: 'Reabrir',
      reopenRowFor: (title: string, who: string) => `Reabrir la solicitud de ${title}, ${who}`,
      closeRow: 'Cerrar',
      closeRowFor: (title: string, who: string) =>
        `Cerrar el detalle de la devolución de ${title}, ${who}`,
      resolved: (day: string) => `Se resolvió el ${day}.`,
      reference: (value: string) => `Referencia de la transferencia ${value}`,
      refundId: (value: string) => `Reembolso ${value}`,
    },
    refundOrder: {
      button: 'Devolver esta compra',
      hint: 'Se abre como excepción con tu motivo. El dinero se devuelve después, desde Por resolver.',
      seeToSolve: 'Ir a Por resolver',
      already: 'Esta compra ya tiene una solicitud. La encuentras en Devoluciones.',
      notPaid: 'Esta compra ya no está pagada, así que no se puede devolver.',
    },
    invoices: {
      rejectTitle: '¿Rechazar esta solicitud de factura?',
      sendTo: (email: string) => `Enviar a ${email}`,
      on: (day: string) => `Del ${day}`,
      moreFor: (alias: string) => `Más acciones para la factura de ${alias}`,
      rejectBody: (alias: string) => `La de ${alias}. El motivo se ve en su Perfil.`,
    },
  },
  orders: {
    title: 'Compras',
    filterLabel: 'Ver las compras',
    filterAll: 'Todas',
    empty: 'No hay compras con ese estado.',
    emptyAll: 'Todavía no hay compras.',
    oneTitle: 'La compra del aviso',
    oneMissing: 'Esa compra ya no existe.',
    showAll: 'Ver todas las compras',
    colDate: 'Fecha',
    colStudent: 'Alumno',
    colProduct: 'Producto',
    colAmount: 'Monto cobrado',
    colMethod: 'Método',
    colStatus: 'Estado',
    incidents: (n: number) => (n === 1 ? '1 aviso de pago' : `${String(n)} avisos de pago`),
    credits: (amount: string) => `Créditos aplicados ${amount}`,
    listPrice: (amount: string) => `Precio de lista ${amount}`,
    noMethod: 'Sin método',
    creditsMethod: 'Créditos',
    withCredits: 'Con créditos',
    toCharge: (amount: string) => `Por cobrar ${amount}`,
    // Una pendiente sin ficha. El alumno abrió la página de pago y no terminó, así que no hay nada por cobrar
    unfinished: 'Sin terminar',
    notCharged: (amount: string) => `Sin cobrar ${amount}`,
    statuses: {
      pending: 'Pendiente',
      paid: 'Pagada',
      expired: 'Vencida',
      failed: 'Fallida',
      canceled: 'Cancelada',
      refunded: 'Reembolsada',
      disputed: 'En disputa',
    },
    methods: {
      card: 'Tarjeta',
      oxxo: 'OXXO',
      spei: 'Transferencia SPEI',
      mercadopago: 'Mercado Pago',
    },
    kinds: { lesson: 'Clase', block: 'Unidad', subject: 'Curso', plan: 'Plan' },
    incidentsTitle: 'Historial de avisos de pago',
    incidentOrder: (status: string | null) => (status ? `Compra ${status}` : 'Compra'),
    incidentKinds: {
      amount_mismatch: 'El monto o la moneda no coinciden, no se pagó',
      paid_after_close: 'Entró dinero a una compra ya cerrada',
      duplicate_payment: 'Segundo cobro de una compra ya pagada',
      intent_conflict: 'El cobro ya pertenece a otra compra',
      partial_refund: 'Reembolso parcial, el acceso sigue',
      partial_chargeback: 'Contracargo parcial perdido, el acceso sigue',
      extra_payment_reversed: 'Se revirtió un cobro que no es el que pagó la compra',
    } as Record<string, string>,
    // El buscador, para contestar «pagué y no tengo acceso». Solo lee
    search: {
      formLabel: 'Buscar compras',
      emailLabel: 'Correo del alumno',
      emailHint: 'Completo o una parte, al menos tres letras.',
      emailShort: 'Escribe al menos tres letras del correo.',
      fromLabel: 'Desde',
      toLabel: 'Hasta',
      datesHint: 'Cuenta el día en que se creó o en que se pagó.',
      datesOrder: 'La fecha inicial va antes de la final.',
      statusLabel: 'Estado',
      statusAll: 'Todos',
      methodLabel: 'Forma de pago',
      methodAll: 'Todas',
      referenceLabel: 'Identificador de la pasarela',
      referenceHint:
        'El número completo del cobro, de la sesión o del reembolso en Stripe o en Mercado Pago, o el id de la orden.',
      referenceShort: 'El identificador lleva al menos cuatro caracteres.',
      submit: 'Buscar',
      clear: 'Limpiar',
      periodLabel: 'Periodo',
      periods: { today: 'Hoy', week: '7 días', month: 'Este mes' },
      more: 'Más filtros',
      empty: 'Ninguna compra cumple con esa búsqueda.',
      found: (n: number) => (n === 1 ? '1 compra' : `${String(n)} compras`),
      searching: 'Buscando',
      colActions: 'Acciones',
      // El servidor todavía no tiene el buscador. Sale la lista de antes, con su filtro por estado
      legacy:
        'El buscador por correo, fechas, forma de pago e identificador llega con la próxima actualización del servidor. Mientras tanto puedes ver las compras por estado.',
    },
    exportCsv: {
      button: 'Bajar CSV',
      busy: 'Preparando el archivo',
      done: (n: number) => (n === 1 ? 'Se bajó 1 compra.' : `Se bajaron ${String(n)} compras.`),
      capped: (n: number, total: number) =>
        `Se bajaron las ${String(n)} compras más recientes de ${String(total)}. Acota la búsqueda para bajar el resto.`,
      failed: 'No se pudo armar el archivo. Inténtalo de nuevo.',
      filename: (day: string) => `compras-${day}.csv`,
      headers: [
        'Creada',
        'Pagada',
        'Alumno',
        'Correo',
        'Producto',
        'Tipo',
        'Precio de lista',
        'Créditos aplicados',
        'Descuento',
        'Cobrado',
        'Cupón',
        'Forma de pago',
        'Pasarela',
        'Estado',
        'Avisos de pago',
        'Orden',
        'Compra del carrito',
      ],
    },
    detail: {
      title: 'Detalle de la compra',
      openFor: (title: string, who: string) => `Ver el detalle de la compra de ${title}, ${who}`,
      close: 'Cerrar detalle',
      regionLabel: (title: string) => `Detalle de la compra de ${title}`,
      missing: 'Esa compra ya no existe.',
      // El servidor todavía no tiene el detalle. Lo que ya trae la lista sí se ve
      unavailable:
        'El detalle completo llega con la próxima actualización del servidor. Arriba está lo que ya se sabe de esta compra.',
      moneyTitle: 'Monto',
      paymentTitle: 'Pago',
      afterTitle: 'Acceso y devolución',
      refundTitle: 'Devolución',
      accessMonths: 'Vigencia que da',
      months: (n: number) => (n === 1 ? '1 mes' : `${String(n)} meses`),
      currency: 'Moneda',
      listPrice: 'Precio de lista',
      credits: 'Créditos aplicados',
      discount: 'Descuento',
      coupon: 'Cupón',
      cartCharged: (n: number) =>
        n === 1
          ? 'Cobrado por el carrito, 1 producto'
          : `Cobrado por el carrito, ${String(n)} productos`,
      method: 'Forma de pago',
      provider: 'Proveedor',
      providers: { stripe: 'Stripe', mercadopago: 'Mercado Pago' } as Record<string, string>,
      paymentId: 'Cobro',
      sessionId: 'Sesión de pago',
      orderId: 'Orden',
      checkoutId: 'Compra del carrito',
      created: 'Se creó',
      paid: 'Se pagó',
      notPaid: 'Sin pagar',
      expires: 'Vence',
      updated: 'Último cambio',
      accessNone: 'Esta compra no generó acceso.',
      accessByPlan: 'Un plan da su acceso por suscripción, no por esta compra.',
      // Justo el caso de «pagué y no tengo acceso»
      accessMissing:
        'La compra está pagada y no dejó acceso. Dale el acceso a mano desde Personas y avisa a soporte técnico.',
      accessScope: 'Alcance',
      accessState: 'Estado',
      accessFrom: 'Desde',
      accessUntil: 'Hasta',
      accessRevoked: 'Se quitó',
      accessStates: {
        active: 'Vigente',
        upcoming: 'Por empezar',
        expired: 'Vencido',
        revoked: 'Quitado',
      },
      revokeReasons: {
        refund: 'Por devolución',
        chargeback: 'Por contracargo',
        admin: 'Lo quitó un administrador',
        subscription_ended: 'Terminó el plan',
        other: 'Otro motivo',
      } as Record<string, string>,
      refundNone: 'Sin devolución ni disputa.',
      refundRequest: 'Solicitud',
      refundStatuses: {
        requested: 'En espera de respuesta',
        approved: 'Aprobada',
        refunding: 'Devolviendo',
        refunded: 'Devuelta',
        rejected: 'Rechazada',
        void: 'Cerrada sin efecto',
      } as Record<string, string>,
      refundException: 'Pedida fuera de plazo',
      refundRequested: 'Pedida',
      refundResolved: 'Resuelta',
      refundPayout: 'Forma de devolver',
      payouts: {
        stripe: 'Reembolso a la tarjeta',
        transfer: 'Transferencia',
        credits: 'Créditos de regreso a su saldo',
      } as Record<string, string>,
      refundId: 'Reembolso',
      transferRef: 'Referencia de la transferencia',
      transferredAt: 'Transferida',
      reversal: 'Reversa',
      reversals: {
        refund: 'Se devolvió el dinero',
        chargeback: 'El banco quitó el dinero',
      } as Record<string, string>,
      dispute: 'Disputa',
      disputes: {
        opened: 'Abierta',
        won: 'Ganada',
        lost: 'Perdida',
        closed: 'Cerrada',
        partial_lost: 'Perdida en parte',
      } as Record<string, string>,
      incidents: 'Avisos de pago',
      person: 'Abrir su ficha en Personas',
      personFor: (name: string) => `Abrir la ficha de ${name} en Personas`,
      // Volver a consultar el pago de una compra del carrito que se quedó pendiente o que se cerró sin pago
      // (course-payment-recheck). Los textos con closed son los de la cerrada. Ningún texto lleva datos del pagador ni montos
      recheck: {
        title: 'Pago pendiente',
        hint: 'Si el alumno ya pagó y la compra sigue pendiente, vuelve a preguntarle a la pasarela.',
        closedTitle: 'Compra cerrada',
        closedHint:
          'Si el alumno dice que sí pagó, vuelve a preguntarle a la pasarela. La compra no se vuelve a abrir.',
        button: 'Volver a consultar el pago',
        confirmTitle: '¿Volver a consultar el pago?',
        confirmBody:
          'Le preguntamos a la pasarela por esta compra. Si ya está pagada, queda pagada y el alumno recibe su acceso. Si la pasarela ya la dio por vencida o cancelada, la compra se cierra. La consulta queda en la bitácora.',
        closedConfirmBody:
          'Le preguntamos a la pasarela por esta compra. Si tiene un pago, queda en Cobros por revisar para que decidas si das el acceso o lo devuelves. El acceso no se da solo. La consulta queda en la bitácora.',
        confirm: 'Consultar',
        busy: 'Consultando…',
        outcomes: {
          paid: 'La pasarela ya tenía el pago. La compra quedó pagada y abajo está el acceso que generó. La lista lo muestra cuando vuelvas a buscar.',
          already_paid: 'Esta compra ya estaba pagada. No se cambió nada.',
          still_pending: 'La pasarela todavía no tiene el pago. La compra sigue pendiente.',
          closed:
            'Esta compra ya no admite pago, porque venció o se canceló. Si el alumno todavía la quiere, tiene que comprar de nuevo.',
          amount_mismatch:
            'La pasarela tiene un pago por un monto distinto al de la compra. No se dio acceso y quedó un aviso de pago para revisarlo.',
          needs_review:
            'La pasarela tiene un pago que no se pudo aplicar a esta compra. No se dio acceso y quedó un aviso de pago para revisarlo.',
          no_reference:
            'Esta compra no tiene una sesión de pago que consultar. El alumno no llegó a abrir la página de pago, o la compra es de la cuenta anterior de Mercado Pago.',
          not_found: 'Esa compra ya no existe.',
        },
        stillPendingUntil: (when: string) =>
          `La pasarela todavía no tiene el pago. La compra sigue pendiente y vence el ${when}.`,
        // La función sin publicar, sin su migración o sin la llave de la pasarela. No es la conexión de quien consulta
        unavailable:
          'Esta herramienta todavía no está disponible en el servidor. Llega con su próxima actualización. No es un problema de tu conexión.',
        provider: 'La pasarela no contestó. Vuelve a intentarlo en unos minutos.',
        rateLimited: rateLimitedText,
        unreachable:
          'No se pudo llegar a esta herramienta. Revisa tu conexión y vuelve a intentarlo. Si lo demás del panel carga bien, la herramienta todavía no está disponible en el servidor.',
      },
    },
  },
  // Cobros por revisar de Ventas. Lo que se suma a los textos de devoluciones para los pagos que dejaron a alguien
  // pagado y sin acceso, y para decidir con los datos a la vista (20270122000002_admin_money_attention.sql)
  moneyIncidents: {
    kinds: {
      amount_mismatch: 'Llegó un pago con un monto distinto al de la compra',
      intent_conflict: 'Llegó un pago que ya pertenecía a otra compra',
    } as Record<string, string>,
    noAccessBadge: 'Pagó y no tiene acceso',
    noAccessHint:
      'El alumno pagó y su compra no se activó sola. Revisa el cobro en la pasarela y decide si le das el acceso, si devuelves el dinero por fuera o si lo descartas.',
    received: (amount: string) => `Entraron ${amount}`,
    expected: (amount: string) => `La compra esperaba ${amount}`,
    bought: (title: string | null, items: number | null) => {
      const name = title ?? 'Compra sin título';
      if (items === null || items <= 1) return name;
      return items === 2
        ? `${name} y 1 producto más`
        : `${name} y ${String(items - 1)} productos más`;
    },
    providers: { stripe: 'Stripe', mercadopago: 'Mercado Pago' } as Record<string, string>,
    paidWith: (provider: string) => `Cobro por ${provider}`,
    charge: (reference: string) => `Referencia del cobro ${reference}`,
    order: (id: string) => `Compra ${id}`,
    seeOrder: 'Ver la compra',
    seeOrderFor: (student: string) => `Ver la compra de ${student}`,
    seePerson: 'Ver a la persona',
    seePersonFor: (student: string) => `Ver a ${student} en Personas`,
    noteLabel: 'Nota o motivo',
    noteHint: 'Queda en la bitácora. Hace falta para dar el acceso, cerrar o descartar.',
    mercadoPagoHint:
      'Los cobros de Mercado Pago no se devuelven desde aquí. Devuélvelo en tu panel de Mercado Pago o por transferencia y ciérralo con la referencia.',
    grant: {
      button: 'Dar el acceso',
      title: '¿Dar el acceso de esta compra?',
      body: (student: string, bought: string, note: string) =>
        `${student} recibe el acceso a ${bought}, por el tiempo que daba la compra contado desde hoy. La compra no se marca como pagada y no se calculan comisiones. El cobro sale de la lista y queda en la bitácora con tu nota, «${note}».`,
      confirm: 'Sí, dar el acceso',
      done: 'Acceso dado. El cobro quedó cerrado y con tu nota en la bitácora.',
    },
    transfer: {
      button: 'Cerrar como devuelto por transferencia',
      title: '¿Cerrar este cobro como devuelto?',
      body: (student: string, note: string) =>
        `${student}. Hazlo solo si ya devolviste el dinero por fuera. Aquí no se mueve dinero. El cobro sale de la lista y queda en la bitácora con tu nota, «${note}». No se puede deshacer.`,
      confirm: 'Sí, ya lo devolví',
      done: 'El cobro quedó cerrado como devuelto por transferencia.',
    },
    failures: {
      not_found: 'Ese cobro ya no está en la lista. Recárgala.',
      already_resolved: 'Ese cobro ya estaba resuelto. Recarga la lista.',
      order_missing: 'La compra de este cobro ya no existe. Ciérralo como devuelto o descártalo.',
      order_paid:
        'Esta compra ya está pagada y dio su acceso. Si sobra dinero, devuélvelo o descarta el cobro.',
      order_reversed:
        'Esta compra se devolvió o está en disputa. No se puede dar el acceso desde aquí.',
      not_a_course: 'Este cobro es de un plan, no de un curso. Su acceso se da desde Personas.',
      not_published:
        'Lo comprado no está publicado. Publícalo primero o da el acceso desde la ficha de la persona.',
    } as Record<string, string>,
  },
  // Confirmaciones del panel Ventas antes de un clic que no se deshace o que el alumno ve
  confirms: {
    invoiceIssued: {
      title: '¿Marcar emitida esta factura?',
      body: (alias: string, rfc: string) =>
        `La de ${alias}, RFC ${rfc}. El alumno la verá como emitida en su Perfil. Márcala cuando ya la hayas emitido en tu sistema.`,
      confirm: 'Sí, marcar emitida',
    },
    dismissCharge: {
      title: '¿Descartar este cobro?',
      body: (student: string, note: string) =>
        `${student}. Sale de los cobros por revisar sin devolver dinero y queda en la bitácora con tu motivo, «${note}». No se puede deshacer.`,
      confirm: 'Sí, descartar',
    },
    // Rechazar una devolución. Aprobar y rechazar comparten la nota, así que se muestra la que se va a mandar
    // Aprobar una devolución. Con dinero todavía falta devolverlo, y hasta entonces el alumno conserva su acceso. Con
    // créditos todo queda hecho al aprobar
    approveRefund: {
      title: '¿Aprobar esta devolución?',
      body: (student: string, title: string, amount: string) =>
        `${student}, por ${title}. Se le van a devolver ${amount}, y ese paso lo haces tú después. Conserva su acceso hasta que se le devuelva el dinero. Una aprobada ya no se puede rechazar.`,
      creditsBody: (student: string, title: string) =>
        `${student}, por ${title}. Pagó con créditos, así que en este momento se quita su acceso y los créditos regresan a su saldo. No se puede deshacer.`,
      confirm: 'Sí, aprobar',
    },
    rejectRefund: {
      title: '¿Rechazar esta solicitud?',
      body: (student: string, title: string, note: string) =>
        `${student}, por ${title}. Conserva su acceso y verá tu motivo, «${note}». Si te equivocas, la puedes reabrir desde Rechazadas recientes.`,
      confirm: 'Sí, rechazar',
    },
    // Quitar una invitación del registro. Si el registro está cerrado, ese correo ya no podrá crear su cuenta
    revokeInvitation: {
      title: '¿Quitar esta invitación?',
      body: (email: string) =>
        `${email}. Mientras el registro esté cerrado ya no podrá crear su cuenta. Las cuentas que ya existen no cambian. Si te equivocas, invítalo otra vez.`,
      confirm: 'Sí, quitar',
    },
  },
} as const;
