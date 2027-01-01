// Banderas de lanzamiento (plan del cambio V3, bloque B0, D-119). Sirven para esconder en producción
// lo que todavía es de la demostración y para prender por partes lo nuevo, sin borrar código. Cada
// bandera trae un valor por entorno (desarrollo, demo publicada y producción). El servidor puede
// cambiarlo en platform_settings, clave feature_flags, que el admin escribe y todos leen. Cada
// navegador guarda una copia en localStorage que se aplica al abrir la app, igual que los umbrales
// del admin (D-105). Quien llega por primera vez no tiene copia y ve los valores de producción, así que estos
// siguen a los del servidor. Esa copia la puede escribir cualquiera desde su navegador, así que una bandera
// con remoteEnable en false, como demoTools, en producción solo se puede apagar desde la copia, nunca
// prender. Sin dependencias de otros archivos de configuración para que cualquiera la lea.
import { z } from 'zod';
import { AUDIENCE, type Audience } from './audience.ts';

export const APP_ENVS = ['development', 'demo', 'production'] as const;
export type AppEnv = (typeof APP_ENVS)[number];

/**
 * En qué entorno corre la app. Se fija al construir con VITE_APP_ENV. Sin la variable, un build de
 * producción es la demo publicada (hoy GitHub Pages) y lo demás es desarrollo. Producción se declara
 * a propósito al publicar, para que ningún despliegue esconda la demo por accidente
 */
export function readAppEnv(env: Record<string, unknown> = import.meta.env): AppEnv {
  const raw = typeof env.VITE_APP_ENV === 'string' ? env.VITE_APP_ENV.trim() : '';
  if ((APP_ENVS as readonly string[]).includes(raw)) return raw as AppEnv;
  return env.PROD === true ? 'demo' : 'development';
}

export interface FlagDef {
  /** Para qué sirve, en una línea */
  description: string;
  defaults: Record<AppEnv, boolean>;
  /**
   * false si en producción el servidor o la copia del navegador solo pueden apagarla. Es para lo que
   * abre la demostración, que nadie debe prender escribiendo en localStorage. Sin el campo, la copia
   * manda en los dos sentidos, como en las banderas que se prenden desde platform_settings
   */
  remoteEnable?: boolean;
  /**
   * Si la trae, la bandera solo puede estar prendida en las construcciones de esa audiencia (4.8 del plan
   * de pregrado). En cualquier otra queda apagada sin importar el entorno ni la copia del servidor, porque
   * la audiencia se fija al construir y no es algo que se deba poder cambiar desde un navegador
   */
  audience?: Audience;
}

