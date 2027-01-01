// Las direcciones y las etiquetas del menú de los dos tableros, el de administración y el del instructor. Viven aparte
// de los textos (boards.ts y panels.ts) porque el menú y las rutas van en el JavaScript inicial y los textos no.
// Cada panel tiene su menú a la izquierda y cada apartado su propia dirección, debajo de la del panel. Inicio es la del
// panel, sin nada después. Lo que antes era un apartado y hoy es una pestaña va en la dirección como ?tab=
const admin = '/admin';
const instructor = '/instructor';

/** El nombre de la pestaña en la dirección. No cambia la ruta, así que el foco se queda en la pestaña al cambiar */
export const TAB_PARAM = 'tab';
const tabOf = (path: string, tab: string) => `${path}?${TAB_PARAM}=${tab}`;
const payments = tabOf(`${admin}/ventas`, 'pagos');

export const panelsNav = {
  paths: {
    admin,
    adminCourses: `${admin}/cursos`,
    adminApprovals: tabOf(`${admin}/cursos`, 'aprobar'),
    adminPeople: `${admin}/personas`,
    adminSales: `${admin}/ventas`,
    // Ventas abre en Por resolver. Sus otras listas van en ?ver= (SalesTabs) y los promotores en ?de= (PaymentsTab)
    adminOrders: `${admin}/ventas?ver=compras`,
    adminInvoices: `${admin}/ventas?ver=facturas`,
    adminAlerts: `${admin}/avisos`,
    adminCommissions: payments,
    adminPromoters: `${payments}&de=promotores`,
    adminSite: tabOf(`${admin}/ajustes`, 'sitio'),
    adminSettings: `${admin}/ajustes`,
    instructor,
    instructorCourses: `${instructor}/cursos`,
  },
  /**
   * El nombre de cada apartado en la dirección. No cambian, porque los enlaces guardados apuntan ahí. Los que hoy son una
   * pestaña de otro (panelMap.ts) siguen siendo una dirección que lleva a ella, con su estado y su búsqueda. Los de antes lo
   * llevaban después de #, y el marco de los paneles también los entiende
   */
  adminPanels: {
    courses: 'cursos',
    people: 'personas',
    community: 'comunidad',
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
  /** Las pestañas de cada apartado, en su orden. La primera es la que abre sin nada en la dirección */
  adminTabs: {
    courses: {
      prices: 'precios',
      approvals: 'aprobar',
      waitlist: 'proximos',
      coupons: 'cupones',
    },
    sales: { orders: 'compras', payments: 'pagos' },
    community: { support: 'seguimiento', reviews: 'resenas', alumni: 'exalumnos' },
    settings: {
      general: 'general',
      features: 'funciones',
      rules: 'reglas',
      log: 'bitacora',
      site: 'sitio',
    },
  },
  instructorTabs: {
    students: { list: 'lista', results: 'resultados', dates: 'fechas' },
    profile: { profile: 'publico', support: 'seguimiento', booking: 'citas' },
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
  '/admin/cursos/invitaciones': panelsNav.paths.adminPromoters,
  '/admin/cursos/comisiones': panelsNav.paths.adminPromoters,
  '/admin/cursos/avisos': `${admin}/avisos`,
  '/admin/cursos/resenas': tabOf(`${admin}/comunidad`, 'resenas'),
  '/admin/cursos/cupones': tabOf(`${admin}/cursos`, 'cupones'),
  '/admin/cursos/perfiles': `${admin}/personas`,
  '/admin/cursos/blog': `${admin}/blog`,
  '/admin/cursos/registro-anticipado': tabOf(`${admin}/cursos`, 'proximos'),
  '/admin/usuarios': `${admin}/personas`,
  '/admin/pagos': `${admin}/ventas`,
  '/admin/configuracion': `${admin}/ajustes`,
  '/admin/costos': admin,
  '/admin/mazos': admin,
  '/instructor/materias': `${instructor}/cursos`,
};
