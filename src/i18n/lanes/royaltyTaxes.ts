// Textos de la regalía sin IVA. El reporte del mes en Ventas del administrador, su archivo para el contador, las tasas,
// el libro de pagos a instructores y las columnas nuevas de Mis ventas del instructor. Ninguna tasa ni ningún monto vive
// aquí, llegan del servidor
const list = new Intl.ListFormat('es-MX', { style: 'long', type: 'conjunction' });
const pct = (value: number) => `${value.toLocaleString('es-MX', { maximumFractionDigits: 4 })} %`;
/** Desde cuándo vale una tasa. month es el mes en letra, null es desde siempre */
const since = (month: string | null) => (month === null ? 'desde el inicio' : `desde ${month}`);

/** Los pasos de la cuenta, en el orden en que se restan */
const steps = {
  orders: 'Compras',
  gross: 'Cobrado con IVA',
  iva: 'IVA',
  netOfIva: 'Base sin IVA',
  refunded: 'Devoluciones sin IVA',
  commission: 'Comisión de promotor',
  royaltyBase: 'Base de regalía',
  royalty: 'Regalía',
  balance: 'Le toca al instructor',
  unassigned: 'Sin asignar, no se paga',
  isrWithholding: 'Retención de ISR',
  ivaWithholding: 'Retención de IVA',
} as const;

