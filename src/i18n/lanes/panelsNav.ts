// Las direcciones y las etiquetas del menú de los paneles de administrador y de instructor. Viven aparte de los textos
// (panels.ts) porque el menú y las rutas van en el JavaScript inicial y los textos de las pantallas no
export const panelsNav = {
  paths: {
    // D2. Panel de administrador de cursos. Solo en la construcción de pregrado
    courseAdmin: '/admin/cursos',
    courseAdminAccess: '/admin/cursos/accesos',
    courseAdminOrders: '/admin/cursos/compras',
    courseAdminRefunds: '/admin/cursos/devoluciones',
    courseAdminProducts: '/admin/cursos/productos',
    courseAdminInstructors: '/admin/cursos/instructores',
    courseAdminInvites: '/admin/cursos/invitaciones',
    courseAdminCommissions: '/admin/cursos/comisiones',
    courseAdminAlerts: '/admin/cursos/avisos',
    courseAdminReviews: '/admin/cursos/resenas',
    courseAdminCoupons: '/admin/cursos/cupones',
    courseAdminProfiles: '/admin/cursos/perfiles',
    courseAdminBlog: '/admin/cursos/blog',
    // Registro anticipado de los cursos próximos (docs/REGISTRO_ANTICIPADO.md). Su texto vive en lanes/waitlist.ts
    courseAdminWaitlist: '/admin/cursos/registro-anticipado',
    // D1. Panel de instructor. Solo en la construcción de pregrado
    instructor: '/instructor',
    instructorSubjects: '/instructor/materias',
    instructorStudents: '/instructor/alumnos',
    instructorSales: '/instructor/ventas',
    instructorBooking: '/instructor/citas',
    instructorProfile: '/instructor/perfil',
  },
  courseAdmin: {
    nav: 'Cursos',
    contentNav: 'Contenido',
  },
  instructor: {
    nav: 'Panel del instructor',
    tabs: {
      subjects: 'Mis materias',
      students: 'Mis alumnos',
      sales: 'Mis ventas',
      booking: 'Mi página de citas',
    },
  },
};