/** Las banderas que existen. Agregar una es agregar una entrada aquí y consultarla donde haga falta */
export const FEATURE_FLAGS = {
  // Pantalla Datos de demostración, su panel y el selector de base de demostración (5.4 del plan del cambio). En
  // producción se esconden
  demoTools: {
    description: 'Datos de demostración y su panel',
    defaults: { development: true, demo: true, production: false },
    // En producción no hay forma de llegar a los datos de demostración (B7). La copia solo la apaga
    remoteEnable: false,
  },
  // Aviso global Versión de demostración mientras la app usa el banco de demostración (4.1 del plan del cambio). Se
  // apaga cuando llega el banco real (B11)
  demoBank: {
    description: 'Aviso de versión de demostración',
    defaults: { development: true, demo: true, production: true },
    // El banco de muestra es del ENARM. En pregrado el aviso diría que las preguntas y los mazos son de muestra
    // cuando lo que se vende son clases reales (hallazgo de las pruebas e2e de H1)
    audience: 'enarm',
  },
  // Prueba gratis de 7 días con tarjeta (respuestas 18 y 20, B10). El servidor la hace cumplir con
  // la misma clave de feature_flags, porque trial_available da false para todos si está apagada, y
  // entonces create-checkout no abre ninguna prueba. En la app prende el texto Prueba 7 días gratis
  // en la portada y en los candados de Gratis, estos solo para quien todavía puede tenerla según
  // trialAvailable de my_plan. En producción se prende desde el servidor después de la corrida real
  // en modo prueba
  freeTrial: {
    description: 'Prueba gratis de 7 días',
    defaults: { development: true, demo: false, production: false },
  },
  // Pases de 1 mes o 1 año con OXXO y SPEI en la forma de pago (B10, 4.4). El servidor también la
  // hace cumplir y create-checkout responde not_configured si está apagada. Se prende cuando Stripe
  // tenga los dos métodos activados y pasen la corrida real
  cashPasses: {
    description: 'Pases con OXXO y SPEI',
    defaults: { development: true, demo: false, production: false },
  },
  // Suscripción y pago único con Mercado Pago en la forma de pago (respuesta 8, B10). El servidor
  // también la hace cumplir y create-checkout responde not_configured si está apagada. Se prende
  // con la cuenta de Mercado Pago y su función de avisos desplegada
  mercadoPago: {
    description: 'Pagos con Mercado Pago',
    defaults: { development: false, demo: false, production: false },
  },
  // Aviso de modo prueba en la forma de pago, para usar una tarjeta de prueba de la pasarela (B10). Se apaga al
  // pasar los pagos a modo real
  paymentsTestMode: {
    description: 'Aviso de pagos en modo prueba',
    defaults: { development: true, demo: true, production: true },
  },
  // Botón Continuar con Google en la bienvenida del ENARM (B9, respuesta 26) y en Entrar y Crear cuenta
  // de pregrado (/acceso/entrar y /acceso/registro). Apagado en desarrollo y en la demo, porque sin el proveedor de
  // Google configurado en Supabase el botón lleva a una página de error. Prendido en producción, igual que en
  // platform_settings, clave feature_flags, donde ya está prendido con el proveedor configurado, para que quien
  // llega por primera vez vea lo mismo que dice el servidor. Sirve a las dos audiencias
  googleSignIn: {
    description: 'Continuar con Google',
    defaults: { development: false, demo: false, production: true },
  },
  // Botón Continuar con Apple en Entrar y Crear cuenta de pregrado. Apagado en los tres entornos hasta que el
  // proveedor de Apple esté configurado en Supabase (Services ID, clave .p8 y su secreto, que caduca a los 6
  // meses), porque sin él el botón lleva a una página de error. Se prende desde platform_settings, clave
  // feature_flags, con el SQL de docs/SUPABASE.md. Es solo de cliente, el servidor no la consulta
  appleSignIn: {
    description: 'Continuar con Apple',
    defaults: { development: false, demo: false, production: false },
  },
  // Segundo factor obligatorio para médicos, admins y dueño (B9, respuesta 30). El servidor lee la
  // misma bandera en feature_flags.requireMfa y sin sesión aal2 no les da su rol en los permisos
  // por fila. Apagada en todos lados, igual que en el servidor sin la clave
  requireMfa: {
    description: 'Segundo factor obligatorio',
    defaults: { development: false, demo: false, production: false },
  },
  // Los alumnos estudian con el banco de la nube (B11, respuestas 56 y 68). La prende Ricardo en el
  // servidor cuando haya 300 preguntas aprobadas. La base la lee también con
  // bank_open_for_students, así una copia manipulada no abre el banco antes
  cloudBank: {
    description: 'Banco de la nube',
    defaults: { development: false, demo: false, production: false },
  },
  // Tarjeta de Inglés médico en Simular, la parte en inglés del examen completo y la tarjeta de
  // Inglés médico en Progreso (B13, respuesta 61). Prendida en desarrollo y en la demo, para verla
  // con los casos de prueba. Apagada en producción, porque sin casos publicados ni el mazo de
  // vocabulario solo diría Sin textos. Ricardo la prende desde platform_settings, clave
  // feature_flags, cuando haya casos y mazo. Apagada, el examen completo es solo en español
  medicalEnglish: {
    description: 'Inglés médico en Simular',
    defaults: { development: true, demo: true, production: false },
  },
  // El catálogo de mazos precargados sale de Supabase Storage, por submazo y para los planes de
  // pago (B11, 4.21 y 4.25 del plan del cambio). En la demo y en desarrollo siguen los mazos
  // empacados
  deckCatalogCloud: {
    description: 'Catálogo de mazos en la nube',
    defaults: { development: false, demo: false, production: true },
  },
  // Medición de uso con PostHog (B15, respuesta 78). Prendida en producción, pero sin la llave
  // VITE_POSTHOG_KEY y sin el permiso Medición de uso del alumno no sale ni un evento. Apagada en
  // desarrollo y en la demo, que nunca miden
  productAnalytics: {
    description: 'Medición de uso',
    defaults: { development: false, demo: false, production: true },
  },
  // Destino Sentry del reporte de errores del navegador (B15, respuesta 79). Prendida en
  // producción, pero sin VITE_SENTRY_DSN y sin el permiso de mejora con tus datos sin nombre no
  // sale ni un reporte. El destino Supabase de siempre no depende de esta bandera
  errorMonitoring: {
    description: 'Reporte de errores',
    defaults: { development: false, demo: false, production: true },
  },
  // Recorrido guiado de ocho pasos al entrar por primera vez y el botón Ver el recorrido en
  // Configuración (B15, respuesta 80). No usa ningún servicio de fuera
  guidedTour: {
    description: 'Recorrido guiado',
    defaults: { development: true, demo: true, production: true },
  },
  // Sección Recordatorios por correo en Ajustes del repaso (B15, respuesta 81). Prendida en
  // desarrollo para verla. En producción va prendida, igual que en el servidor, donde ya la prendieron con Resend y el
  // dominio funcionando. Quien manda los correos sigue siendo email_delivery del servidor
  emailReminders: {
    description: 'Recordatorios por correo',
    defaults: { development: true, demo: false, production: true },
  },
  // Botones de un toque de Apple Pay y Google Pay dentro de Suscripción, con Stripe.js cargado solo ahí
  // (B17, 6.6, comentario 19 y 4.29 del plan del cambio). Apagada en los tres entornos. Se prende en modo
  // prueba escribiendo platform_settings, clave feature_flags, con el SQL de docs/STRIPE.md (ninguna pantalla del
  // admin cambia banderas, el módulo del Banco solo cambia cloudBank), después de las pruebas en teléfonos reales
  // (W1 a W8). Es solo de cliente: create-checkout acepta ui wallet sin consultarla, porque solo cambia el modo de
  // la pantalla de pago y no concede nada nuevo (misma suscripción, mismo precio, misma prueba y mismo aviso de
  // Stripe). Por eso "apagada" no es una orden del servidor: quien prenda la copia de banderas de su propio
  // navegador puede cargar Stripe.js y abrir sesiones de ese modo. Sin la llave VITE_STRIPE_PUBLISHABLE_KEY la
  // sección no aparece aunque la bandera esté prendida, y la política de seguridad no abre Stripe. Apagada no se
  // pierde nada: el Checkout hospedado de Stripe sigue mostrando Apple Pay y Google Pay solo en los aparatos que
  // los tienen
  expressWallets: {
    description: 'Apple Pay y Google Pay',
    defaults: { development: false, demo: false, production: false },
  },
  // Todo lo propio del ENARM (D-152, 4.8 del plan de pregrado). El simulador y el examen, el banco y el área
  // del médico, el tutor por sesgos, Party y sus pantallas de administración. Solo existe en la construcción
  // con VITE_AUDIENCE=enarm. En la de pregrado queda escondido y el código se conserva
  enarmArea: {
    description: 'Áreas del ENARM',
    defaults: { development: true, demo: true, production: true },
    audience: 'enarm',
  },
  // Tienda y Mis cursos en el menú (C2). Solo existen en la construcción de pregrado. En la del ENARM el menú
  // queda exactamente como estaba
  courseArea: {
    description: 'Tienda y Mis cursos',
    defaults: { development: true, demo: true, production: true },
    audience: 'pregrado',
  },
  // Invita y gana créditos en la portada. Solo pregrado. Prendida en producción desde el 17 de diciembre de 2026, cuando
  // Ricardo abrió los créditos (E3, docs/CREDITOS.md). La misma llave en platform_settings es la que abre el saldo y el
  // pago, y basta apagarla ahí para cerrarlos
  referralRewards: {
    description: 'Créditos por invitar, en la portada',
    defaults: { development: true, demo: true, production: true },
    audience: 'pregrado',
  },
  // Invitar en el menú del alumno (E1). Solo existe en la construcción de pregrado. Sus referidos de Party, en la del
  // ENARM, siguen como estaban
  inviteArea: {
    description: 'Invitar con enlace personal',
    defaults: { development: true, demo: true, production: true },
    audience: 'pregrado',
  },
  // Reseñas de las materias en su ficha de la tienda y su lista en el panel del admin (G3). Solo pregrado. Apagada en
  // desarrollo y en la demo, y prendida en producción igual que en el servidor (platform_settings, clave feature_flags).
  // Apagada no se pinta nada ni se pide nada a la nube. La base la hace cumplir aparte, una reseña solo la guarda quien
  // tiene acceso vigente
  courseReviews: {
    description: 'Reseñas de las materias',
    defaults: { development: false, demo: false, production: true },
    audience: 'pregrado',
  },
  // Botón Agendar asesoría en Mis cursos (G3). Solo pregrado. Apagada en los tres entornos y sin pedir nada a la nube.
  // Aun prendida, el botón solo sale si la base devuelve una página de citas, que solo da con acceso vigente
  courseBooking: {
    description: 'Agendar asesoría',
    defaults: { development: false, demo: false, production: false },
    audience: 'pregrado',
  },
  // Seguimiento del instructor por WhatsApp y sesión semanal en Google Meet, con grupos de estudio (migración
  // 20270116000001_course_support.sql). Solo pregrado. Prendida en los tres entornos. En producción, igual que en el
  // servidor, con la migración ya aplicada. Aun prendida, nada se ve en un curso hasta que el instructor o el admin
  // prenden su seguimiento, y el número y los enlaces solo los da la base a quien compró. Se apaga desde
  // platform_settings, clave feature_flags
  courseSupport: {
    description: 'Seguimiento por WhatsApp y Meet',
    defaults: { development: true, demo: true, production: true },
    audience: 'pregrado',
  },
  // Planes Pro, Max y Ultra por suscripción (B3, claves internas plus, premium y pro). Solo existen en la construcción de pregrado y nacen apagados en
  // los tres entornos. Con la bandera apagada la tienda y Mis cursos no pintan ni piden nada de planes. El servidor
  // la hace cumplir con la misma clave en platform_settings, feature_flags.coursePlans, porque create-plan-checkout
  // no abre ninguna suscripción si está apagada allá. Se prende en modo prueba con el SQL de docs/SUSCRIPCIONES.md
  coursePlans: {
    description: 'Planes Pro, Max y Ultra',
    defaults: { development: false, demo: false, production: false },
    audience: 'pregrado',
  },
  // Carrito con varios cursos y cupones (docs/CARRITO_Y_CUPONES.md). Solo pregrado. Apagada en desarrollo y en la demo, y
  // prendida en producción igual que en el servidor (platform_settings, clave feature_flags). Prendida, /cursos es la tienda
  // nueva con la ficha de cada curso. Apagada la ficha del curso solo ofrece la compra directa y la ruta /carrito lleva al
  // catálogo. El servidor tiene sus funciones aparte (quote_course_cart y create-cart-checkout). Un buscador nunca tiene la
  // copia de banderas, así que lo que indexa sale de este valor de producción
  courseCart: {
    description: 'Carrito y cupones',
    defaults: { development: false, demo: false, production: true },
    audience: 'pregrado',
  },
  // Cobro de cursos con Mercado Pago (Checkout Pro). Solo pregrado. Apagada en desarrollo y en la demo, y prendida en
  // producción igual que en el servidor. Prendida, el carrito y la
  // compra de un solo curso ofrecen solo Mercado Pago, y ahí el alumno elige tarjeta, OXXO, SPEI o saldo. La compra de un
  // solo curso pasa entonces por create-cart-checkout con ese único curso. Apagada todo sigue con Stripe como antes. El
  // servidor la hace cumplir con la misma clave (billing_flag('courseMercadoPago')) y create-cart-checkout responde
  // not_configured si allá está apagada. Se apaga desde platform_settings, clave feature_flags
  courseMercadoPago: {
    description: 'Cobro de cursos con Mercado Pago',
    defaults: { development: false, demo: false, production: true },
    audience: 'pregrado',
  },
  // Apple Pay y Google Pay en la compra de cursos (17 de diciembre de 2026). Solo pregrado. Apagada en desarrollo y en la
  // demo, y prendida en producción igual que en el servidor.
  // Checkout Pro de Mercado Pago no los ofrece en México, y la página de pago de Stripe sí, en los aparatos que los
  // tienen, con la misma sesión de tarjeta de siempre. Prendida junto con courseMercadoPago, el carrito y la compra de un
  // solo curso ofrecen Mercado Pago (elegido de entrada), Apple Pay y Google Pay, un botón cada uno. Las dos billeteras
  // cobran con los botones de Stripe en la misma página, que necesitan la llave publicable, o en la página de pago de
  // Stripe si courseStripeHosted está prendida. Es solo de cliente:
  // create-cart-checkout ya acepta card junto a mercadopago y no concede nada nuevo
  courseWallets: {
    description: 'Apple Pay y Google Pay en la compra de cursos',
    defaults: { development: false, demo: false, production: true },
    audience: 'pregrado',
  },
  // La página de pago de Stripe para cursos, con tarjeta, OXXO y SPEI. Solo pregrado. Apagada en desarrollo y en la demo, y
  // prendida en producción igual que en el servidor (platform_settings, clave feature_flags). Apagada, esas entradas no salen
  // en el carrito ni en la compra de un solo curso. El servidor lo hace cumplir aparte con el ajuste COURSE_STRIPE_HOSTED de
  // las funciones, que nace cerrado. Para ofrecerla hacen falta los dos. Prendida junto con courseMercadoPago y
  // courseWallets no suma opciones: Apple Pay y Google Pay llevan a esa página, que muestra la billetera del aparato
  courseStripeHosted: {
    description: 'Página de pago de Stripe para cursos',
    defaults: { development: false, demo: false, production: true },
    audience: 'pregrado',
  },
  // Perfil público del instructor (etapa 4 del replanteo). Solo pregrado. Apagada en desarrollo y en la demo, y prendida en
  // producción igual que en el servidor. Apagada no sale la pestaña Instructor de la ficha, ni la página
  // /instructores/:slug, ni las pestañas de edición y de revisión de los paneles, y no se pide nada a la nube. La portada
  // ya no monta su sección Instructores, así que ahí no cambia nada. La base tiene sus funciones aparte (migración
  // 20270103000005)
  instructorProfiles: {
    description: 'Perfil público del instructor',
    defaults: { development: false, demo: false, production: true },
    audience: 'pregrado',
  },
  // Pestaña Transcripción de la clase y su apartado en el editor del instructor (docs/TRANSCRIPCION.md). Solo pregrado.
  // Apagada en los tres entornos. La sirve lesson_transcript con la regla de acceso del video (migración 20270106000001)
  lessonTranscript: {
    description: 'Transcripción de la clase',
    defaults: { development: false, demo: false, production: false },
    audience: 'pregrado',
  },
  // Simulador de parcial cronometrado con las preguntas del instructor (docs/SIMULADOR_DE_PARCIAL.md). Solo pregrado. Apagada
  // en los tres entornos. Apagada no sale la pestaña Simulador de Estudio ni el botón de Mis cursos, /simulador lleva a
  // Estudio y no se pide nada a la nube. La base tiene sus funciones aparte (migración 20270104000001)
  partialExam: {
    description: 'Simulador de parcial',
    defaults: { development: false, demo: false, production: false },
    audience: 'pregrado',
  },
  // Blog público con su editor en el panel de cursos del admin (docs/BLOG.md). Solo pregrado. Apagada en los tres entornos.
  // Apagada no sale Blog en el menú ni en la barra del visitante, /blog lleva a la portada, la pestaña Blog del panel no
  // sale y no se pide nada a la nube. La base tiene sus funciones aparte (migración 20270105000001)
  blog: {
    description: 'Blog público y su editor',
    defaults: { development: false, demo: false, production: false },
    audience: 'pregrado',
  },
  // Registro anticipado de los cursos próximos (Investigación). Apagado en desarrollo y en la demo, y prendido en producción
  // igual que en el servidor. Solo existe en pregrado.
  // La que manda es la del servidor, platform_settings feature_flags.courseWaitlist, porque public_upcoming_courses no devuelve
  // cursos y join_course_waitlist rechaza el alta con ella apagada. Esta entrada solo deja que el servidor la guarde y la
  // pantalla de ajustes la conozca. No esconde ni muestra las tarjetas, que salen de lo que contesta el servidor
  // (docs/REGISTRO_ANTICIPADO.md)
  courseWaitlist: {
    description: 'Registro a cursos próximos',
    defaults: { development: false, demo: false, production: true },
    audience: 'pregrado',
  },
  // Encuesta de exalumnos (/resena), su panel en Administración y la sección en la ficha de cada curso
  // (docs/RESENAS_EXALUMNOS.md). Solo pregrado. Apagada en desarrollo y en la demo, y prendida en producción igual que en
  // el servidor. La que manda es la del servidor, porque
  // alumni_survey_options, submit_alumni_review y public_alumni_reviews no dan nada con ella apagada (migración
  // 20270113000001). El prototipo de las vistas previas no la necesita
  alumniReviews: {
    description: 'Encuesta y reseñas de exalumnos',
    defaults: { development: false, demo: false, production: true },
    audience: 'pregrado',
  },
  // Cambiar el correo de la cuenta desde Configuración (/acceso/cambiar-correo). Solo pregrado. Apagada en los tres
  // entornos y se queda así hasta resolver lo que en el servidor depende del correo. El cliente de Stripe conserva el
  // correo viejo, signup_invitations se busca por correo, la lápida de atribución se calcula con el correo del día de
  // la baja y falta la plantilla en español del correo de confirmación. Apagada no sale el enlace y la pantalla dice
  // que todavía no está disponible
  accountEmailChange: {
    description: 'Cambiar el correo de la cuenta',
    defaults: { development: false, demo: false, production: false },
    audience: 'pregrado',
  },
  // Tarjetas desde los archivos del alumno, PDF, Word, presentaciones o texto (docs/TARJETAS_DESDE_ARCHIVOS.md). Solo
  // pregrado. Apagada en los tres entornos. Apagada no sale la pestaña de Estudio y su dirección lleva a Repasar. El
  // archivo se lee en el navegador. Con IA solo viaja el texto de los pasajes elegidos, por el proxy de siempre
  fileCards: {
    description: 'Tarjetas desde tus archivos',
    defaults: { development: false, demo: false, production: false },
    audience: 'pregrado',
  },
  // Repasar y Mazos en una sola pantalla (rediseño de interiores). Apagada, Repasar muestra la pantalla de siempre
  // (router.tsx). Es solo de la app, el servidor no la lee
  studyHub: {
    description: 'Repasar y Mazos en una sola pantalla',
    defaults: { development: false, demo: false, production: false },
    audience: 'pregrado',
  },
  // Los eventos de repaso de la versión 2. Prende deshacer la última calificación y, si studyHub también está prendida, el
  // estado de los mazos. Es solo de la app, el servidor no la lee. Antes de prenderla hacen falta cuatro cosas
  // 1. Aplicar 20270215000006_review_events_v2.sql
  // 2. Que useUserEvents.ts y dueSnapshot.ts ya quiten lo deshecho, y que Inicio y Progreso ya respeten el estado de los
  //    mazos. Si no, Repasar dice una cosa y las demás pantallas y el correo de recordatorio dicen otra
  // 3. Que recordEvent guarde los eventos de la versión 2 que bajan de la nube aunque la bandera esté apagada. Una página
  //    sin eso deja de sincronizar en cuanto otro dispositivo los usa
  // 4. Que lo del punto 3 lleve por lo menos unos días publicado, junto con la pausa de la bajada que tienen las páginas de
  //    la versión 1, para que casi nadie siga en una de antes
  reviewEventsV2: {
    description: 'Deshacer al repasar y estado de los mazos',
    defaults: { development: false, demo: false, production: false },
    audience: 'pregrado',
  },
  // Las etiquetas de sesgo del resultado del simulador de parcial
  examBiasTags: {
    description: 'Etiquetas de sesgo en el resultado del simulador',
    defaults: { development: false, demo: false, production: false },
    audience: 'pregrado',
  },
  // Fechas importantes del alumno en el Calendario, que su instructor ve con su nombre completo salvo las privadas
  // (docs/cierre/partes/calendario.md). Solo pregrado. Apagada en los tres entornos. Es solo de la app, el servidor no
  // la lee. Se prende después de aplicar 20270205000001_student_dates.sql y de publicar el aviso de privacidad nuevo
  studentDates: {
    description: 'Fechas importantes del alumno',
    defaults: { development: false, demo: false, production: false },
    audience: 'pregrado',
  },
  // Sección Instructores de la portada de pregrado. Prendida en los tres entornos. En producción, igual que en el
  // servidor. Es solo de cliente y no abre nada en el servidor. Hoy prenderla o apagarla no cambia nada, porque la
  // portada ya no monta su componente (src/features/landing/InstructorsSection.tsx)
  landingInstructors: {
    description: 'Instructores en la portada',
    defaults: { development: true, demo: true, production: true },
    audience: 'pregrado',
  },
  // Eliminar cursos. El instructor lo solicita, el administrador lo autoriza o lo hace directo, y se puede restaurar.
  // Prendida en los tres entornos. En producción, igual que en el servidor, con 20270208000001_course_deletion.sql ya
  // aplicada. Apagada no sale ningún botón ni se pide nada a la nube. Es solo de la app, y lo ya eliminado sigue fuera
  // de la venta aunque se apague
  courseDeletion: {
    description: 'Eliminar cursos',
    defaults: { development: true, demo: true, production: true },
    audience: 'pregrado',
  },
} as const satisfies Record<string, FlagDef>;

