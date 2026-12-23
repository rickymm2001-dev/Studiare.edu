// Textos de la regalía sin IVA. El reporte del mes en Ventas del administrador, su archivo para el contador, las tasas y
// las columnas nuevas de Mis ventas del instructor. Ninguna tasa vive aquí, llegan del servidor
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
    description:
      'De lo cobrado a lo que le toca a cada instructor, paso por paso. Es un reporte. El pago se hace por transferencia, fuera de la app.',
    month: 'Mes del reporte',
    instructor: 'Instructor',
    courses: 'Cursos',
    unassigned: 'Sin instructor asignado',
    instructorsTotal: 'Total de instructores',
    noName: 'Instructor sin nombre',
    total: 'Todo lo cobrado',
    empty: 'No hay ventas de cursos en este mes.',
    unavailable:
      'El reporte llega con la próxima actualización del servidor. En cuanto esté, aparece aquí solo.',
    applied: (iva: number, month: string | null) =>
      `IVA que se aplica en este mes, ${pct(iva)}, vigente ${since(month)}.`,
    how: (iva: number) =>
      iva === 0
        ? 'La tasa de IVA está en 0, así que no se separa nada y la regalía se calcula sobre todo lo cobrado.'
        : `Lo cobrado ya trae ${pct(iva)} de IVA y se separa antes de calcular la regalía. Solo cuenta el dinero que entró, sin créditos ni descuentos.`,
    notConfigured:
      'Pendiente de configurar. No hay ninguna tasa de IVA guardada, así que el reporte no se calcula ni se descarga. Guarda la tasa abajo y aparece.',
    withholdingNote:
      'Las retenciones de ISR y de IVA las define el contador. Aquí solo informan y no cambian lo que le toca al instructor.',
    unassignedMoney: (amount: string) =>
      `Hay ${amount} de cursos sin instructor asignado. No generan regalía, no le tocan a nadie todavía y no están en el total de instructores.`,
    unassignedCourses: (titles: readonly string[]) =>
      `Hoy no tienen instructor asignado ${list.format(titles)}.`,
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
    hint: 'Cada una va de 0 a 50, con hasta cuatro decimales, y vale desde el día 1 del mes que elijas. Cada venta usa la tasa del mes en que se cobró. Los meses que ya pasaron no cambian. Con el IVA en 0 la regalía se calcula sobre todo lo cobrado.',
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
    savedBy: (who: string | null, date: string) =>
      who === null ? `Guardado el ${date}` : `Lo guardó ${who} el ${date}`,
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
