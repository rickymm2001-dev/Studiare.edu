// Textos de la parte de arriba de Administración (lámina 2 de Ricardo). La gráfica de ventas, las ventas por instructor, la
// tarjeta de Avisos, y los apartados de Avisos y de Configuración
const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export const adminBoardText = {
  sales: {
    title: 'Ventas',
    ranges: 'Periodo de la gráfica',
    rangeNames: {
      '1D': 'Hoy',
      '5D': 'Últimos 5 días',
      '1M': 'Último mes',
      '6M': 'Últimos 6 meses',
      YTD: 'Desde el 1 de enero',
      '1A': 'Último año',
      '5A': 'Últimos 5 años',
      MAX: 'Desde el principio',
    },
    /** Lo que se lee bajo el título. La flecha y el color dicen si subió, y el texto también */
    change: (arrow: string, pct: string, amount: string) => `${arrow} ${pct} (${amount} MXN)`,
    changeLabel: (up: boolean, pct: string, amount: string) =>
      `${up ? 'Subió' : 'Bajó'} ${pct} contra el periodo anterior, ${amount} MXN`,
    /** Sin ventas antes no hay con qué sacar un porcentaje */
    fromZero: (amount: string) => `↑ ${amount} MXN`,
    fromZeroLabel: (amount: string) =>
      `${amount} MXN más que el periodo anterior, que no tuvo ventas`,
    same: 'Igual que el periodo anterior',
    total: (amount: string) => `${amount} en total`,
    income: 'Ventas',
    students: 'Alumnos',
    incomeAxis: 'Ingreso por ventas',
    studentsAxis: 'Número de alumnos',
    studentsValue: (n: number) => plural(n, 'alumno', 'alumnos'),
    caption: (range: string) => `Ventas y alumnos. ${range}`,
    hint: 'Con las flechas del teclado recorres cada punto.',
    empty: 'No hay ventas en este periodo.',
    loading: 'Cargando las ventas…',
  },
  byInstructor: {
    title: 'Ventas por instructor',
    toReview: (n: number) => plural(n, 'clase por aprobar', 'clases por aprobar'),
    period: (range: string) => `${range}, igual que la gráfica`,
    open: 'Abrir Ventas por instructor',
    close: 'Cerrar Ventas por instructor',
    columns: {
      instructor: 'Instructor',
      students: 'Alumnos',
      promoter: '% Promotor',
      refunds: 'Devoluciones',
      royalty: 'Regalía',
      balance: 'Balance',
    },
    /** En el teléfono las tres primeras columnas van en un renglón bajo el nombre, para que el balance quepa */
    short: (students: number, promoter: string, refunds: string) =>
      `${plural(students, 'alumno', 'alumnos')}, ${promoter} por promotor, ${refunds} en devoluciones`,
    noInstructor: 'Sin instructor asignado',
    noName: 'Instructor sin nombre',
    empty: 'No hay ventas en este periodo.',
    note: 'La regalía es lo que se queda la plataforma. El balance es lo que cobra el instructor, lo vendido sin IVA menos devoluciones, comisiones de promotores y regalía. No descuenta lo que ya le pagaste. Lo de los cursos sin instructor asignado no se le paga a nadie. La cuenta paso por paso está en Ventas, en Regalías del mes.',
    split: (parts: readonly string[]) => `Regalía del periodo, ${parts.join(' y ')}.`,
    noRoyalty: 'No hay regalía capturada. Se pone en Configuración.',
  },
  alerts: {
    title: 'Avisos',
    toReview: (n: number) => `${String(n)} por revisar`,
    none: 'Nada por revisar',
    hint: 'Pagos, cuentas y comisiones que el sistema pide revisar',
    openAll: 'Ver los avisos',
    more: (n: number) => `Ver ${n === 1 ? 'el otro aviso' : `los otros ${String(n)} avisos`}`,
    fix: {
      sales: 'Ir a la compra',
      person: 'Ir a su cuenta',
      commissions: 'Ir a comisiones',
    },
  },
  royalty: {
    title: 'Regalía de la plataforma',
    hint: 'Lo que se retiene a cada instructor sobre sus ventas, ya sin IVA, sin devoluciones ni comisiones de promotores, y entre quiénes se reparte. Un cambio cuenta para ventas nuevas.',
    name: 'Para quién',
    nameOf: (n: number) => `Para quién, parte ${String(n)}`,
    pct: 'Por ciento',
    pctOf: (n: number) => `Por ciento de la parte ${String(n)}`,
    add: 'Agregar parte',
    remove: (name: string) => `Quitar la parte de ${name}`,
    total: (pct: number) => `En total ${pct.toLocaleString('es-MX')} %`,
    none: 'No se retiene nada',
    unread:
      'No pudimos leer la regalía. Entra a otro apartado y regresa a Configuración para intentar otra vez.',
    errors: {
      label: 'Escribe para quién es cada parte de la regalía.',
      pct: 'Cada parte de la regalía lleva un número mayor a 0, con hasta dos decimales.',
      repeated: 'Hay dos partes de la regalía con el mismo nombre.',
      total: 'Las partes de la regalía tienen que sumar menos de 100.',
    },
  },
  settings: {
    title: 'Configuración',
    hint: 'Quién puede crear cuenta, los correos automáticos, la regalía y el aviso para todos',
    save: 'Guardar cambios',
    saving: 'Guardando…',
    saved: 'Los cambios quedaron guardados.',
    nothingToSave: 'Sin cambios por guardar',
    pending: (n: number) => `${plural(n, 'cambio', 'cambios')} sin guardar`,
    failed:
      'No se pudo guardar. Revisa tu conexión y que tu cuenta de administrador tenga su segundo factor, y vuelve a intentar.',
    willOpen: 'Al guardar, el registro se abre y cualquiera podrá crear su cuenta.',
    willClose: 'Al guardar, el registro se cierra. Solo crearán cuenta los correos que invites.',
    leaveTitle: 'Tienes cambios sin guardar',
    leaveBody: 'Si sales de Administración ahora, se pierden.',
    leave: 'Salir sin guardar',
    stay: 'Seguir aquí',
  },
} as const;
