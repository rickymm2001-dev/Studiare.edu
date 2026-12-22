// Las direcciones y las etiquetas del menú de los dos tableros, el de administración y el del instructor. Viven aparte
// de los textos (boards.ts y panels.ts) porque el menú y las rutas van en el JavaScript inicial y los textos no.
// Cada tablero es una sola pantalla. Sus paneles se nombran en la dirección después de #
const admin = '/admin';
const instructor = '/instructor';

export const panelsNav = {
  paths: {
    admin,
    adminCourses: `${admin}#cursos`,
    adminPeople: `${admin}#personas`,
    adminSales: `${admin}#ventas`,
    adminAlerts: `${admin}#avisos`,
    adminCommissions: `${admin}#comisiones`,
    adminSettings: `${admin}#ajustes`,
    instructor,
    instructorCourses: `${instructor}#cursos`,
  },
  /** El nombre de cada panel en la dirección. No cambian, porque los enlaces guardados apuntan ahí */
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
  /** Lo que se abre desde la derecha, sobre los paneles */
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

/** Las pantallas que había antes, cada una con el panel donde quedó lo suyo. Los enlaces guardados siguen sirviendo */
export const MOVED_PANELS: Readonly<Record<string, string>> = {
  '/admin/cursos': `${admin}#cursos`,
  '/admin/cursos/productos': `${admin}#cursos`,
  '/admin/cursos/instructores': `${admin}#cursos`,
  '/admin/cursos/accesos': `${admin}#personas`,
  '/admin/cursos/compras': `${admin}#ventas`,
  '/admin/cursos/devoluciones': `${admin}#ventas`,
  '/admin/cursos/invitaciones': `${admin}#comisiones`,
  '/admin/cursos/comisiones': `${admin}#comisiones`,
  '/admin/cursos/avisos': `${admin}#avisos`,
  '/admin/cursos/resenas': `${admin}#resenas`,
  '/admin/cursos/cupones': `${admin}#cupones`,
  '/admin/cursos/perfiles': `${admin}#personas`,
  '/admin/cursos/blog': `${admin}#blog`,
  '/admin/cursos/registro-anticipado': `${admin}#proximos`,
  '/admin/personas': `${admin}#personas`,
  '/admin/usuarios': `${admin}#personas`,
  '/admin/pagos': `${admin}#ventas`,
  '/admin/configuracion': `${admin}#ajustes`,
  '/admin/costos': admin,
  '/admin/mazos': admin,
  '/instructor/materias': `${instructor}#cursos`,
  '/instructor/alumnos': `${instructor}#alumnos`,
  '/instructor/ventas': `${instructor}#ventas`,
  '/instructor/citas': `${instructor}#citas`,
  '/instructor/perfil': `${instructor}#perfil`,
};
