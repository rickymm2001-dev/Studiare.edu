// Textos de Por revisar, Comunidad y Blog de Administración.
// panels.ts los compone, así que se leen igual que antes desde t.lanes.panels.courseAdmin

export const adminCommunityText = {
  /** Bajo la dirección de una entrada del blog que ya está publicada, que por eso no se puede cambiar */
  blogSlugLocked: (address: string) =>
    `Se ve en ${address}. No se puede cambiar mientras la entrada esté publicada, porque los enlaces que ya se compartieron dejarían de abrir. Si hace falta cambiarla, regrésala primero a borrador.`,
  alerts: {
    title: 'Avisos',
    /** Las dos pestañas de Por revisar */
    tabs: { label: 'Por revisar', alerts: 'Avisos del sistema', notice: 'Aviso para todos' },
    /** El título del aviso para todos cuando ya está bajo su pestaña, que se llama igual */
    noticeHeading: 'Una franja arriba de toda la app',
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
      commission_failed: 'No se pudo calcular una comisión o los créditos de una compra, revísalo',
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
} as const;