export type FeatureFlag = keyof typeof FEATURE_FLAGS;
export const FEATURE_FLAG_NAMES = Object.keys(FEATURE_FLAGS) as FeatureFlag[];

export const FLAGS_KEY = 'enarm.feature-flags.v1';

/**
 * Lo que se guarda en el servidor y en el navegador. Cada bandera conocida, true o false. Una bandera
 * que este build no conoce se ignora, así un servidor más nuevo no rompe una app vieja. Un valor que
 * no es booleano invalida todo el objeto
 */
export const StoredFlagsSchema = z.object(
  Object.fromEntries(FEATURE_FLAG_NAMES.map((name) => [name, z.boolean().optional()])) as Record<
    FeatureFlag,
    z.ZodOptional<z.ZodBoolean>
  >,
);
export type StoredFlags = z.infer<typeof StoredFlagsSchema>;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // El navegador puede negar el acceso, por ejemplo en una ventana privada
    return null;
  }
}

/**
 * Las banderas que en pregrado se aplican sin recargar, porque la única pieza que las lee se vuelve a pintar
 * cuando llega la copia del servidor (ProviderButtons). Si solo cambiaron estas, no se pide recargar (D-154).
 * En la construcción del ENARM la bienvenida lee googleSignIn al abrir, así que ahí sí se pide
 */
