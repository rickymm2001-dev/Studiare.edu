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
    /**
     * Invitar y el enlace que se comparte. El token es aleatorio y no es dato personal. Viven aquí y no en referrals.ts
     * porque el menú y las rutas van en el JavaScript inicial, y los textos de invitar no
     */
    invite: '/invitar',
    inviteLanding: '/i/:token',
    /** La sesión de repaso y el editor de tarjeta, en el marco de enfoque. Los registra el carril de contenido */
    reviewSession: '/repasar/sesion',
    cardEditor: '/repasar/tarjeta',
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
    /** El renglón de Invitar cuando da créditos (referralRewards) */
    inviteRewards: 'Invitar y ganar créditos',
    /** Vuelve a mostrar el recorrido guiado */
    tour: 'Ver el recorrido',
    /** Los textos legales, que en computadora se abren desde el perfil y ya no van al pie */
    legal: 'Textos legales',
  },
  // El menú lateral de computadora
  side: {
    collapse: 'Abatir el menú',
    expand: 'Abrir el menú',
    /** La entrada para invitar, al pie. La primera va solo si invitar da créditos (referralRewards) */
    inviteRewards: 'Invita y gana créditos',
    invite: 'Invitar',
  },
  // El marco de enfoque, sin menú, con una flecha para salir
  focus: {
    backTo: (place: string) => `Volver a ${place}`,
    exam: 'Simulador',
    lesson: 'la clase',
  },
  // El buscador de la barra del título
  search: {
    open: 'Buscar',
    title: 'Buscar en Studiare',
    placeholder: 'Escribe a dónde quieres ir',
    /** Atajo de teclado que lo abre */
    key: '/',
    close: 'Cerrar el buscador',
    cards: (query: string) => `Buscar «${query}» en tus tarjetas`,
    /** Los títulos de la lista. Las secciones del menú, lo que está dentro de ellas y los apartados de los paneles */
    groups: { menu: 'Secciones', shortcuts: 'Atajos', panels: 'Paneles' },
    cart: 'Tu carrito',
    decks: 'Tus mazos',
    cardSearch: 'Buscar tarjetas',
    purchases: 'Mis compras',
    outlines: 'Tus apuntes',
    exam: 'Simulador de parcial',
    count: (count: number) => (count === 1 ? '1 resultado' : `${String(count)} resultados`),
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
