// Las direcciones del carril Dinero. Viven aparte de los textos (commerce.ts) porque las rutas van en el JavaScript
// inicial y los textos no
export const commercePaths = {
  // Adonde Stripe devuelve al alumno. Debe ser igual a COURSE_RESULT_PATH de las funciones
  purchaseResult: '/compra/resultado',
  // Solo en desarrollo y pruebas. Muestra la compra con datos de demostración
  purchaseDemo: '/compra-demostracion',
  // B2. Devoluciones de cursos, solo para el equipo de administración
  adminRefunds: '/admin/devoluciones',
} as const;