export const RELOAD_FREE_FLAGS: readonly FeatureFlag[] = ['googleSignIn', 'appleSignIn'];

/** Los nombres de las banderas cuyo valor guardado difiere entre dos copias */
export function changedFlagNames(a: StoredFlags | null, b: StoredFlags | null): FeatureFlag[] {
  return FEATURE_FLAG_NAMES.filter((name) => (a?.[name] ?? null) !== (b?.[name] ?? null));
}

/**
 * Las banderas que la app ve distinto con una copia que con la otra. A diferencia de changedFlagNames compara el valor
 * que se usa, con el del entorno donde la copia no dice nada. Así la primera copia del servidor, si coincide con los
 * valores de producción, no cambia nada en pantalla
 */
export function changedEffectiveFlags(
  a: StoredFlags | null,
  b: StoredFlags | null,
  options: { appEnv?: AppEnv; audience?: Audience } = {},
): FeatureFlag[] {
  return FEATURE_FLAG_NAMES.filter(
    (name) =>
      isFeatureEnabled(name, { ...options, stored: a }) !==
      isFeatureEnabled(name, { ...options, stored: b }),
  );
}

/** Las banderas copiadas del servidor a este navegador. null si no hay copia o no se puede leer */
export function readStoredFlags(): StoredFlags | null {
  try {
    const raw = storage()?.getItem(FLAGS_KEY);
    if (!raw) return null;
    const parsed = StoredFlagsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Guarda la copia. null la borra y deja los valores del entorno. Devuelve si pudo guardar */
export function writeStoredFlags(value: StoredFlags | null): boolean {
  try {
    const target = storage();
    if (!target) return false;
    if (value === null) target.removeItem(FLAGS_KEY);
    else target.setItem(FLAGS_KEY, JSON.stringify(StoredFlagsSchema.parse(value)));
    return true;
  } catch {
    return false;
  }
}

/**
 * El valor de una bandera. Lo que dice el servidor (la copia guardada) manda sobre el del entorno,
 * salvo en producción con remoteEnable en false, donde la copia solo puede apagarla
 */
export function resolveFlag(
  flag: FlagDef,
  appEnv: AppEnv,
  stored: boolean | undefined,
  audience: Audience = AUDIENCE,
): boolean {
  if (flag.audience !== undefined && flag.audience !== audience) return false;
  const fallback = flag.defaults[appEnv];
  if (typeof stored !== 'boolean') return fallback;
  if (appEnv === 'production' && flag.remoteEnable === false) return fallback && stored;
  return stored;
}

/**
 * Si la bandera está prendida. Lo que dice el servidor (la copia guardada) manda. Sin eso, el valor
 * del entorno. Las pruebas pasan el entorno y la copia a mano
 */
export function isFeatureEnabled(
  name: FeatureFlag,
  options: { appEnv?: AppEnv; stored?: StoredFlags | null; audience?: Audience } = {},
): boolean {
  const stored = options.stored === undefined ? readStoredFlags() : options.stored;
  return resolveFlag(
    FEATURE_FLAGS[name],
    options.appEnv ?? readAppEnv(),
    stored?.[name],
    options.audience ?? AUDIENCE,
  );
}
