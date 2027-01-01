// Textos del Calendario de pregrado con su mes, su agenda, Mis calendarios y Mi día. Español de México con trato de tú. Los
// importa solo esa pantalla, que se baja aparte, nunca el marco de la app
const count = (n: number, one: string, many: string): string =>
  `${n.toLocaleString('es-MX')} ${n === 1 ? one : many}`;

export const studentCalendarText = {
  view: {
    label: 'Cómo ver el calendario',
    month: 'Mes',
    agenda: 'Agenda',
  },
  agendaPrev: 'Cuatro semanas antes',
  agendaNext: 'Cuatro semanas después',
  more: 'Más opciones',
  helpItem: 'Cómo se lee el calendario',
  exportItem: 'Llevar a mi calendario (.ics)',
  close: 'Cerrar',
  /** Repasos y tarjetas nuevas juntos. Son previstas y no programadas, porque salen de una proyección */
  cardsScheduled: (n: number) => count(n, 'tarjeta prevista', 'tarjetas previstas'),
  moreMarks: (n: number) => `+${n.toLocaleString('es-MX')} más`,
  mini: {
    label: (month: string) => `Calendario chico de ${month}`,
    prev: 'Mes anterior en el calendario chico',
    next: 'Mes siguiente en el calendario chico',
  },
  calendars: {
    title: 'Mis calendarios',
    personal: 'Personales',
    onlyExams: 'Solo mis exámenes',
    hint: 'Cambia lo que ves en el mes y en la agenda. Mi día siempre trae todo.',
    /** Con la semana */
    hintWeek: 'Cambia lo que ves en el mes, la semana y la agenda. Mi día siempre trae todo.',
  },
  /** El renglón que avisa que el mes no trae todo, donde las casillas no están a la vista */
  filtered: {
    some: 'Tienes calendarios apagados.',
    onlyExams: 'Ves solo tus exámenes.',
    showAll: 'Ver todo',
  },
  /** Al pedir una fecha nueva con otra abierta para editar */
  finishEditing: 'Estás editando una fecha. Guárdala o cancela antes de agregar otra.',
  agenda: {
    label: 'Agenda de cuatro semanas',
    range: (from: string, to: string) => `${from} al ${to}`,
    today: (weekday: string) => `Hoy, ${weekday}`,
    empty: 'No hay nada en estas cuatro semanas.',
    emptyFiltered: 'No hay nada en estas cuatro semanas con los calendarios que tienes prendidos.',
  },
  day: {
    title: 'Mi día',
    today: (month: string) => `Hoy, ${month}`,
    add: (day: string) => `Agregar el ${day}`,
    andNew: (n: number) => `y ${count(n, 'tarjeta nueva', 'tarjetas nuevas')}`,
    /** Bajo la cifra de un día que todavía no llega */
    projected: 'Es una proyección. Cambia con lo que repases.',
  },
  next: {
    title: 'Lo que sigue',
    left: (days: number) =>
      days === 0 ? 'Es hoy' : days === 1 ? 'Falta 1 día' : `Faltan ${count(days, 'día', 'días')}`,
  },
  month: {
    scheduledIn: (month: string) => `en ${month}.`,
    none: (month: string) => `No hay tarjetas previstas en ${month}.`,
    busiest: (day: string, n: number) =>
      `El día más cargado es el ${day}, con ${n.toLocaleString('es-MX')}.`,
  },
  help: {
    items: {
      scheduled: 'Tarjetas previstas para ese día, entre repasos y nuevas',
      done: 'Tarjetas que ya repasaste ese día',
      exam: 'Un parcial, ordinario o extraordinario que anotaste',
      date: 'Otra fecha tuya. El color es el de su materia',
      dot: 'En pantallas angostas, un día con tarjetas o con algo que ya hiciste',
    },
    keyboard:
      'Con el teclado, las flechas cambian de día, Inicio y Fin van al lunes y al domingo, y Re Pág y Av Pág cambian de mes.',
  },
} as const;
