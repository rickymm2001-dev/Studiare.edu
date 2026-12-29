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
    catalog: 'Tienda',
    study: 'Estudio',
    blog: 'Blog',
    help: 'Ayuda',
  },
  /** Mis cursos junta los cursos y las compras en dos pestañas */
  myCoursesTabs: {
    label: 'Mis cursos y mis compras',
    courses: 'Mis cursos',
    purchases: 'Mis compras',
  },
  account: {
    /** Nombre del botón y título del menú de cuenta */
    title: 'Cuenta',
    /** El botón que lleva el nombre a la vista */
    titleOf: (alias: string) => `Cuenta de ${alias}`,
    /** Lo que lee el lector de pantalla en el botón de computadora */
    open: 'Abrir tu menú de cuenta',
    /** Etiqueta del bloque con el nombre del alumno */
    signedInAs: 'Sesión abierta',
    /** Los textos legales, que en computadora se abren desde el perfil y ya no van al pie */
    legal: 'Textos legales',
  },
  // El menú lateral de computadora
  side: {
    collapse: 'Abatir el menú',
    expand: 'Abrir el menú',
    /** El botón de tema del menú. Dice a qué modo cambia */
    toDark: 'Modo oscuro',
    toLight: 'Modo claro',
  },
  // El contador del carrito en la barra superior. Solo lo que necesita el marco, el resto vive en lanes/cart.ts. Cuenta
  // productos, porque en el carrito hay cursos completos, unidades y clases sueltas
  cart: {
    label: (count: number) =>
      count === 1 ? 'Carrito, 1 producto' : `Carrito, ${String(count)} productos`,
  },
  // El pie de la app en pregrado (AppFooter) y los textos legales del perfil. Los nombres del aviso y de los términos son
  // los de legal.ts, que no viaja en el JavaScript inicial. AccountMenu.test.tsx revisa que sigan iguales
  footer: {
    label: 'Ayuda y textos legales',
    privacy: 'Aviso de privacidad',
    terms: 'Términos y condiciones',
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
