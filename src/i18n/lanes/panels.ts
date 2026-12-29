// Textos del carril Paneles de instructor y de administrador (bloques D). Registrado en es-MX.ts bajo t.lanes.panels, para que
// los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú
import { panelsNav } from './panelsNav';
import { rateLimitedText } from './rateLimited';

/** Clase 1, Clase 2 y Clase 3 */
const listOf = (items: readonly string[]): string =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1] ?? ''}`;

export const panelsLaneText = {
  paths: panelsNav.paths,
  courseAdmin: {
    retry: 'Intentar de nuevo',
    edit: 'Editar',
    editContent: 'Editar contenido',
    editContentFor: (title: string) => `Editar el contenido de ${title}`,
    loading: 'Cargando',
    previous: 'Anterior',
    next: 'Siguiente',
    pageOf: (page: number, pages: number) => `Página ${page} de ${pages}`,
    cancel: 'Cancelar',
    failed: {
      not_admin:
        'Esta sesión no tiene permiso de administrador o este no es tu dispositivo activo.',
      no_session: 'Tu sesión terminó. Entra otra vez.',
      network: 'No hubo conexión con el servidor. Revisa tu internet e inténtalo de nuevo.',
      invalid: 'Revisa los datos.',
      unknown: 'No se pudo completar. Inténtalo de nuevo.',
    },
    scopes: {
      lesson: 'Clase',
      block: 'Unidad',
      subject: 'Curso',
      tools: 'Herramientas',
      all_courses: 'Todos los cursos',
      ai: 'Inteligencia artificial',
    },
    sources: {
      purchase: 'Compra',
      subscription: 'Suscripción',
      manual: 'A mano',
      migration: 'Migración',
    },
    accessStates: {
      active: 'Vigente',
      upcoming: 'Por empezar',
      expired: 'Vencido',
      revoked: 'Quitado',
    },
    statuses: {
      draft: 'Borrador',
      published: 'Publicada',
      hidden: 'Escondida',
    },
    access: {
      noAlias: 'Sin alias',
      grantsTitle: 'Cursos que puede ver',
      grantsEmpty: 'Todavía no tiene ningún curso.',
      colWhat: 'Qué abre',
      colSource: 'Origen',
      colState: 'Estado',
      colEnds: 'Termina',
      colNote: 'Nota',
      colActions: 'Acciones',
      allTools: 'Herramientas de estudio',
      allCourses: 'Todas las clases',
      revokedOn: (date: string, reason: string | null) =>
        reason ? `Quitado el ${date}, motivo ${reason}` : `Quitado el ${date}`,
      revoke: 'Quitar',
      revokeFor: (what: string) => `Quitar el acceso a ${what}`,
      revokeConfirmTitle: 'Quitar este acceso',
      revokeConfirmBody: (what: string, who: string) =>
        `${who} dejará de ver ${what} en cuanto lo quites. El acceso no se borra, queda marcado como quitado.`,
      revokeReasonLabel: 'Motivo',
      revokeReasonHint:
        'De 3 a 300 letras. No escribas nombres ni correos, porque la bitácora no se borra.',
      revokeByRefund: 'Se quita con una devolución',
      revokeReasonNeeded: 'Escribe el motivo, de 3 a 300 letras.',
      revokeConfirm: 'Sí, quitar acceso',
      revoked: 'El acceso quedó quitado.',
      revokeAlready: 'Ese acceso ya estaba quitado.',
      giveTitle: 'Acceso',
      scopeLabel: 'Qué se abre',
      scopeOptions: {
        course: 'Curso, unidad o clase',
        tools: 'Herramientas',
        all_courses: 'Todos los cursos',
      },
      wholeSubject: 'Todo el curso',
      wholeBlock: 'Toda la unidad',
      subjectLabel: 'Curso',
      blockLabel: 'Unidad',
      lessonLabel: 'Clase',
      choosePlaceholder: 'Elige una opción',
      loadingOptions: 'Cargando opciones',
      noOptions: 'No hay opciones.',
      endsLabel: 'Fecha en que termina',
      endsUsual: '6 meses a partir de ahora.',
      endsHint: 'Hasta cinco años.',
      endsNeeded: 'Elige una fecha futura.',
      targetNeeded: 'Elige qué se abre.',
      noteLabel: 'Nota',
      noteHint: 'Opcional, hasta 500 letras.',
      giveButton: 'Habilitar acceso',
      giving: 'Habilitando',
      given: 'Listo. El acceso quedó habilitado.',
      // El aviso por correo de un acceso dado a mano (20270122000004_student_emails.sql). Apagado de fábrica, y al
      // marcarlo se confirma antes, porque manda un correo a una persona
      notifyLabel: 'Avisarle por correo',
      notifyHint:
        'Le llega un correo que dice qué se le abrió y hasta cuándo. Sin marcar no se manda nada.',
      notifyConfirmTitle: 'Habilitar el acceso y avisar por correo',
      notifyConfirmBody: (who: string) =>
        `Se va a habilitar el acceso y se va a enviar un correo a 1 persona, ${who}, a la dirección de su cuenta. Le dice qué se le abrió y hasta cuándo. Un correo enviado no se puede retirar.`,
      notifyConfirm: 'Sí, habilitar y enviar 1 correo',
      givenNotified:
        'Listo. El acceso quedó habilitado y su correo quedó en la cola. Sale en los próximos minutos.',
      givenNotNotified: {
        delivery_off:
          'El acceso quedó habilitado, pero el correo no se mandó porque el envío de correos está apagado.',
        already_sent: 'El acceso quedó habilitado. El correo de este acceso ya se había mandado.',
        other:
          'El acceso quedó habilitado, pero el correo no se pudo mandar. Avísale por otro medio.',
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
        open: 'Ver detalle',
        openFor: (title: string, who: string) => `Ver el detalle de la compra de ${title}, ${who}`,
        close: 'Cerrar detalle',
        closeFor: (title: string, who: string) =>
          `Cerrar el detalle de la compra de ${title}, ${who}`,
        regionLabel: (title: string) => `Detalle de la compra de ${title}`,
        missing: 'Esa compra ya no existe.',
        // El servidor todavía no tiene el detalle. Lo que ya trae la lista sí se ve
        unavailable:
          'El detalle completo llega con la próxima actualización del servidor. Arriba está lo que ya se sabe de esta compra.',
        whatTitle: 'Qué se compró',
        moneyTitle: 'Monto',
        gatewayTitle: 'Pasarela',
        datesTitle: 'Fechas',
        accessTitle: 'Acceso que generó',
        refundTitle: 'Devolución',
        studentTitle: 'Alumno',
        product: 'Producto',
        block: 'Unidad',
        subject: 'Curso',
        accessMonths: 'Vigencia que da',
        months: (n: number) => (n === 1 ? '1 mes' : `${String(n)} meses`),
        currency: 'Moneda',
        listPrice: 'Precio de lista',
        credits: 'Créditos aplicados',
        discount: 'Descuento',
        coupon: 'Cupón',
        noCoupon: 'Sin cupón',
        charged: 'Cobrado',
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
        none: 'Sin dato',
        created: 'Creada',
        paid: 'Pagada',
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
    /** Bajo la dirección de una entrada del blog que ya está publicada, que por eso no se puede cambiar */
    blogSlugLocked: (address: string) =>
      `Se ve en ${address}. No se puede cambiar mientras la entrada esté publicada, porque los enlaces que ya se compartieron dejarían de abrir. Si hace falta cambiarla, regrésala primero a borrador.`,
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
    // Precios, la pantalla sencilla. Un curso a la vez, con el curso completo, sus unidades y sus clases
    prices: {
      searchLabel: 'Buscar un curso, unidad o clase',
      searchPlaceholder: 'Buscar',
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
        sample: '¿Muestra?',
        sampleShort: 'Muestra',
        status: 'Estatus',
        months: 'Visibilidad',
        monthsUnit: '(meses)',
        monthsShort: 'meses',
        sum: 'Sumar',
        price: 'Precio',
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
        label: (course: string) => `Quién ve ${course}`,
        public: 'Curso público',
        hidden: 'Curso oculto',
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
      showFor: (name: string) => `${name} está fuera de la tienda. Ponerlo a la venta`,
      showHint: 'Haz clic para ponerlo a la venta',
      shown: (name: string) => `Listo, ${name} ya está a la venta.`,
      selling: {
        stop: 'Dejar de vender',
        stopFor: (name: string) => `Dejar de vender ${name}`,
        title: 'Dejar de vender',
        body: (name: string) =>
          `${name} ya no se podrá comprar en la tienda. Quien ya lo compró conserva su acceso y el precio queda guardado. Para regresarlo a la venta, haz clic en su estatus, que dirá Fuera de la tienda.`,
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
        edit: 'Editar',
        mixed: 'Varios',
        priceTitle: 'Precio por clase (con IVA)',
        priceLabel: (course: string) => `Precio de cada clase de ${course}, en pesos con IVA`,
        savePrice: (course: string) => `Guardar el precio de cada clase de ${course}`,
        editPrice: (course: string) => `Editar el precio de cada clase de ${course}`,
        samePrice: 'Todas las clases ya tenían ese precio.',
        confirmTitle: (amount: string) => `Poner ${amount} en todas las clases`,
        confirmBody: (others: number, total: number, amount: string) =>
          `${others === 1 ? '1 clase tiene otro precio y se va a cambiar' : `${String(others)} clases tienen otro precio y se van a cambiar`}. ${total === 1 ? 'La clase costará' : `Las ${String(total)} clases costarán`} ${amount} desde la siguiente compra.`,
        confirm: 'Sí, cambiar',
        monthsTitle: 'Visibilidad del curso',
        monthsUnit: 'meses',
        monthsLabel: (course: string) => `Meses de acceso de todo ${course}`,
        saveMonths: (course: string) => `Guardar los meses de acceso de todo ${course}`,
        editMonths: (course: string) => `Editar los meses de acceso de todo ${course}`,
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
        stillHidden: 'Sigue fuera de la tienda. Para venderlo, haz clic en su estatus',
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
    instructors: {
      listEmpty: 'Todavía no hay instructores. Dale ese rol a alguien en Personas.',
      name: 'Nombrar instructor',
      createProfile: 'Crear perfil',
      choose: 'Seleccionar instructor',
      pickFirst:
        'Elige primero a otra persona en la lista. Ahí salen los instructores y los administradores. Si no aparece, dale el rol de instructor en Personas.',
      profileNeedsOwner: 'Elige primero a un instructor en la lista.',
      ownerLabel: 'Instructor',
      ownerLabelFor: (title: string) => `Instructor de ${title}`,
      noOwner: 'Sin instructor, lo maneja la administración',
      assigned: 'El instructor quedó asignado.',
      assignFor: (title: string) => `Nombrar instructor de ${title}`,
      unknownOwner: 'su instructor actual',
      noOwnerShort: 'nadie, lo maneja la administración',
      current: (name: string) => `Lo da ${name}`,
      reassignTitle: 'Cambiar de instructor',
      reassignBody: (subject: string, from: string, to: string) =>
        `${subject} pasará de ${from} a ${to}. ${from} deja de poder editarlo.`,
      reassignConfirm: 'Sí, cambiar',
    },
    commissions: {
      balancesTitle: 'Promotores',
      balancesEmpty: 'Todavía no hay promotores.',
      attributionHint: 'Con qué enlace llegó cada uno',
      colPromoter: 'Promotor',
      colDirect: 'Comisión primer nivel',
      colSecond: 'Comisión segundo nivel',
      changeRateHint: 'Cambiar',
      changeRate: {
        direct: (name: string, rate: string) =>
          `${rate}, cambiar la comisión de primer nivel de ${name}`,
        second: (name: string, rate: string) =>
          `${rate}, cambiar la comisión de segundo nivel de ${name}`,
      },
      ratesTitle: (name: string) => `Comisiones de ${name}`,
      ratesBody:
        'Primer nivel es quien llega por el promotor. Segundo nivel es a quien trae ese alumno. El cambio cuenta para compras nuevas.',
      ratesUnit: 'Por ciento de cada compra',
      ratesSave: 'Guardar',
      ratesSaved: (name: string) => `Las comisiones de ${name} quedaron guardadas.`,
      colAvailable: 'Disponible',
      colPending: 'Por llegar',
      colPaid: 'Pagado',
      colBalance: 'Saldo',
      balanceNote:
        'El saldo es lo disponible menos lo ya pagado. Por llegar todavía está en su plazo de devolución y no cuenta.',
      colStatus: 'Estado',
      colAccrued: 'Ganado',
      colReversed: 'Devoluciones',
      colPreviousPaid: 'Pagado antes',
      colPayable: 'A pagar',
      colActions: 'Acciones',
      active: 'Vigente',
      inactive: 'De baja',
      noAlias: 'Sin alias',
      cutsTitle: 'Pagos de cada mes',
      cutsEmpty: 'Todavía no hay ninguno.',
      colMonth: 'Mes',
      colPromoters: 'Promotores a pagar',
      colTotal: 'Total a pagar',
      colPaidTotal: 'Total pagado',
      cutStatuses: {
        draft: 'Borrador',
        closed: 'Cerrado',
        paid: 'Pagado',
        abandoned: 'Terminado sin pagar todo',
      } as Record<string, string>,
      open: 'Ver el corte',
      openCutOf: (name: string) => `Ver el último corte de ${name}`,
      noCutYet: 'Todavía no hay cortes. El primero se prepara solo el día 1 del mes que sigue.',
      openFor: (month: string) => `Ver el corte de ${month}`,
      linesTitle: (month: string) => `Corte de ${month}`,
      linesEmpty: 'Este corte no tiene promotores con movimiento.',
      csvButton: 'Bajar el archivo para la transferencia',
      csvHint:
        'Lleva a cada promotor con su saldo de hoy, que es lo que se registra al pagar. No lleva cuentas bancarias, esas no se guardan en la app.',
      csvHeader: ['Promotor', 'Id', 'Correo', 'Monto', 'Concepto'] as const,
      csvConcept: (day: string) => `Comisiones ${day}`,
      csvFile: (day: string) => `transferencias-comisiones-${day}.csv`,
      payTitle: 'Registrar el pago',
      payBody: (name: string, amount: string) =>
        `Anota la transferencia de ${amount} a ${name}, todo su saldo de hoy. Queda en el libro y no se puede quitar.`,
      referenceLabel: 'Referencia de la transferencia',
      referenceHint:
        'La clave de rastreo o el folio que te da el banco. No escribas números de cuenta.',
      referenceRequired: 'Escribe la referencia de la transferencia.',
      ownPayment: 'Otro administrador registra tu pago',
      payButton: 'Registrar pago',
      payFor: (name: string) => `Registrar el pago de ${name}`,
      payConfirm: 'Sí, registrar',
      paid: 'El pago quedó registrado.',
      paidOn: (date: string) => `Pagado el ${date}`,
      carried: 'Saldo negativo, se arrastra',
      nothingOwed: (name: string) => `${name} no tiene saldo por pagar.`,
      colPayment: 'Pago',
      unpaid: 'Sin pagar',
      movedOn: 'Pasó al corte siguiente',
      nothingToPay: 'Nada que pagar',
      // Los créditos por invitar de cada alumno (E3)
      credits: {
        title: 'Créditos de los alumnos',
        hint: 'Lo que cada quien ganó por invitar',
        empty: 'Todavía nadie tiene créditos.',
        colStudent: 'Alumno',
        colAvailable: 'Disponibles',
        colPending: 'Por llegar',
        colReserved: 'Apartados',
        colUsed: 'Usados',
        debt: (amount: string) => `Debe ${amount}`,
        note: '1 crédito vale 1 peso. Se ganan y se usan solos. Quien debe créditos los gastó antes de que se devolviera la compra que se los dio, y se descuentan de los siguientes.',
      },
      skippedTitle: 'Compras sin comisión',
      skippedHint: 'Con la razón de cada una',
      skippedEmpty: 'Ninguna compra se quedó sin comisión.',
      colDate: 'Fecha',
      skippedReasons: {
        self: 'El comprador es el mismo promotor',
        same_email: 'El correo coincide con el del promotor o el de quien invitó',
        inactive: 'El promotor ya no está vigente',
      } as Record<string, string>,
    },
    alerts: {
      title: 'Avisos',
      showResolved: 'Mostrar también los atendidos',
      /** El filtro por grupo de Avisos. Los grupos son los lugares donde se arregla cada aviso */
      groups: {
        label: 'Ver los avisos de',
        all: 'Todos',
        names: {
          sales: 'Dinero',
          person: 'Cuentas',
          commissions: 'Comisiones y créditos',
          other: 'Otros',
        },
        pageNote: (shown: number, total: number) =>
          `Estas cuentas son de los ${String(shown)} avisos de esta página. En total hay ${String(total)}.`,
      },
      empty: 'No hay avisos abiertos.',
      attend: 'Marcar como atendido',
      attendFor: (kind: string) => `Marcar como atendido el aviso ${kind}`,
      attended: 'El aviso quedó atendido.',
      attendConfirm: {
        title: '¿Marcar este aviso como atendido?',
        body: (label: string) =>
          `${label}. Sale de los avisos abiertos y queda como atendido. No se puede volver a abrir.`,
        confirm: 'Sí, marcar como atendido',
      },
      /** Atender de una vez los que se ven. Sale con un grupo elegido o cuando todos son del mismo tipo */
      attendMany: (n: number) => `Marcar estos ${String(n)} como atendidos`,
      attendManyConfirm: {
        title: (n: number) => `¿Marcar estos ${String(n)} avisos como atendidos?`,
        body: 'Salen de los avisos abiertos y no se pueden volver a abrir. Solo cuentan los que ves en esta página.',
        confirm: 'Sí, marcarlos como atendidos',
      },
      attendedMany: (n: number) =>
        n === 1 ? 'Un aviso quedó atendido.' : `${String(n)} avisos quedaron atendidos.`,
      attendedOn: (date: string) => `Atendido el ${date}`,
      alreadyAttended: 'Ese aviso ya estaba atendido.',
      unknownKind: 'Aviso sin descripción',
      retry: 'Repetir la comisión',
      retryFor: (label: string) => `Repetir la comisión del aviso ${label}`,
      retried: (rows: number) =>
        rows > 0
          ? `Listo, la comisión se repitió y quedaron ${String(rows)} renglones nuevos en el libro. Si ya está bien, marca el aviso como atendido.`
          : 'La comisión ya estaba completa, no se agregó nada. Si ya está bien, marca el aviso como atendido.',
      kinds: {
        device_switching: 'Cambia de dispositivo muy seguido',
        device_releases: 'Libera su dispositivo muy seguido',
        device_cap_reached: 'Llegó al tope de dispositivos (aviso anterior)',
        device_many_devices: 'Abre su cuenta en muchos equipos distintos',
        device_session_churn: 'Abre y cierra sesiones sin parar',
        commission_skipped: 'Compra sin comisión por una coincidencia sospechosa',
        commission_failed:
          'No se pudo calcular una comisión o los créditos de una compra, revísalo',
        commission_cut_blocked:
          'El corte del mes está detenido por una compra devuelta, repite su comisión',
        credit_skipped: 'Compra sin créditos para quien invitó, parece la misma persona',
        course_payment_mismatch:
          'Un alumno pagó un monto distinto al de su compra y no tiene acceso, revísalo en Ventas',
        course_payment_conflict:
          'Llegó un pago que ya pertenecía a otra compra y no dio acceso, revísalo en Ventas',
        course_payment_late:
          'Llegó el pago de una compra que ya se había cerrado y el alumno no tiene acceso, dáselo o devuélvelo en Ventas',
        course_payment_duplicate:
          'Un alumno pagó dos veces la misma compra, devuelve el segundo cobro desde Ventas',
        course_refund_requested: 'Un alumno pidió una devolución',
        course_refund_failed: 'No se pudo devolver el dinero de una compra, revísalo',
        course_dispute_opened: 'El banco abrió una disputa por un cobro',
        course_dispute_partial_lost:
          'Perdiste una disputa y se quitó solo una parte del acceso, revísalo',
        subscription_paid_after_end: 'Llegó un pago de un plan que ya había terminado',
        subscription_bad_price: 'Un pago de plan llegó con un precio que no corresponde',
        subscription_second_subscription: 'Un alumno tiene dos planes a la vez',
        subscription_refund: 'Se devolvió el pago de un plan',
        subscription_chargeback: 'El banco le quitó a Studiare el dinero de un plan',
        subscription_dispute_opened: 'El banco abrió una disputa por el pago de un plan',
        playback_binge: 'Pidió muchas clases de un mismo curso de corrido',
        sanctioned_signup:
          'Se registró con el correo de una cuenta que se eliminó estando suspendida',
        role_changed: 'Cambió el rol de una cuenta, confirma que fue alguien del equipo',
        account_email_changed: 'Una cuenta cambió su correo por fuera de la página',
        price_changed: 'Cambió el precio de un producto, confirma que fue alguien del equipo',
        access_batch_given: 'Se dieron accesos a varias personas a la vez',
        feature_flags_changed: 'Se prendió o se apagó una función de la página',
        alert_recipient_changed: 'Cambió la cuenta que recibe estos avisos por correo',
      } as Record<string, string>,
      /** El renglón de un aviso de consumo raro. Sin el título del curso dice un curso */
      binge: (seen: number, total: number, hours: number, course: string | null) =>
        `Vio ${String(seen)} de ${String(total)} clases de ${course ?? 'un curso'} en ${
          hours === 1 ? '1 hora' : `${String(hours)} horas`
        }`,
    },
    reviews: {
      title: 'Reseñas',
      description:
        'Las reseñas que dejan los alumnos con acceso. Si una no cumple las reglas, escóndela con un motivo. Deja de salir en la tienda y puedes mostrarla otra vez.',
      filterLabel: 'Qué reseñas ver',
      filters: { all: 'Todas', visible: 'Visibles', hidden: 'Escondidas' },
      empty: 'No hay reseñas en esta lista.',
      noAlias: 'Sin alias',
      by: (alias: string, date: string) => `${alias}, ${date}`,
      rating: (rating: number) => `${rating} de 5`,
      noBody: 'Sin comentario.',
      hiddenOn: (date: string, reason: string) => `Escondida el ${date}. Motivo, ${reason}`,
      hide: 'Esconder',
      hideFor: (subject: string, alias: string) => `Esconder la reseña de ${alias} en ${subject}`,
      show: 'Mostrar',
      showFor: (subject: string, alias: string) =>
        `Mostrar otra vez la reseña de ${alias} en ${subject}`,
      hideTitle: 'Esconder esta reseña',
      hideBody:
        'Deja de salir en la ficha del curso y en su promedio. No se borra y puedes mostrarla otra vez.',
      reasonLabel: 'Motivo',
      reasonHint:
        'De 3 a 300 letras. No escribas nombres ni correos, porque la bitácora no se borra.',
      reasonNeeded: 'Escribe el motivo, de 3 a 300 letras.',
      hideConfirm: 'Sí, esconder',
      hidden: 'La reseña quedó escondida.',
      shown: 'La reseña se muestra otra vez.',
      unchanged: 'Esa reseña ya estaba así.',
    },
  },
  instructor: {
    subjectPath: (id: string) => `/instructor/materias/${id}`,
    lessonPath: (subjectId: string, lessonId: string) =>
      `/instructor/materias/${subjectId}#clase-${lessonId}`,
    retry: 'Intentar de nuevo',
    edit: 'Editar',
    cancel: 'Cancelar',
    save: 'Guardar',
    saving: 'Guardando',
    saved: 'Los cambios quedaron guardados.',
    previous: 'Anterior',
    next: 'Siguiente',
    pageOf: (page: number, pages: number) => `Página ${page} de ${pages}`,
    titleLabel: 'Título',
    descriptionLabel: 'Descripción',
    failed: {
      not_instructor:
        'Esta sesión no tiene permiso de instructor o este no es tu dispositivo activo.',
      not_found: 'No encontramos eso. Puede que ya no exista o que no sea tuyo.',
      no_session: 'Tu sesión terminó. Entra otra vez.',
      network: 'No hubo conexión con el servidor. Revisa tu internet e inténtalo de nuevo.',
      invalid: 'Revisa los datos.',
      unknown: 'No se pudo completar. Inténtalo de nuevo.',
    },
    // Lo que contesta la base con su hint, en palabras de la pantalla
    hints: {
      invalid_title: 'Revisa el título. No puede quedar vacío ni ser muy largo.',
      invalid_text: 'El texto es muy largo. Acórtalo.',
      invalid_duration: 'La duración no es válida.',
      invalid_time: 'El tiempo límite debe ser de 1 a 240 minutos.',
      invalid_url:
        'La dirección debe empezar con https y ser una dirección completa, sin espacios.',
      invalid_question:
        'La pregunta no tiene una forma válida. Revisa el enunciado, las opciones y la respuesta correcta.',
      invalid_file: 'El archivo no es válido.',
      needs_content:
        'Sube un video o un archivo, o arma un cuestionario con preguntas, antes de publicar la clase. Si acabas de subir un video, espera a que termine de procesarse.',
      needs_lesson: 'Primero publica o envía a aprobación al menos una clase de esta unidad.',
      needs_block: 'Primero publica o envía a aprobación al menos una unidad de este curso.',
      needs_questions: 'Agrega al menos una pregunta antes de publicar el cuestionario.',
      cannot_hide_draft: 'Lo que todavía no se publica no se esconde. Si no lo quieres, bórralo.',
      not_draft: 'Lo publicado no se borra. Para sacarlo de la vitrina, escóndelo.',
      course_removed:
        'Este curso está eliminado. Un administrador lo tiene que restaurar antes de cambiar su estado.',
      has_published_below: 'Hay contenido publicado debajo. Primero escóndelo.',
      has_access: 'Alguien tiene acceso dado a esto. Pídele al admin que lo revise.',
      has_product: 'Esto ya tiene un producto a la venta. Pídele al admin que lo quite.',
      has_attempts: 'Ya hay intentos de alumnos y por eso esto no se puede cambiar ni borrar.',
      last_question: 'Un cuestionario publicado conserva al menos una pregunta.',
      last_asset:
        'Una clase publicada o enviada a aprobación conserva al menos un archivo, un video o un cuestionario.',
      // Esconder el único cuestionario publicado de una clase que ya salió de borrador y no tiene nada más
      last_content:
        'Este cuestionario es lo único que tiene la clase. Una clase que ya salió de borrador conserva al menos un archivo, un video o un cuestionario publicado. Agrégale otro contenido antes de esconderlo.',
      // Retirar de aprobación algo que ya no está pendiente, por ejemplo porque el administrador lo acaba de aprobar
      not_pending:
        'Esto ya no está pendiente de aprobación, así que no hay nada que retirar. Recarga la página para ver cómo quedó.',
      too_many_files: 'Ya hay demasiados archivos de ese tipo en la clase.',
      bad_order: 'No se pudo guardar el orden. Recarga la página.',
      not_instructor: 'Solo un instructor o un administrador puede crear un curso.',
      has_students:
        'Hay alumnos que hoy pueden ver esta clase, porque la compraron sola o dentro de su unidad, de su curso o de su plan. Escóndela para que deje de venderse o pídele al administrador que la elimine.',
      has_open_order:
        'Alguien está pagando esta clase en este momento. Espera a que termine su pago e inténtalo de nuevo.',
      has_archived_below:
        'Aquí hay clases eliminadas que conservan su historial, así que esto no se borra. Se puede esconder.',
      server_update_needed:
        'Eliminar una clase publicada estará disponible cuando se aplique la actualización del servidor.',
      published_move:
        'Una clase publicada no se cambia de unidad. Pídele al administrador que la mueva.',
      other_subject: 'Una clase solo se mueve entre unidades del mismo curso.',
      same_block: 'La clase ya está en esa unidad.',
    } as Record<string, string>,
    statuses: {
      draft: 'Borrador',
      pending: 'Pendiente de aprobación',
      published: 'Publicada',
      hidden: 'Escondida',
    },
    statusesMasculine: {
      draft: 'Borrador',
      pending: 'Pendiente de aprobación',
      published: 'Publicado',
      hidden: 'Escondido',
    },
    publish: 'Publicar',
    hide: 'Esconder',
    publishFor: (what: string) => `Publicar ${what}`,
    hideFor: (what: string) => `Esconder ${what}`,
    // Un curso, una unidad o una clase que nunca se ha aprobado no se publica, se envía al administrador
    submit: 'Enviar a aprobación',
    submitNoun: (noun: string) => `Enviar ${noun} a aprobación`,
    submitFor: (what: string) => `Enviar a aprobación ${what}`,
    submitted: 'Quedó pendiente de aprobación. Se publica cuando el administrador lo apruebe.',
    // Lo que se envió a aprobación se puede retirar mientras el administrador no lo apruebe. Vuelve a borrador
    withdraw: 'Retirar de aprobación',
    withdrawNoun: (noun: string) => `Retirar ${noun} de aprobación`,
    withdrawFor: (what: string) => `Retirar de aprobación ${what}`,
    withdrawn:
      'Quedó otra vez como borrador. Lo puedes cambiar y volver a enviarlo cuando quieras.',
    // Retirar una unidad o un curso regresa también lo que tenía dentro en espera de aprobación
    withdrawnWithin:
      'Quedó otra vez como borrador, junto con lo que tenía dentro en espera de aprobación. Lo puedes cambiar y volver a enviarlo cuando quieras.',
    withdrawUpdateNeeded:
      'Retirar de aprobación estará disponible cuando se aplique la actualización del servidor. Mientras tanto, pídele al administrador que no lo apruebe todavía.',
    // Enviar de una vez todo lo que sigue en borrador de un curso
    submitAll: {
      button: 'Enviar todo a aprobación',
      title: 'Enviar todo a aprobación',
      body: (lessons: number, units: number, course: boolean) => {
        const parts = [
          ...(lessons > 0 ? [`${lessons} ${lessons === 1 ? 'clase' : 'clases'}`] : []),
          ...(units > 0 ? [`${units} ${units === 1 ? 'unidad' : 'unidades'}`] : []),
          ...(course ? ['el curso'] : []),
        ];
        const list =
          parts.length > 1
            ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1] ?? ''}`
            : (parts[0] ?? '');
        return `Se va a enviar al administrador todo lo que sigue en borrador, que es ${list}. Lo que ya está pendiente, publicado o escondido no se toca. Si algo no se puede enviar, se salta junto con lo que depende de él, lo demás sí se envía y al final te digo qué faltó y por qué.`;
      },
      confirm: 'Sí, enviar todo',
      working: 'Enviando',
      done: (sent: number) =>
        sent === 1
          ? 'Se envió 1 elemento a aprobación. Se publica cuando el administrador lo apruebe.'
          : `Se enviaron ${sent} elementos a aprobación. Se publican cuando el administrador los apruebe.`,
      lesson: (title: string) => `la clase ${title}`,
      unit: (title: string) => `la unidad ${title}`,
      course: (title: string) => `el curso ${title}`,
      // Un solo aviso al final. Cuántos se enviaron, cuáles no y por qué, y cuáles se saltaron por depender de esos
      partial: (
        sent: number,
        failed: readonly { what: string; why: string }[],
        skipped: readonly string[],
      ) => {
        const head =
          sent === 0
            ? 'No se envió nada a aprobación.'
            : sent === 1
              ? 'Se envió 1 elemento a aprobación.'
              : `Se enviaron ${sent} elementos a aprobación.`;
        const fails = failed.map((item) => `No se pudo enviar ${item.what}. ${item.why}`);
        const list =
          skipped.length > 1
            ? `${skipped.slice(0, -1).join(', ')} y ${skipped[skipped.length - 1] ?? ''}`
            : (skipped[0] ?? '');
        const skip =
          skipped.length === 0
            ? []
            : [
                `Por eso ${skipped.length === 1 ? 'tampoco se envió' : 'tampoco se enviaron'} ${list}.`,
              ];
        return [head, ...fails, ...skip].join(' ');
      },
    },
    published: 'Quedó publicado.',
    hidden: 'Quedó escondido. Quien ya lo compró lo sigue viendo.',
    delete: 'Borrar',
    deleteFor: (what: string) => `Borrar ${what}`,
    deleteConfirmTitle: 'Borrar este borrador',
    deletePendingTitle: 'Borrar lo que enviaste a aprobación',
    deleteConfirmBody: (what: string) =>
      `Vas a borrar ${what}. Solo se borra lo que nunca se ha publicado y no se puede deshacer.`,
    deleteConfirm: 'Sí, borrar',
    deleted: 'Se borró.',
    stale: 'No pudimos actualizar lo que ves. Puede faltar el último cambio.',
    // Las flechas de reordenar. No dicen subir, que en la misma unidad es subir videos (Subir varias clases)
    moveUp: (what: string) => `Mover ${what} hacia arriba`,
    moveDown: (what: string) => `Mover ${what} hacia abajo`,
    moved: 'El orden quedó guardado.',
    // Esconder un curso publicado lo saca de la venta, así que se confirma
    hideConfirmTitle: 'Esconder este curso',
    hideConfirmBody: (what: string) =>
      `Vas a esconder ${what}. Sale de la vitrina y deja de venderse. Quien ya lo compró lo sigue viendo. Lo puedes volver a publicar después.`,
    // Una unidad o una clase publicada también pregunta. Cada una dice lo que de verdad pasa
    hideBlockConfirmTitle: 'Esconder esta unidad',
    hideBlockConfirmBody: (what: string) =>
      `Vas a esconder la unidad ${what}. Sale de la vitrina y deja de venderse. Quien ya la compró la sigue viendo. La puedes volver a publicar después.`,
    hideLessonConfirmTitle: 'Esconder esta clase',
    hideLessonConfirmBody: (what: string) =>
      `Vas a esconder la clase ${what}. Sale de la vitrina y deja de venderse. Quien ya la compró la sigue viendo. La puedes volver a publicar después.`,
    hideConfirm: 'Sí, esconder',
    // Salir de la página con algo tecleado y sin guardar
    unsaved: {
      title: 'Tienes cambios sin guardar',
      body: 'Si sales ahora se pierde lo que escribiste y no has guardado.',
      stay: 'Seguir editando',
      leave: 'Salir sin guardar',
    },
    // Salir con más de una cosa a medias. Las subidas de Subir varias clases y, si typed, algo escrito sin guardar
    unsavedSeveral: (typed: boolean, uploads: number) => {
      const lost =
        uploads === 1
          ? 'se detiene la subida de varias clases que va a medias. Se corta el video que va subiendo y no se crean las clases que falten.'
          : `se detienen las ${String(uploads)} subidas de varias clases que van a medias. En cada una se corta el video que va subiendo y no se crean las clases que falten.`;
      return {
        title: typed
          ? 'Tienes cambios sin guardar y clases subiendo'
          : 'Se están subiendo tus clases',
        body: typed
          ? `Si sales ahora se pierde lo que escribiste y no has guardado. Además ${lost}`
          : `Si sales ahora ${lost}`,
        stay: 'Quedarme',
        leave: 'Salir de todos modos',
      };
    },
    // Mover a cualquier posición de una vez, y una clase a otra unidad
    move: {
      button: 'Mover',
      lessonFor: (title: string) => `Mover la clase ${title} a otra posición o unidad`,
      lessonGroup: (title: string) => `Mover la clase ${title}`,
      blockGroup: (title: string) => `Mover la unidad ${title}`,
      lessonPosition: 'Posición en la unidad',
      blockPosition: 'Posición en el curso',
      positionOption: (place: number, count: number) => `${String(place)} de ${String(count)}`,
      unitLabel: 'Unidad',
      apply: 'Mover',
      toEndNote: 'En la otra unidad la clase queda al final. Después la acomodas donde quieras.',
      publishedNote:
        'Una clase publicada o escondida no se cambia de unidad desde aquí, porque cambiaría lo que ya compraron los alumnos. Si hace falta, pídeselo al administrador.',
      busyNote:
        'Esta clase tiene cambios sin guardar o un video subiendo. Guarda o espera a que termine para pasarla a otra unidad.',
      lessonMoved: (unit: string) => `La clase pasó a ${unit} y quedó al final.`,
      // Para el administrador, que sí cambia de unidad lo publicado. Quien compró una unidad ve sus clases, así que se
      // confirma antes. Quien compró el curso completo o la clase sola no nota el cambio, salvo que la unidad de destino
      // no esté publicada (toUnseen), porque entonces nadie ve esas clases. emptied es cómo queda la unidad de donde salen
      // si se queda sin ninguna clase que vean los alumnos. published es que sigue a la venta, porque ella y su curso están
      // publicados, y hidden que ya no se vende pero quien la compró la sigue viendo
      publishedConfirm: (
        count: number,
        from: string,
        to: string,
        {
          toUnseen = false,
          emptied = null,
        }: { toUnseen?: boolean; emptied?: 'published' | 'hidden' | null } = {},
      ) => {
        const one = count === 1;
        const head = one
          ? 'Esta clase está publicada o escondida.'
          : `${String(count)} de las clases elegidas están publicadas o escondidas.`;
        const change = toUnseen
          ? `La unidad ${to} todavía no está publicada, así que mientras siga así nadie ${one ? 'la' : 'las'} ve, ni quien compró la unidad ${from}, el curso completo o la clase sola.`
          : `Quien compró la unidad ${from} deja de ${one ? 'verla' : 'verlas'} y quien compró la unidad ${to} empieza a ${one ? 'verla' : 'verlas'}. Quien compró el curso completo o la clase sola no nota el cambio.`;
        const left =
          emptied === 'published'
            ? ` La unidad ${from} se queda sin clases que vean los alumnos, pero sigue publicada y a la venta. Si ya no la vas a usar, escóndela.`
            : emptied === 'hidden'
              ? ` La unidad ${from} se queda sin clases que vean los alumnos, y quien la compró la va a ver vacía.`
              : '';
        return {
          title: one
            ? 'Mover una clase que ya ven los alumnos'
            : 'Mover clases que ya ven los alumnos',
          body: `${head} ${change}${left}`,
          confirm: one ? 'Sí, moverla' : 'Sí, moverlas',
        };
      },
      // Una unidad de destino que no está publicada se dice en la lista, con su estado
      unitOption: (title: string, status: string) => `${title} (${status})`,
      updateNeeded:
        'Cambiar una clase de unidad estará disponible cuando se aplique la actualización del servidor.',
    },
    // Elegir varias clases de una unidad y pasarlas juntas a otra
    moveMany: {
      button: 'Mover varias clases',
      buttonFor: (unit: string) => `Mover varias clases de ${unit}`,
      group: (unit: string) => `Mover varias clases de ${unit}`,
      pick: (title: string) => `Elegir la clase ${title} para moverla`,
      count: (chosen: number) =>
        chosen === 0
          ? 'Todavía no eliges ninguna clase. Marca las que quieres mover.'
          : chosen === 1
            ? '1 clase elegida.'
            : `${String(chosen)} clases elegidas.`,
      // Las que hay están ocupadas o no se pueden mover. El motivo va abajo, en las notas del panel
      noneChoosable: 'Ahora no hay ninguna clase que puedas elegir. Abajo dice por qué.',
      all: 'Elegir todas',
      none: 'Quitar todas',
      target: 'Moverlas a la unidad',
      apply: 'Mover a esa unidad',
      toEndNote:
        'En la otra unidad quedan al final, en el mismo orden que aquí. Después las acomodas donde quieras.',
      busyNote:
        'Una clase abierta con cambios sin guardar o con un video subiendo no se puede elegir. Guarda o espera a que termine.',
      bulkNote:
        'La clase cuyo video se está subiendo desde Subir varias clases no se puede elegir hasta que termine.',
      working: 'Moviendo',
      progress: (current: number, total: number) =>
        `Moviendo ${String(current)} de ${String(total)}.`,
      // Con más de tres se dice cuántas y no cuáles, para que el aviso de arriba no tape la lista. Ya se ven en su unidad
      done: (unit: string, titles: readonly string[]) =>
        titles.length === 1
          ? `La clase ${titles[0] ?? ''} pasó a ${unit} y quedó al final.`
          : titles.length <= 3
            ? `Las clases ${listOf(titles)} pasaron a ${unit} y quedaron al final.`
            : `${String(titles.length)} clases pasaron a ${unit} y quedaron al final.`,
      /** Lo que sí se movió y, por cada motivo, las que no */
      partial: (
        unit: string,
        moved: readonly string[],
        failed: readonly { title: string; why: string }[],
      ) => {
        const head =
          moved.length === 0
            ? 'No se movió ninguna clase.'
            : moved.length === 1
              ? `La clase ${moved[0] ?? ''} pasó a ${unit} y quedó al final.`
              : moved.length <= 3
                ? `Las clases ${listOf(moved)} pasaron a ${unit} y quedaron al final.`
                : `${String(moved.length)} clases pasaron a ${unit} y quedaron al final.`;
        const byWhy = new Map<string, string[]>();
        for (const item of failed)
          byWhy.set(item.why, [...(byWhy.get(item.why) ?? []), item.title]);
        const fails = [...byWhy].map(([why, titles]) =>
          titles.length === 1
            ? `No se movió la clase ${titles[0] ?? ''}. ${why}`
            : `No se movieron las clases ${listOf(titles)}. ${why}`,
        );
        return [head, ...fails].join(' ');
      },
    },
    // Subir los videos de varias clases de una vez. Cada video se vuelve una clase en borrador
    bulkUpload: {
      button: 'Subir varias clases',
      buttonFor: (unit: string) => `Subir varias clases en ${unit}`,
      title: 'Subir varias clases',
      intro:
        'Elige de una vez los videos de esta unidad. Cada video se vuelve una clase en borrador con su video. Se acomodan por el número con el que empieza el nombre del archivo, y el nombre de cada clase sale del archivo. Revísalo y corrígelo antes de empezar.',
      filesLabel: 'Videos de las clases',
      choose: 'Elegir videos',
      none: 'Ningún video elegido',
      chosen: (count: number) =>
        count === 1 ? '1 video elegido' : `${String(count)} videos elegidos`,
      listLabel: (unit: string) => `Clases nuevas para ${unit}`,
      rowLabel: (place: number) => `Nombre de la clase ${String(place)}`,
      rowFile: (name: string, size: string) => `Archivo ${name}, de ${size}.`,
      titleMissing: 'Escribe el nombre de la clase.',
      // Junto al botón de empezar, que no empieza mientras falte un nombre
      missingTitleAt: (place: number) =>
        `Falta el nombre de la clase ${String(place)}. Escríbelo para poder empezar.`,
      remove: 'Quitar',
      removeFor: (name: string) => `Quitar ${name} de la lista`,
      // Para empezar de nuevo si se eligió la carpeta equivocada
      removeAll: 'Quitar todos',
      // Señales de que la lista trae algo que no va. Solo avisan, no se saltan
      looksCopy:
        'Este archivo parece una copia de otro. Si es el mismo video, quítalo para no crear dos clases iguales.',
      sameNumber: (number: number) =>
        `Otro video de la lista también empieza con el número ${String(number)}. Revisa que los dos sean de esta unidad.`,
      rejected: (problem: string) => `Este no se va a subir. ${problem}`,
      rejectedCount: (count: number) =>
        count === 1
          ? '1 video se va a saltar. El motivo está en su renglón.'
          : `${String(count)} videos se van a saltar. El motivo está en su renglón.`,
      alreadyCreated:
        'Este video ya se volvió clase desde esta lista, así que se va a saltar para no repetirla.',
      titleTaken:
        'Ya hay una clase con este nombre en la unidad, así que se va a saltar. Si es otra clase, cámbiale el nombre. Si es esa misma y le falta su video, ábrela en la unidad y súbelo ahí.',
      // Dos renglones de la misma lista con el mismo nombre. Solo avisa
      sameTitle:
        'Otro video de la lista tiene este mismo nombre de clase. Cámbiale el nombre a uno para no crear dos clases iguales.',
      // Un archivo de 0 bytes, como una descarga o una exportación que falló
      emptyFile:
        'El archivo está vacío. Puede ser una descarga o una exportación que falló. Vuelve a bajarlo o a exportarlo.',
      // Se anuncia al elegir videos, porque el foco se queda en el botón de elegir
      listReady: (count: number, skipped: number) =>
        `${count === 1 ? 'Hay 1 video en la lista.' : `Hay ${String(count)} videos en la lista.`}${
          skipped === 0
            ? ''
            : skipped === 1
              ? ' 1 se va a saltar, y el motivo está en su renglón.'
              : ` ${String(skipped)} se van a saltar, y el motivo está en su renglón.`
        }`,
      start: (count: number) =>
        count === 1
          ? 'Crear 1 clase y subir su video'
          : `Crear ${String(count)} clases y subir sus videos`,
      // Al reintentar, con alguna clase que ya está creada y solo le falta su video
      startResume: (count: number) =>
        count === 1
          ? 'Seguir con la clase que falta'
          : `Seguir con las ${String(count)} clases que faltan`,
      resumes: 'Esta clase ya está creada, así que solo se sigue subiendo su video.',
      // Al reintentar, la clase que ya estaba y ya no se puede seguir desde aquí
      resumeGone: 'Esta clase ya no está en la unidad, así que se va a saltar.',
      resumeNotKept:
        'Este navegador ya no guarda el video a medias de esta clase, así que se va a saltar. Si no terminaste de subirlo desde la clase, ábrela y súbelo desde ahí.',
      running: (current: number, total: number) =>
        `Va la clase ${String(current)} de ${String(total)}.`,
      now: (title: string, state: string) => `${title}. ${state}`,
      keepOpen:
        'Deja esta página abierta hasta que terminen todas. Si la cierras o te vas a otra sección, el video que va a medias se corta y las clases que faltan no se crean. Las que ya se crearon se quedan.',
      // Salir a media subida. Dice lo que de verdad se pierde, que no es algo escrito. Para seguir pide solo el que iba a
      // medias y los que faltan, porque uno que ya subió y al que se le cambió el nombre no se reconoce y se crearía otra vez
      leaveRunning: (remaining: number) => ({
        title: 'Se están subiendo tus clases',
        body:
          remaining === 0
            ? 'Si sales ahora, el video que va a medias se corta. Lo puedes seguir después desde su clase con el mismo archivo.'
            : remaining === 1
              ? 'Si sales ahora, el video que va a medias se corta y la clase que falta no se crea. Para seguir después, vuelve a elegir aquí solo el video que iba a medias y el que falta. El que iba a medias sigue donde iba, en su misma clase.'
              : `Si sales ahora, el video que va a medias se corta y las ${String(remaining)} clases que faltan no se crean. Para seguir después, vuelve a elegir aquí solo el video que iba a medias y los que faltan. El que iba a medias sigue donde iba, en su misma clase.`,
        stay: 'Quedarme',
        leave: 'Salir y detener la subida',
      }),
      cancel: 'Cancelar todo',
      cancelling: 'Cancelando',
      again: 'Subir otros videos',
      retry: (count: number) =>
        count === 1 ? 'Reintentar la que falta' : `Reintentar las ${String(count)} que faltan`,
      openFor: (title: string) => `Abrir la clase ${title}`,
      open: 'Abrir la clase',
      // El renglón de la clase en la unidad mientras su video sube desde aquí
      rowBusy: 'Su video se está subiendo desde Subir varias clases.',
      // El renglón de una clase que quedó sin video todavía, para que no diga que está vacía
      rowProcessing: 'Su video ya subió y se está procesando. Se pone solo en unos minutos',
      rowKept: 'Su video quedó a medias. Ábrela y elige el mismo archivo para seguir',
      rowBusyBody:
        'El video de esta clase se está subiendo desde Subir varias clases, en esta misma unidad. Cuando termine puedes abrirla y editarla.',
      states: {
        waiting: 'En espera.',
        creating: 'Creando la clase.',
        offline:
          'No hay conexión con el servidor. Se vuelve a intentar en cuanto regrese el internet.',
        uploading: (percent: number) => `Subiendo el video, ${String(percent)} por ciento.`,
        // Se cortó la conexión a media subida. El video se vuelve a intentar solo
        reconnecting: (percent: number, seconds: number) =>
          `Se cortó la conexión en ${String(percent)} por ciento. ${
            seconds > 0
              ? `Se vuelve a intentar sola en ${String(seconds)} ${seconds === 1 ? 'segundo' : 'segundos'}.`
              : 'Se vuelve a intentar sola.'
          } No cierres esta página.`,
        uploadOffline: (percent: number) =>
          `No hay internet. El video va en ${String(percent)} por ciento y se vuelve a intentar solo cuando regrese. No cierres esta página.`,
        done: 'Lista. El video se está procesando y se pone solo en la clase.',
        createFailed: (why: string) => `No se creó la clase. ${why}`,
        uploadFailed: (why: string) => `La clase quedó creada, pero sin video. ${why}`,
        cancelledCreated: 'Se canceló. La clase quedó creada, pero sin video.',
        cancelled: 'Se canceló antes de crearla.',
        skipped: 'No se creó, porque la subida se detuvo.',
        skippedCreated: 'La clase quedó creada, pero sin video, porque la subida se detuvo.',
        kept: 'Ábrela y elige el mismo archivo para seguir donde iba.',
        again: 'Ábrela para subir su video.',
        // La clase de una tanda anterior cuyo video ya no se siguió, sin tocar lo que tiene
        notResumedKept:
          'No se siguió su video, porque este navegador ya no lo guarda a medias. Si no terminaste de subirlo desde la clase, ábrela y súbelo desde ahí.',
        notResumedGone:
          'No se siguió su video, porque la clase ya no está en la unidad o ya no puedes editarla.',
      },
      summary: {
        done: (count: number) =>
          count === 1
            ? 'Se creó 1 clase con su video.'
            : `Se crearon ${String(count)} clases con su video.`,
        processing: 'Cada video tarda unos minutos en procesarse y se pone solo en su clase.',
        withoutVideo: (count: number) =>
          count === 1
            ? '1 clase quedó creada sin video. Ábrela desde su renglón para subirlo.'
            : `${String(count)} clases quedaron creadas sin video. Ábrelas desde su renglón para subirlo.`,
        notCreated: (count: number) =>
          count === 1 ? '1 clase no se creó.' : `${String(count)} clases no se crearon.`,
        notResumed: (count: number) =>
          count === 1
            ? 'El video de 1 clase que ya estaba creada no se siguió. El motivo está en su renglón.'
            : `El video de ${String(count)} clases que ya estaban creadas no se siguió. El motivo está en su renglón.`,
        cancelled: 'Se canceló la subida. Las clases que faltaban no se crearon.',
        stopped: (why: string) =>
          `Se detuvo la subida. ${why} Las clases que faltaban no se crearon.`,
      },
    },
    subjects: {
      loadingLabel: 'Cargando los cursos',
      empty: 'Todavía no tienes cursos. Escribe el nombre del primero y créalo.',
      listLabel: 'Cursos',
      counts: (units: number, lessons: number) =>
        `${units} ${units === 1 ? 'unidad' : 'unidades'} y ${lessons} ${lessons === 1 ? 'clase' : 'clases'}`,
      createTitle: 'Nombre del curso nuevo',
      createHint: 'Nace como borrador. Cuando tenga contenido, lo envías a aprobación.',
      createButton: 'Crear curso',
      newButton: 'Crear otro curso',
      creating: 'Creando',
    },
    subject: {
      loadingLabel: 'Cargando el curso',
      loadingTitle: 'Contenido del curso',
      back: 'Volver a mis cursos',
      backToAdmin: 'Volver a Cursos y precios',
      noun: 'el curso',
      dataTitle: 'Nombre y descripción del curso',
      dataHint: 'Lo que lee el alumno antes de comprar',
      titleLabel: 'Nombre del curso',
      structureTitle: 'Unidades y clases',
      structureEmpty: 'Este curso todavía no tiene unidades. Agrega la primera.',
      blockNoun: 'la unidad',
      blockTitle: 'Nombre de la unidad',
      blockDescription: 'Descripción de la unidad',
      blockDescriptionHint: 'Opcional. Lo que el alumno lee de la unidad antes de comprar.',
      newBlockTitle: 'Nombre de la unidad nueva',
      newBlockDescription: 'Descripción de la unidad nueva',
      newBlockButton: 'Agregar unidad',
      blockAdded: 'La unidad quedó agregada.',
      blockEdit: (title: string) => `Editar la unidad ${title}`,
      lessonsLabel: (title: string) => `Clases de ${title}`,
      lessonsEmpty: 'Esta unidad todavía no tiene clases.',
      // Una unidad publicada se vende aunque los alumnos no vean ninguna de sus clases
      unitOnSaleEmpty:
        'Esta unidad está publicada y a la venta, pero no tiene ninguna clase publicada. Publícale clases o escóndela para que deje de venderse.',
      newLessonTitle: 'Nombre de la clase nueva',
      newLessonLabel: (title: string) => `Nombre de la clase nueva en ${title}`,
      newLessonButton: 'Agregar clase',
      newLessonFor: (title: string) => `Agregar clase en ${title}`,
      lessonAdded: 'La clase quedó agregada. Ábrela para subir su video.',
      lessonMeta: (assets: number, quizzes: number) =>
        assets + quizzes === 0
          ? 'Vacía, ábrela para subir su video'
          : `${assets} ${assets === 1 ? 'archivo o video' : 'archivos o videos'}, ${quizzes} ${quizzes === 1 ? 'cuestionario' : 'cuestionarios'}`,
      quizzesTitle: 'Cuestionarios de todo el curso',
      quizzesHint: 'Para un examen final o de práctica',
      blockQuizzes: 'Cuestionarios de la unidad',
      blockQuizzesFor: (title: string) => `Cuestionarios de la unidad ${title}`,
    },
    lesson: {
      loadingLabel: 'Cargando la clase',
      noun: 'la clase',
      titleLabel: 'Nombre de la clase',
      dataTitle: 'Nombre, descripción y duración',
      dataHint: 'Lo que lee el alumno en la clase',
      minutesLabel: 'Duración en minutos',
      minutesHint:
        'Opcional. Cuando subes un video se llena sola con la suma de los videos de la clase, si cada uno tiene su duración. Si a alguno le falta, escribe tú el total.',
      sample: 'Es una clase de muestra, los alumnos la ven sin pagar.',
      // Eliminar una clase que ya se publicó. Se archiva y su historia se queda
      remove: 'Eliminar clase',
      removeFor: (title: string) => `Eliminar la clase ${title}`,
      removeChecking: 'Revisando la clase',
      removeTitle: 'Eliminar esta clase',
      removeBody: (title: string) =>
        `Vas a eliminar ${title}. Los alumnos dejan de verla, también quienes ya la tenían en su curso, y su video y sus archivos ya no se le entregan a nadie. Sale del catálogo y de este panel y deja de venderse.`,
      // Cuenta a quien la ve hoy por la clase, por su unidad, por su curso o por un plan con todos los cursos
      removeStudents: (count: number) =>
        count === 1
          ? '1 alumno la puede ver hoy, por la clase, su unidad, su curso o su plan, y la dejará de ver aunque ya la haya pagado.'
          : `${String(count)} alumnos la pueden ver hoy, por la clase, su unidad, su curso o su plan, y la dejarán de ver aunque ya la hayan pagado.`,
      removeStudentsNow: (count: number) =>
        count === 1 ? 'Hoy es 1 alumno.' : `Hoy son ${String(count)} alumnos.`,
      removeKeeps:
        'El historial de los alumnos queda guardado, con sus intentos de cuestionario, su avance, sus compras y sus accesos. No se puede deshacer desde el panel. Solo el equipo de Studiare puede recuperarla.',
      removeConfirm: 'Sí, eliminar clase',
      removeBlockedTitle: 'Esta clase no se puede eliminar todavía',
      removeHide: 'Esconder la clase',
      removeUnderstood: 'Entendido',
      // Eliminar la clase a media subida cortaría la subida y dejaría un video a medias
      removeUploading:
        'Hay un video de esta clase subiendo. Podrás eliminarla cuando termine la subida o si la cancelas.',
      videoTitle: 'Video',
      videoEmpty: 'Esta clase todavía no tiene video.',
      videoListLabel: 'Videos de la clase',
      videoPart: (part: number) => `Video ${part}`,
      videoFallback: 'Todavía en YouTube. Falta subir el original',
      // Cuando la subida no está disponible no se pide subir nada
      videoFallbackPlain: 'En YouTube',
      videoUnavailable:
        'La subida de video todavía no está lista en el servidor, así que por ahora no se puede subir desde aquí. Avísale al administrador.',
      videoReady: 'Video cargado',
      videoView: 'Ver video',
      videoViewFor: (part: number) => `Ver el Video ${part}`,
      videoViewClose: 'Cerrar el video',
      videoViewCloseFor: (part: number) => `Cerrar el Video ${part}`,
      videoViewLabel: (part: number) => `Vista del Video ${part}`,
      videoViewLoading: 'Cargando el reproductor',
      videoViewHint:
        'Así lo ve el alumno. Si acabas de subir uno nuevo, aquí sigue el anterior hasta que el nuevo esté listo.',
      partLabel: 'Qué hacer con el video que subas',
      partNew: (part: number) => `Agregarlo como Video ${part}`,
      partReplace: (part: number) => `Cambiar el Video ${part} por este`,
      // Cortos, para que se lean completos en la lista de un teléfono. El motivo ya lo dice la etiqueta del video
      partOriginal: (part: number) => `Subir el original del Video ${part}`,
      partRetry: (part: number) => `Volver a subir el Video ${part}`,
      partReplaceHint:
        'Los alumnos siguen viendo la versión de ahora hasta que la nueva termine de subirse y de procesarse. Entonces se cambia sola.',
      videoFileLabel: 'Archivo de video',
      videoChoose: 'Elegir video',
      videoNone: 'Ningún video elegido',
      videoLength: (seconds: number) => {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = seconds % 60;
        return h > 0 ? `${h} h ${m} min ${s} s` : `${m} min ${s} s`;
      },
      videoFileDuration: (length: string) => `Este archivo dura ${length}.`,
      videoFileDurationUnknown:
        'No se pudo leer la duración de este archivo. Se puede subir igual, y se mide al procesarlo.',
      videoLimits: (size: string, types: string) =>
        `Hasta ${size} por video, en ${types}. Si la subida se corta, puedes seguirla el mismo día donde iba.`,
      videoTooLarge: (file: string, size: string) =>
        `Ese video pesa ${file} y el máximo es ${size}. Expórtalo con menos calidad o pártelo en dos videos.`,
      videoWrongType: (types: string) =>
        `Ese archivo no es un video de los que se aceptan. Usa ${types}.`,
      videoUpload: 'Subir video',
      videoContinue: 'Seguir la subida',
      videoUploading: 'Subiendo el video',
      videoCancel: 'Cancelar la subida',
      videoProgress: (percent: number) => `Subiendo el video, ${percent} por ciento`,
      videoDone:
        'El video se subió. Falta que se procese, y puede tardar unos minutos. Al terminar se pone solo en la clase, aunque cierres esta página.',
      videoDurationManual:
        'Otro video de esta clase no tiene su duración guardada, así que el total no se suma solo. Revísalo en Nombre, descripción y duración.',
      videoDurationOver:
        'Con este, los videos de la clase pasan de 600 minutos, lo más que acepta la duración, así que el total no se pone solo. Revísalo en Nombre, descripción y duración.',
      videoFailed: {
        forbidden: 'No puedes subir video a esta clase.',
        not_configured: 'La subida de video todavía no está configurada. Avísale al admin.',
        unauthorized: 'Tu sesión terminó. Entra otra vez.',
        provider: 'El servicio de video no contestó. Inténtalo en unos minutos.',
        rate_limited: rateLimitedText,
        failed: 'No se pudo subir el video. Revisa tu internet e inténtalo de nuevo.',
        too_large:
          'Ese video pesa más de lo permitido. Expórtalo con menos calidad o pártelo en dos videos.',
        type: 'Ese archivo no es un video de los que se aceptan. Prueba con uno en MP4.',
        cannot_resume:
          'La subida que se cortó ya no se puede seguir, porque pasó mucho tiempo o alguien la canceló. Vuelve a presionar Subir video y empieza desde cero.',
        aborted: 'Se canceló la subida.',
      },
      videoIncompleteAfter: {
        aborted: (part: number) =>
          `Se canceló la subida del Video ${part}. La clase sigue como estaba.`,
        failed: (part: number) =>
          `La subida del Video ${part} se cortó. La clase sigue como estaba. Revisa tu internet y vuelve a intentarlo. Si es el mismo archivo, sigue donde iba.`,
      },
      videoSwap: {
        listLabel: 'Videos nuevos en camino',
        // El servidor todavía no sabe cambiar un video sin quitarle a la clase el que tiene
        closedMissing:
          'Por ahora no se puede subir ni cambiar video desde aquí, porque falta una parte en el servidor. La clase sigue como está y los alumnos la ven igual.',
        closedUnknown:
          'No se pudo revisar si ya se puede subir video, así que por ahora no se ofrece. La clase sigue como está y los alumnos la ven igual.',
        waiting: (part: number) =>
          `Video ${part}. El archivo nuevo no ha terminado de subir. Si ya no se está subiendo, súbelo otra vez.`,
        waitingKept: (part: number, percent: number, file: string) =>
          `Video ${part}. La subida se quedó en ${percent} por ciento. Elige otra vez el archivo ${file} y sigue donde iba.`,
        keptOther: (file: string) =>
          `Este no es el archivo de la subida que se cortó, que era ${file}. Si subes este, empieza desde cero.`,
        processing: (part: number, percent: number | null) =>
          percent === null
            ? `Video ${part}. El nuevo se está procesando.`
            : `Video ${part}. El nuevo se está procesando, ${Math.round(percent)} por ciento.`,
        review: (part: number, measured: string, expected: string) =>
          `Video ${part}. El nuevo está listo, pero dura ${measured} y el de antes duraba ${expected}. Revisa que sea el correcto.`,
        reviewUnknown: (part: number) =>
          `Video ${part}. El nuevo está listo, pero todavía no se sabe cuánto dura y sin eso no se puede poner. Revisa en unos minutos o súbelo otra vez.`,
        failed: (part: number) =>
          `Video ${part}. El nuevo no se pudo procesar. Súbelo otra vez o prueba con otro archivo.`,
        reverted: (part: number) => `Video ${part}. Se ve el anterior. El otro sigue guardado.`,
        live: (part: number) => `Video ${part}. Ya se ve el nuevo.`,
        confirm: (part: number) => `Sí es el correcto, poner el nuevo Video ${part}`,
        cancel: (part: number) => `Dejar el Video ${part} como está`,
        again: (part: number) => `Volver a poner el nuevo Video ${part}`,
        restore: (part: number) => `Regresar al Video ${part} anterior`,
        youtube: (part: number) => `Regresar el Video ${part} a YouTube`,
        check: 'Revisar ahora',
        checking: 'Revisando',
        checkFailed:
          'No se pudo revisar en qué va el video nuevo. Los alumnos siguen viendo el que ya estaba.',
        actionFailed: {
          unavailable: 'Esto todavía no está listo en el servidor. Avísale al administrador.',
          not_configured:
            'El servicio de video todavía no está configurado. Avísale al administrador.',
          forbidden: 'No puedes cambiar el video de esta clase.',
          unauthorized: 'Tu sesión terminó. Entra otra vez.',
          provider: 'El servicio de video no contestó. Inténtalo en unos minutos.',
          rate_limited: rateLimitedText,
          conflict: 'Ese video cambió mientras tanto. Revisa otra vez en qué va.',
          no_duration:
            'Todavía no se sabe cuánto dura ese video, así que no se puso. Revisa en unos minutos o súbelo otra vez.',
          previous_gone:
            'El video anterior ya no está guardado, así que no se cambió nada. Si aparece la opción, regresa a YouTube.',
          failed: 'No se pudo hacer el cambio. Revisa tu internet e inténtalo de nuevo.',
        },
      },
      filesTitle: 'Archivos',
      filesHint:
        'PDF de hasta 25 MB e imágenes PNG, JPG o WebP de hasta 8 MB. Los alumnos con acceso los descargan.',
      filesEmpty: 'Esta clase todavía no tiene archivos.',
      filesListLabel: 'Archivos de la clase',
      fileKinds: { pdf: 'PDF', image: 'Imagen' } as Record<string, string>,
      fileNameLabel: 'Nombre que verá el alumno',
      fileChooseLabel: 'Archivo',
      fileChoose: 'Elegir archivo',
      fileNone: 'Ningún archivo elegido',
      fileUpload: 'Subir archivo',
      fileUploading: 'Subiendo el archivo',
      fileUploaded: 'El archivo quedó subido.',
      fileRemove: 'Quitar',
      fileRemoveFor: (name: string) => `Quitar el archivo ${name}`,
      fileRemoveTitle: 'Quitar este archivo',
      fileRemoveBody: (name: string) =>
        `Los alumnos dejarán de ver ${name}. El archivo se borra del servidor y no se puede deshacer.`,
      fileRemoveConfirm: 'Sí, quitar archivo',
      fileRemoved: 'El archivo se quitó.',
      noName: 'Sin nombre',
      fileFailed: {
        forbidden: 'No puedes subir archivos a esta clase.',
        too_large: 'El archivo es muy grande. Los PDF llegan a 25 MB y las imágenes a 8 MB.',
        type: 'Solo se aceptan PDF e imágenes PNG, JPG o WebP.',
        rejected: 'No se pudo guardar el archivo. Revisa que la clase no tenga ya demasiados.',
        unauthorized: 'Tu sesión terminó. Entra otra vez.',
        unavailable: 'El servidor no pudo guardar el archivo. Inténtalo en unos minutos.',
        rate_limited: rateLimitedText,
        failed: 'No se pudo subir el archivo. Revisa tu internet e inténtalo de nuevo.',
      },
      quizzesTitle: 'Cuestionarios de la clase',
    },
    quizzes: {
      listLabel: 'Cuestionarios',
      empty: 'Todavía no hay cuestionarios aquí.',
      questions: (n: number) => `${n} ${n === 1 ? 'pregunta' : 'preguntas'}`,
      limit: (minutes: number) => `${minutes} min`,
      noLimit: 'Sin tiempo límite',
      open: (title: string) => `Editar el cuestionario ${title}`,
      noun: 'el cuestionario',
      createTitle: 'Nombre del cuestionario nuevo',
      titleLabel: 'Nombre del cuestionario',
      limitHint: 'Opcional, de 1 a 240. Vacío es sin tiempo límite.',
      createButton: 'Crear cuestionario',
      created: 'El cuestionario quedó creado. Agrega sus preguntas.',
      close: 'Cerrar',
      closeFor: (title: string) => `Cerrar el cuestionario ${title}`,
      loadingLabel: 'Cargando el cuestionario',
      attemptsNote:
        'Este cuestionario ya tiene intentos de alumnos. Puedes corregir el texto y la respuesta de una pregunta, pero no cambiarle el tipo, y el cuestionario no se borra.',
      questionsTitle: 'Preguntas',
      questionsEmpty: 'Todavía no tiene preguntas.',
      questionsLabel: 'Preguntas del cuestionario',
      editQuestion: (n: number) => `Editar la pregunta ${n}`,
      deleteQuestion: (n: number) => `Borrar la pregunta ${n}`,
      questionWord: (n: number) => `pregunta ${n}`,
      questionDeleted: 'La pregunta se borró.',
      questionDeleteTitle: 'Borrar esta pregunta',
      questionDeleteBody:
        'Los intentos que ya se hicieron se conservan. Quien conteste ahora ya no la verá.',
      questionDeleteConfirm: 'Sí, borrar pregunta',
      kinds: {
        single: 'Una correcta',
        multiple: 'Varias correctas',
        true_false: 'Verdadero o falso',
        fill_blank: 'Completar',
      } as Record<string, string>,
      openQuestion: 'Pregunta abierta, no se califica',
      newQuestion: 'Agregar una pregunta',
      editingQuestion: (n: number) => `Editando la pregunta ${n}`,
      kindLabel: 'Tipo de pregunta',
      promptLabel: 'Enunciado',
      optionsLabel: 'Opciones',
      optionLabel: (n: number) => `Texto de la opción ${n}`,
      optionCorrect: (n: number) => `La opción ${n} es correcta`,
      optionRemove: (n: number) => `Quitar la opción ${n}`,
      optionAdd: 'Agregar opción',
      trueFalseLabel: 'La respuesta correcta es',
      trueLabel: 'Verdadero',
      falseLabel: 'Falso',
      acceptedLabel: 'Respuestas aceptadas',
      acceptedHint:
        'Una por línea. No importan mayúsculas, acentos ni espacios de más. Si la dejas vacía, la pregunta queda abierta y no se califica.',
      explanationLabel: 'Explicación',
      explanationHint: 'La ve el alumno después de enviar. Opcional.',
      biasLabel: 'Etiquetas de sesgo',
      biasHint: 'Las propuso la IA. Corrígelas o quítalas.',
      biasTagLabel: (n: number) => `Etiqueta de sesgo ${n}`,
      biasAi: 'Generada por IA',
      biasReviewed: (n: number) => `Ya revisé la etiqueta ${n}`,
      biasRemove: (n: number) => `Quitar la etiqueta ${n}`,
      saveQuestion: 'Guardar pregunta',
      questionSaved: 'La pregunta quedó guardada.',
      cancelEdit: 'Cancelar edición',
      needCorrect: 'Marca al menos una respuesta correcta.',
      needSingle: 'Marca solo una respuesta correcta.',
      needOptions: 'Escribe al menos dos opciones con texto.',
      needPrompt: 'Escribe el enunciado.',
      needTrueFalse: 'Elige si es verdadero o falso.',
      publishNote:
        'Al publicarlo lo ven los alumnos que ya tienen acceso. Al esconderlo ya no lo pueden empezar, y conservan sus calificaciones.',
      // Un cuestionario escondido no es como un curso escondido. El alumno deja de poder contestarlo. Quien ya lo había
      // abierto lo termina, con tiempo límite dentro de ese tiempo y sin él hasta 24 horas después (20270209000002)
      hidden:
        'Quedó escondido. Los alumnos ya no lo pueden empezar y conservan sus calificaciones. Quien iba a la mitad de un intento lo puede terminar. Si el cuestionario tiene tiempo límite, dentro de ese tiempo, y si no, hasta 24 horas después de abrirlo.',
      dataTitle: 'Nombre y tiempo límite',
      dataHint: 'Sin tiempo límite si lo dejas vacío',
      timeLabel: 'Tiempo límite en minutos',
    },
    students: {
      title: 'Mis alumnos',
      description:
        'Los que hoy pueden entrar a tus cursos y cuánto llevan. Solo ves su alias, nunca su correo ni su teléfono.',
      subjectFilter: 'Curso',
      allSubjects: 'Todos mis cursos',
      empty: 'Todavía no hay alumnos en tus cursos.',
      listLabel: 'Alumnos con acceso vigente',
      loadingLabel: 'Cargando los alumnos',
      searchLabel: 'Buscar por alias',
      searchHint: 'Escribe parte del alias. No importan mayúsculas ni acentos.',
      noMatches: 'Ningún alumno coincide con esa búsqueda.',
      count: (shown: number, total: number) =>
        shown === total
          ? `${String(total)} ${total === 1 ? 'alumno' : 'alumnos'}`
          : `${String(shown)} de ${String(total)} alumnos`,
      truncated: (max: number) =>
        `Se muestran los primeros ${String(max)}. Elige un curso para ver a los demás.`,
      // Dos alumnos sin alias, o con el mismo, se distinguen con un número. No es un dato del alumno
      sameAlias: (alias: string, place: number) => `${alias} (${String(place)})`,
      exportButton: 'Descargar CSV',
      exportHint:
        'Descarga lo que ves en la lista, con alias, curso, avance y fecha de acceso. Sin correos ni teléfonos.',
      exportFile: 'mis-alumnos',
      exportColumns: {
        alias: 'Alias',
        subject: 'Curso',
        done: 'Clases terminadas',
        total: 'Clases del curso',
        until: 'Acceso hasta',
      },
      colStudent: 'Alumno',
      colSubject: 'Curso',
      colProgress: 'Avance',
      colUntil: 'Acceso hasta',
      progress: (done: number, total: number) => `${done} de ${total} clases`,
      progressLabel: (name: string, done: number, total: number) =>
        `${name} lleva ${done} de ${total} clases`,
      note: 'El acceso de todos los cursos no entra aquí, porque no es de un curso en particular.',
    },
    sales: {
      title: 'Mis ventas',
      description:
        'Las compras pagadas de tus cursos, con su fecha y su monto, sin datos del comprador.',
      monthsTitle: 'Totales por mes',
      monthsEmpty: 'Todavía no hay ventas en los últimos meses.',
      colMonth: 'Mes',
      colOrders: 'Compras',
      colTotal: 'Total cobrado',
      // Lo que le toca al instructor. Los montos y los porcentajes los calcula el servidor
      monthsLabel: 'Totales por mes, con lo que te toca',
      colGross: 'Cobrado',
      colRefunded: 'Devoluciones',
      colCommission: 'Comisiones',
      colRoyalty: 'Regalía',
      colBalance: 'Te toca',
      earningsNote:
        'Te toca es lo cobrado menos las devoluciones y contracargos, las comisiones de promotores y la regalía de la plataforma. Es la misma cuenta que ve el administrador. Los pagos se acuerdan con él.',
      earningsUpdateNeeded:
        'Lo que te toca de cada mes se verá aquí cuando se aplique la actualización del servidor. Por ahora ves lo cobrado.',
      listTitle: 'Ventas',
      listEmpty: 'No hay ventas en estas fechas.',
      listLabel: 'Ventas de tus cursos',
      colDate: 'Fecha',
      colWhat: 'Qué se vendió',
      colSubject: 'Curso',
      colAmount: 'Monto',
      fromLabel: 'Desde',
      toLabel: 'Hasta',
      filter: 'Filtrar',
      clear: 'Quitar filtro',
      kinds: { lesson: 'Clase', block: 'Unidad', subject: 'Curso' } as Record<string, string>,
      note: 'No cuentan las compras devueltas ni las que están en disputa.',
    },
    results: {
      title: 'Resultados de mis cuestionarios',
      description:
        'Cómo les va a tus alumnos en cada cuestionario. Solo números del grupo. Nunca ves quién contestó qué.',
      loadingLabel: 'Cargando los resultados',
      subjectFilter: 'Curso',
      allSubjects: 'Todos mis cursos',
      empty: 'Todavía no tienes cuestionarios publicados.',
      listLabel: 'Resultados por cuestionario',
      where: {
        lesson: (lesson: string, unit: string) => `Clase ${lesson}, unidad ${unit}`,
        block: (unit: string) => `Unidad ${unit}`,
        subject: 'Todo el curso',
      },
      hiddenBadge: 'Escondido',
      attempts: (n: number) => `${String(n)} ${n === 1 ? 'intento' : 'intentos'}`,
      students: (n: number) => `${String(n)} ${n === 1 ? 'alumno' : 'alumnos'}`,
      late: (n: number) =>
        `${String(n)} fuera de tiempo, que ${n === 1 ? 'no cuenta' : 'no cuentan'} para el promedio`,
      averageLabel: 'Promedio',
      // Un decimal como mucho, con el punto decimal de México
      average: (value: number) =>
        `${value.toLocaleString('es-MX', { maximumFractionDigits: 1 })} de 100`,
      calibrating: 'Calibrando',
      calibratingHint: (have: number, need: number) =>
        `Lleva ${String(have)} intentos dentro de tiempo. El promedio y las preguntas más falladas salen cuando lo contestan ${String(need)} alumnos distintos.`,
      noAttempts: 'Todavía nadie lo contesta.',
      open: 'Ver preguntas',
      close: 'Cerrar preguntas',
      openFor: (title: string) => `Ver las preguntas de ${title}`,
      detailLoading: 'Cargando las preguntas',
      detailLabel: (title: string) => `Preguntas de ${title}, de la más fallada a la menos`,
      detailHint: 'De la más fallada a la menos. Una pregunta sin contestar cuenta como fallada.',
      detailEmpty: 'Este cuestionario no tiene preguntas.',
      colQuestion: 'Pregunta',
      colCorrect: 'Acierto',
      colAnswers: 'Respuestas',
      questionNumber: (n: number) => `Pregunta ${String(n)}`,
      correctPct: (value: number) =>
        `${value.toLocaleString('es-MX', { maximumFractionDigits: 1 })} por ciento`,
      correctOf: (correct: number, graded: number) =>
        `${String(correct)} de ${String(graded)} correctas`,
      unanswered: (n: number) => `${String(n)} sin contestar`,
      questionCalibrating: 'Calibrando',
      questionOpen: 'Abierta, no se califica',
      updateNeeded:
        'Los resultados de tus cuestionarios estarán disponibles cuando se aplique la actualización del servidor.',
    },
    booking: {
      title: 'Mi página de citas',
      description:
        'La dirección de tu página de citas de Google Calendar. Los alumnos la usan para agendar contigo.',
      loadingLabel: 'Cargando tu página de citas',
      urlLabel: 'Dirección de la página de citas',
      urlHint: 'Debe empezar con https. Déjala vacía para quitarla.',
      saveButton: 'Guardar dirección',
      saved: 'La dirección quedó guardada.',
      removed: 'La dirección se quitó.',
      current: 'Dirección guardada',
      none: 'Todavía no guardas una dirección.',
    },
  },
} as const;
