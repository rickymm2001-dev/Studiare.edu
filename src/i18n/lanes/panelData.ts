// Lo que los paneles dicen cuando la base ya trae el detalle de la gráfica de ventas y el estado de cada persona. Sin esas
// funciones nada de esto sale
const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString('es-MX')} ${n === 1 ? one : many}`;

export const panelDataText = {
  sales: {
    /** El punto de la gráfica con cuántas ventas lleva, como 16 de diciembre de 2026, 2 ventas */
    point: (name: string, sales: number) =>
      `${name}, ${sales === 0 ? 'sin ventas' : plural(sales, 'venta', 'ventas')}`,
    /** Un cobro por curso. Uno que se devolvió sigue contando, con ingreso cero, y se dice para que no parezca que falta dinero */
    total: (sales: number) =>
      `${plural(sales, 'venta', 'ventas')} en el periodo${sales === 0 ? '' : ', contando las que se devolvieron'}.`,
  },
  home: {
    /** Quien tiene hoy un curso abierto. En Personas, Activa habla de la cuenta y es otra cuenta */
    withAccess: 'Alumnos con acceso',
  },
  people: {
    column: 'Estado',
    /** active solo dice que no está suspendida y que no le falta su contraseña, no que entre seguido */
    state: {
      active: 'Activa',
      no_password: 'Sin contraseña',
      suspended: 'Suspendida',
    },
    /** El encabezado de una columna que de un alumno dice los que puede ver y de un instructor los que da */
    courses: 'Cursos',
    /** Antes de los cursos que da, para no confundirlos con los que puede ver */
    teaches: 'Imparte',
    /** Los filtros que solo se ofrecen si la base sabe filtrar por ellos */
    states: 'Todos los estados',
    stateFilter: {
      active: 'Activas',
      no_password: 'Sin contraseña',
      suspended: 'Suspendidas',
    },
    course: 'Curso',
    anyCourse: 'Todos los cursos',
    /** Hay filtros puestos y nadie los cumple. Sin filtros se sugiere revisar el correo */
    noneFiltered: 'Nadie cumple con estos filtros. Quítalos para buscar entre todas las personas.',
    more: (n: number) => `y ${n.toLocaleString('es-MX')} más`,
  },
} as const;
