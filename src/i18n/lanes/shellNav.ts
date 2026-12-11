// Textos del menú de pregrado en el marco de la app. Cursos y Estudio en el menú del alumno, el menú de
// Cuenta y la barra de quien todavía no entra. Español de México con trato de tú. Viven aquí y no en core.ts
// ni en content.ts para que el marco los importe sin tocar los textos de las pantallas.
export const shellNavText = {
  paths: {
    /** La ruta del catálogo público. La registra el carril de contenido */
    catalog: '/cursos',
    /** La pantalla del carrito. La registra el carril Dinero (commerce.ts) */
    cart: '/carrito',
  },
  nav: {
    catalog: 'Cursos',
    study: 'Estudio',
  },
  account: {
    /** Nombre del botón y título del menú de cuenta */
    title: 'Cuenta',
    /** Lo que lee el lector de pantalla en el botón de computadora */
    open: 'Abrir tu menú de cuenta',
    /** Etiqueta del bloque con el nombre del alumno */
    signedInAs: 'Sesión abierta',
  },
  // El contador del carrito en la barra superior. Solo lo que necesita el marco, el resto vive en lanes/cart.ts
  cart: {
    label: (count: number) => (count === 1 ? 'Carrito, 1 curso' : `Carrito, ${String(count)} cursos`),
  },
  guest: {
    label: 'Navegación del catálogo',
    signIn: 'Entrar',
    signUp: 'Crear cuenta',
  },
} as const;
