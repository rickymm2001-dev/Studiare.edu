// Textos de los dos tableros, Administración y Panel del instructor. El título de cada panel y la línea que dice qué se
// hace adentro. Las direcciones viven en panelsNav.ts, que va en el JavaScript inicial
import { panelsNav } from './panelsNav';

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export const boardsText = {
  admin: {
    title: panelsNav.admin.nav,
    description: 'Todo lo de la página en un solo lugar. Abre el panel que necesites.',
    panelsLabel: 'Paneles de administración',
    attentionLabel: 'Por atender',
    nothing: 'No hay nada pendiente por atender.',
    incomplete: 'No pudimos revisar todo lo pendiente.',
    checkAgain: 'Revisar otra vez',
    toSolve: (n: number) => `${String(n)} por resolver`,
    refunds: (n: number) => plural(n, 'devolución', 'devoluciones'),
    charges: (n: number) => plural(n, 'cobro por revisar', 'cobros por revisar'),
    invoices: (n: number) => plural(n, 'factura', 'facturas'),
    alerts: (n: number) => plural(n, 'aviso', 'avisos'),
    panels: {
      courses: { title: 'Cursos y precios', hint: 'Precio, instructor y contenido de cada curso' },
      people: { title: 'Personas', hint: 'Busca a alguien, cambia su rol o dale un curso' },
      sales: { title: 'Ventas', hint: 'Compras, devoluciones y facturas' },
      coupons: { title: 'Cupones', hint: 'Códigos de descuento' },
      commissions: {
        title: 'Promotores y comisiones',
        hint: 'Lo que ganó cada promotor y el pago de cada mes',
      },
      waitlist: { title: 'Cursos próximos', hint: 'Quién se registró para los que vienen' },
      reviews: { title: 'Reseñas', hint: 'Lo que escriben los alumnos de cada curso' },
      profiles: { title: 'Perfiles de instructores', hint: 'Cuáles se ven en la página' },
      blog: { title: 'Blog', hint: 'Escribe y publica artículos' },
      alerts: { title: 'Avisos', hint: 'Lo que la página detectó y conviene revisar' },
      settings: { title: 'Ajustes', hint: 'Quién puede crear cuenta y qué correos se mandan' },
    },
  },
  instructor: {
    title: panelsNav.instructor.nav,
    description: 'Tus cursos, tus alumnos y tus ventas en un solo lugar.',
    panelsLabel: 'Paneles del instructor',
    panels: {
      courses: { title: 'Mis cursos', hint: 'Sube clases, videos, archivos y cuestionarios' },
      students: { title: 'Mis alumnos', hint: 'Quién tiene acceso y cuánto ha avanzado' },
      sales: { title: 'Mis ventas', hint: 'Las compras de tus cursos' },
      booking: {
        title: 'Mi página de citas',
        hint: 'El enlace para que tus alumnos agenden contigo',
      },
      profile: { title: 'Mi perfil', hint: 'Lo que ven los alumnos de ti' },
    },
  },
} as const;
