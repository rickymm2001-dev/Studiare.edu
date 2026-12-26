// Textos del menú de pregrado en el marco de la app. Cursos y Estudio en el menú del alumno, el menú de
// Cuenta y la barra de quien todavía no entra. Español de México con trato de tú. Viven aquí y no en core.ts
// ni en content.ts para que el marco los importe sin tocar los textos de las pantallas.
export const shellNavText = {
  paths: {
    /** La ruta del catálogo público. La registra el carril de contenido */
    catalog: '/cursos',
    /** La pantalla del carrito. La registra el carril Dinero (commerce.ts) */
    cart: '/carrito',
    /** El perfil público de un instructor cuelga de aquí (/instructores/:slug). Lo registra el carril de instructores */
    instructors: '/instructores',
    /** El historial de compras del alumno, en el menú de cuenta. Lo registra el carril Dinero (commerce.ts) */
    purchases: '/cuenta/compras',
    /** El blog público y sus entradas (/blog/:slug). Lo registra el carril del blog, solo con la bandera blog */
    blog: '/blog',
    /** La página de Ayuda, con las preguntas frecuentes y el contacto. La registra el carril Legal (legal.ts) */
    help: '/ayuda',
    /** La tarjeta de contacto de la página de Ayuda, que sabe si hay correo o WhatsApp configurados */
    helpContact: '/ayuda#contacto',
  },
  nav: {
    catalog: 'Cursos',
    study: 'Estudio',
    purchases: 'Mis compras',
    blog: 'Blog',
    help: 'Ayuda',
  },
  account: {
    /** Nombre del botón y título del menú de cuenta */
    title: 'Cuenta',
    /** Lo que lee el lector de pantalla en el botón de computadora */
    open: 'Abrir tu menú de cuenta',
    /** Etiqueta del bloque con el nombre del alumno */
    signedInAs: 'Sesión abierta',
  },
  // El menú lateral de computadora
  side: {
    collapse: 'Abatir el menú',
    expand: 'Abrir el menú',
  },
  // El contador del carrito en la barra superior. Solo lo que necesita el marco, el resto vive en lanes/cart.ts. Cuenta
  // productos, porque en el carrito hay cursos completos, unidades y clases sueltas
  cart: {
    label: (count: number) =>
      count === 1 ? 'Carrito, 1 producto' : `Carrito, ${String(count)} productos`,
  },
  // El pie de la app en pregrado (AppFooter). Los nombres del aviso y de los términos salen de legal.ts
  footer: {
    label: 'Ayuda y textos legales',
    refunds: 'Política de devoluciones',
    /** Lleva al contacto de la página de Ayuda */
    contact: 'Contacto',
  },
  guest: {
    label: 'Navegación del catálogo',
    signIn: 'Entrar',
    signUp: 'Crear cuenta',
  },
} as const;