export const royaltyTaxesText = {
  steps,
  report: {
    title: 'Regalías del mes',
    description: 'Abre un renglón para ver la cuenta paso por paso.',
    month: 'Mes del reporte',
    instructor: 'Instructor',
    courses: 'Cursos',
    courseCount: (n: number) => (n === 1 ? '1 curso' : `${String(n)} cursos`),
    breakdown: 'Ver desglose',
    hideBreakdown: 'Ocultar desglose',
    breakdownOf: (name: string) => `Desglose de ${name}`,
    unassigned: 'Sin instructor asignado',
    instructorsTotal: 'Total de instructores',
    noName: 'Instructor sin nombre',
    total: 'Todo lo cobrado',
    empty: 'No hay ventas de cursos en este mes.',
    unavailable:
      'El reporte llega con la próxima actualización del servidor. En cuanto esté, aparece aquí solo.',
    /** El IVA del mes que se ve, desde cuándo vale y qué se hace con él, en una línea */
    applied: (iva: number, month: string | null) =>
      iva === 0
        ? `La tasa de IVA está en 0 ${since(month)}, así que la regalía se calcula sobre todo lo cobrado.`
        : `Lo cobrado ya trae ${pct(iva)} de IVA, vigente ${since(month)}, y se separa antes de calcular la regalía.`,
    notConfigured:
      'Pendiente de configurar. No hay ninguna tasa de IVA guardada, así que el reporte no se calcula ni se descarga. Guárdala en Tasas del reporte y aparece.',
    setRate: 'Guardar la tasa de IVA',
    monthOpen: 'Mes abierto',
    monthClosed: 'Mes cerrado',
    /** Lo que se lee de la barra que reparte la base sin IVA */
    split: (name: string) => `Cómo se reparte la base sin IVA de ${name}`,
    /** Lo vendido sin instructor en el mes, null si no hubo, y los cursos que hoy no tienen uno */
    nobody: (amount: string | null, titles: readonly string[]) =>
      [
        amount === null
          ? null
          : `Hay ${amount} de cursos sin instructor asignado, que no generan regalía ni entran en el total de instructores.`,
        titles.length === 0 ? null : `Hoy no tienen instructor ${list.format(titles)}.`,
      ]
        .filter((part) => part !== null)
        .join(' '),
    csv: 'Descargar CSV',
    csvDone: 'El archivo del mes quedó en tus descargas.',
    csvFile: (month: string) => `regalias-${month.slice(0, 7)}.csv`,
    csvHeaders: {
      month: 'Mes',
      ivaPct: 'Tasa de IVA en %',
      isrPct: 'Tasa de retención de ISR en %',
      ivaWithholdingPct: 'Tasa de retención de IVA en %',
    },
  },
  taxes: {
    title: 'Tasas del reporte',
    short: 'El IVA y las retenciones',
    hint: 'Cada una va de 0 a 50, con hasta cuatro decimales, y vale desde el día 1 del mes que elijas. Cada venta usa la tasa del mes en que se cobró. Los meses que ya pasaron no cambian. Con el IVA en 0 la regalía se calcula sobre todo lo cobrado.',
    cashOnly: 'Solo cuenta el dinero que entró, sin créditos ni descuentos.',
    withholdingNote:
      'Las retenciones de ISR y de IVA las define el contador. Aquí solo informan y no cambian lo que le toca al instructor.',
    from: 'Valen desde',
    iva: 'IVA que ya trae el precio, en %',
    isrWithholding: 'Retención de ISR, en %',
    ivaWithholding: 'Retención de IVA, en %',
    save: 'Guardar tasas',
    saving: 'Guardando…',
    invalid: 'Escribe un número de 0 a 50, con hasta cuatro decimales.',
    confirmTitle: '¿Cambiar las tasas del reporte?',
    confirmBody: (month: string) =>
      `Valen para las ventas desde el 1 de ${month}. Los meses anteriores a ese no se mueven. Cambia la regalía y lo que ve cada instructor en Mis ventas.`,
    confirm: 'Sí, cambiar',
    saved: 'Las tasas quedaron guardadas.',
    same: 'Ese mes ya tenía esas tasas.',
    history: 'Cambios de tasas',
    since: (month: string | null) => (month === null ? 'Desde el inicio' : `Desde ${month}`),
    rates: (iva: number, isr: number, withheld: number) =>
      `IVA ${pct(iva)}, retención de ISR ${pct(isr)}, retención de IVA ${pct(withheld)}`,
    /** Las de hoy en corto, para el renglón que abre el cajón */
    ratesNow: (iva: number, isr: number, withheld: number) =>
      isr === 0 && withheld === 0
        ? `IVA ${pct(iva)}, sin retenciones`
        : `IVA ${pct(iva)}, retenciones de ISR ${pct(isr)} y de IVA ${pct(withheld)}`,
    savedBy: (who: string | null, date: string) =>
      who === null ? `Guardado el ${date}` : `Lo guardó ${who} el ${date}`,
  },
  ledger: {
    unavailable:
      'Los pagos a instructores llegan con la próxima actualización del servidor. En cuanto esté, aparecen aquí solos.',
    closedThrough: (month: string | null) =>
      month === null ? 'Todavía no hay ningún mes cerrado.' : `Último mes cerrado, ${month}.`,
    close: (month: string) => `Cerrar ${month}`,
    notYet: 'El mes del reporte todavía no termina. Se cierra cuando acabe.',
    alreadyClosed: 'El mes del reporte ya está cerrado.',
    inOrder: (month: string) => `Los meses se cierran en orden. Primero cierra ${month}.`,
    closeTitle: (month: string) => `¿Cerrar ${month}?`,
    closeBody:
      'Se guarda lo que le toca a cada instructor con las ventas hasta ese mes. Un mes cerrado ya no cambia. Una devolución, un contracargo, un pago con fecha de un mes cerrado o la venta de un curso sin instructor que recibió uno entra como ajuste en el cierre siguiente.',
    closeConfirm: 'Sí, cerrar',
    closing: 'Cerrando…',
    closed: (month: string) => `${month} quedó cerrado.`,
    balanceTitle: 'Saldo por instructor',
    empty: 'Todavía no hay nada que pagar. Aparece aquí al cerrar un mes con ventas.',
    colInstructor: 'Instructor',
    colOwed: 'Le toca',
    colPaid: 'Pagado',
    colPending: 'Pendiente',
    colActions: 'Acciones',
    noName: 'Instructor sin nombre',
    unassigned: (amount: string) =>
      `Hay ${amount} de cursos sin instructor en los meses cerrados. Se le pagan al instructor que reciba el curso, desde el cierre siguiente.`,
    payButton: 'Anotar pago',
    payFor: (name: string) => `Anotar un pago a ${name}`,
    upToDate: 'Al corriente',
    carried: 'Se descuenta del siguiente cierre',
    paidShare: (name: string, paid: string, owed: string) =>
      `A ${name} se le ha pagado ${paid} de ${owed}`,
    payTitle: (name: string) => `Anotar un pago a ${name}`,
    payBody: (pending: string) =>
      `Anota una transferencia que ya hiciste. Lo pendiente es ${pending} y el pago no puede pasar de ahí. Un pago anotado no se borra. Si te equivocas, se anula con su motivo.`,
    amount: 'Monto en pesos',
    amountInvalid:
      'Escribe un monto mayor a cero, con hasta dos decimales, que no pase de lo pendiente.',
    month: 'Mes cerrado que paga',
    paidOn: 'Fecha de la transferencia',
    paidOnInvalid: 'Elige una fecha de hoy o de antes.',
    reference: 'Referencia de la transferencia',
    referenceHint: 'La clave de rastreo o el folio que dio tu banco.',
    referenceRequired: 'Escribe la referencia de la transferencia.',
    receipt: 'Ruta del comprobante, opcional',
    receiptHint:
      'Dónde guardaste el comprobante, por ejemplo comprobantes/2027-01/transferencia.pdf. Aquí solo se guarda el texto.',
    payConfirm: 'Sí, anotar',
    paying: 'Anotando…',
    paid: 'El pago quedó anotado.',
    payoutsTitle: 'Pagos anotados',
    payoutsHint: 'Cada transferencia con su referencia. Aquí se anula la que esté mal',
    payoutsCount: (n: number) =>
      `${n.toLocaleString('es-MX')} ${n === 1 ? 'movimiento' : 'movimientos'}`,
    payoutsEmpty: 'Todavía no hay pagos anotados.',
    colPaidOn: 'Fecha',
    colMonth: 'Mes que paga',
    colAmount: 'Monto',
    colReference: 'Referencia',
    voided: 'Anulado',
    voids: (note: string) => `Anula un pago anterior. Motivo, ${note}`,
    receiptAt: (path: string) => `Comprobante en ${path}`,
    recordedBy: (who: string | null, date: string) =>
      who === null ? `Anotado el ${date}` : `Lo anotó ${who} el ${date}`,
    voidButton: 'Anular',
    voidFor: (name: string, amount: string) => `Anular el pago de ${amount} a ${name}`,
    voidTitle: '¿Anular este pago?',
    voidBody: (amount: string, name: string) =>
      `El pago de ${amount} a ${name} queda anulado con un renglón en negativo y lo pendiente vuelve a subir. El pago original no se borra.`,
    reason: 'Motivo',
    reasonHint: 'De 3 a 300 caracteres. Solo lo ve el equipo.',
    reasonRequired: 'Escribe el motivo, de 3 a 300 caracteres.',
    voidConfirm: 'Sí, anular',
    voiding: 'Anulando…',
    voidDone: 'El pago quedó anulado.',
  },
  /** La regalía de la plataforma en su cajón de Pagos. Los campos usan los textos de adminBoard.ts */
  platform: {
    title: 'Regalía de la plataforma',
    short: 'Lo que se retiene de cada venta',
    hint: 'Se calcula sobre lo vendido ya sin IVA, sin devoluciones ni comisiones de promotores.',
    unread: 'No se pudo leer',
    save: 'Guardar regalía',
    saving: 'Guardando…',
    unsaved: 'Tienes cambios sin guardar.',
    confirmTitle: '¿Cambiar la regalía de la plataforma?',
    confirmTotal: (total: number) => `En total se retiene ${pct(total)}.`,
    confirmNone: 'Ya no se retiene nada.',
    confirmBody: 'Cuenta para las ventas nuevas. Las que ya se hicieron conservan la que tenían.',
    confirmFirst:
      'Cuenta para las ventas nuevas. Si nunca se había guardado una regalía, esta cuenta también para todas las ventas anteriores.',
    confirm: 'Sí, cambiar',
    saved: 'La regalía de la plataforma quedó guardada.',
    same: 'La regalía ya era esa. No cambió nada.',
  },
  payouts: {
    title: 'Pagos',
    description:
      'Lo que te toca de cada mes cerrado, lo que ya se te pagó y lo que falta. El administrador cierra cada mes cuando termina y te paga por transferencia.',
    pending: (amount: string) => `Pendiente por pagarte, ${amount}.`,
    totals: (owed: string, paid: string) =>
      `En los meses cerrados te tocó ${owed} y ya se te pagó ${paid}.`,
    monthsLabel: 'Pagos por mes cerrado',
    colMonth: 'Mes cerrado',
    colOwed: 'Te toca',
    colAdjustments: 'Ajustes',
    colPaid: 'Pagado',
    adjustmentsNote:
      'Los ajustes son devoluciones, contracargos, ventas que llegaron después de cerrar un mes o ventas de un curso sin instructor que recibiste. Entran en el cierre siguiente y ya van sumados en Te toca.',
    payoutsLabel: 'Pagos recibidos',
    colPaidOn: 'Fecha',
    colAmount: 'Monto',
    colReference: 'Referencia',
    voids: 'Anulación de un pago anterior',
    noPayouts: 'Todavía no hay pagos.',
  },
  instructor: {
    balance: 'Te toca',
    /** El porcentaje de cada mes, junto a la regalía en pesos */
    royaltyPct: 'Porcentaje de regalía',
    royaltyPcts: (values: readonly number[]) =>
      values.length === 0 ? 'Sin definir' : list.format(values.map(pct)),
    royaltyNow: (value: number | null) =>
      value === null
        ? 'Hoy no hay un porcentaje de regalía definido.'
        : `Regalía de la plataforma vigente hoy, ${pct(value)} de la base de regalía.`,
    applied: (rates: readonly { iva: number; month: string | null }[]) =>
      `IVA que se aplica, ${list.format(rates.map((rate) => `${pct(rate.iva)} ${since(rate.month)}`))}.`,
    pending: 'Pendiente',
    notConfigured:
      'Falta que el administrador guarde la tasa de IVA. Mientras, lo que te toca sale como pendiente.',
    note: 'Te toca es lo cobrado sin IVA, menos las devoluciones y contracargos, las comisiones de promotores y la regalía de la plataforma. Solo cuenta el dinero que entró, sin créditos. Es la misma cuenta que ve el administrador. Los pagos se acuerdan con él.',
    withholding:
      'Si hay retenciones de impuestos, las define el contador y se ven al hacer el pago. No están restadas aquí.',
  },
} as const;
