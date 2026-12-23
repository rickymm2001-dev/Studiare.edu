// Las direcciones y las etiquetas del menú de los dos tableros, el de administración y el del instructor. Viven aparte
// de los textos (boards.ts y panels.ts) porque el menú y las rutas van en el JavaScript inicial y los textos no.
// Cada panel tiene su menú a la izquierda y cada apartado su propia dirección, debajo de la del panel. Inicio es la del
// panel, sin nada después
const admin = '/admin';
const instructor = '/instructor';

export const panelsNav = {
  paths: {
    admin,
    adminCourses: `${admin}/cursos`,
    adminPeople: `${admin}/personas`,
    adminSales: `${admin}/ventas`,
    adminAlerts: `${admin}/avisos`,
    adminCommissions: `${admin}/comisiones`,
    adminSite: `${admin}/sitio`,
    adminSettings: `${admin}/ajustes`,
    instructor,
    instructorCourses: `${instructor}/cursos`,
  },
  /**
   * El nombre de cada apartado en la dirección. No cambian, porque los enlaces guardados apuntan ahí. Los de antes lo
   * llevaban después de #, y el marco de los paneles los sigue entendiendo
   */
  adminPanels: {
    courses: 'cursos',
    people: 'personas',
    sales: 'ventas',
    coupons: 'cupones',
    commissions: 'comisiones',
    waitlist: 'proximos',
    reviews: 'resenas',
    alumni: 'exalumnos',
    blog: 'blog',
    support: 'seguimiento',
    site: 'sitio',
    features: 'funciones',
    log: 'bitacora',
  },
  /** Los dos que antes se abrían desde la derecha */
  adminDrawers: { alerts: 'avisos', settings: 'ajustes' },
  instructorPanels: {
    courses: 'cursos',
    students: 'alumnos',
    dates: 'fechas',
    results: 'resultados',
    sales: 'ventas',
    booking: 'citas',
    support: 'seguimiento',
    profile: 'perfil',
  },
  admin: { nav: 'Administración' },
  instructor: { nav: 'Panel del instructor' },
} as const;

/** Las pantallas que había antes, cada una con el apartado donde quedó lo suyo. Los enlaces guardados siguen sirviendo */
export const MOVED_PANELS: Readonly<Record<string, string>> = {
  '/admin/cursos/productos': `${admin}/cursos`,
  '/admin/cursos/instructores': `${admin}/cursos`,
  '/admin/cursos/accesos': `${admin}/personas`,
  '/admin/cursos/compras': `${admin}/ventas`,
  '/admin/cursos/devoluciones': `${admin}/ventas`,
  '/admin/cursos/invitaciones': `${admin}/comisiones`,
  '/admin/cursos/comisiones': `${admin}/comisiones`,
  '/admin/cursos/avisos': `${admin}/avisos`,
  '/admin/cursos/resenas': `${admin}/resenas`,
  '/admin/cursos/cupones': `${admin}/cupones`,
  '/admin/cursos/perfiles': `${admin}/personas`,
  '/admin/cursos/blog': `${admin}/blog`,
  '/admin/cursos/registro-anticipado': `${admin}/proximos`,
  '/admin/usuarios': `${admin}/personas`,
  '/admin/pagos': `${admin}/ventas`,
  '/admin/configuracion': `${admin}/ajustes`,
  '/admin/costos': admin,
  '/admin/mazos': admin,
  '/instructor/materias': `${instructor}/cursos`,
};
