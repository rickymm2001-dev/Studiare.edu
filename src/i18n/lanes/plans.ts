// Textos de los planes por suscripción (B3). Español de México con trato de tú. Aquí no hay precios, salen de la base
//
// MAPA DE NOMBRES (acordado con Ricardo el 10 de diciembre de 2026). Las claves internas NO cambian, solo lo que ve
// el alumno. Es la única explicación en el código, las demás pantallas (panels.ts, legalDocs.ts) la repiten por texto
//   clave interna 'plus'    -> se muestra «Pro»   (herramientas de estudio)
//   clave interna 'premium' -> se muestra «Max»   (herramientas, IA y simuladores, sin cursos)
//   clave interna 'pro'     -> se muestra «Ultra» (todos los cursos, asesorías e IA)
import { rateLimitedText } from './rateLimited';

export const plansLaneText = {
  store: {
    title: 'Planes',
    intro: 'Suscríbete y estudia con más herramientas. Cancelas cuando quieras.',
    regionLabel: 'Planes por suscripción',
    loading: 'Cargando los planes',
    errorTitle: 'No pudimos cargar los planes',
    errorBody: 'Revisa tu conexión e intenta de nuevo.',
    retry: 'Volver a cargar',
    plans: {
      plus: {
        name: 'Pro',
        summary: 'Abre las herramientas de estudio, como los apuntes y el repaso espaciado.',
      },
      premium: {
        name: 'Max',
        summary: 'Abre las herramientas de estudio, la inteligencia artificial y los simuladores.',
      },
      pro: {
        name: 'Ultra',
        summary:
          'Abre todos los cursos con asesorías del instructor, la inteligencia artificial y las herramientas de estudio.',
      },
    },
    billing: {
      month: 'Mensual',
      year: 'Anual',
    },
    perMonth: (price: string) => `${price} al mes`,
    perYear: (price: string) => `${price} al año`,
    subscribe: (plan: string, billing: string) => `Suscribirme a ${plan}, ${billing.toLowerCase()}`,
    subscribeShort: 'Suscribirme',
    opening: 'Abriendo el pago',
    renewal: 'Se renueva solo con tu tarjeta hasta que lo canceles. El pago es con tarjeta.',
    taxIncluded: 'IVA incluido.',
    failures: {
      unauthorized: 'Entra a tu cuenta para suscribirte.',
      unavailable: 'Este plan no está disponible por ahora.',
      no_price: 'Este plan no tiene precio disponible por ahora.',
      already_subscribed: 'Ya tienes una suscripción. Adminístrala desde Mis cursos.',
      rate_limited: rateLimitedText,
      unsafe_url: 'No pudimos abrir el pago de forma segura. Intenta de nuevo más tarde.',
      failed: 'No pudimos abrir el pago. Intenta de nuevo en unos minutos.',
    },
    signIn: 'Entrar',
  },
  mine: {
    title: 'Mi suscripción',
    regionLabel: 'Mi suscripción',
    loading: 'Cargando tu suscripción',
    errorBody: 'No pudimos cargar tu suscripción. Intenta de nuevo más tarde.',
    planName: (plan: string) => `Plan ${plan}`,
    // Mapa clave -> nombre visible al inicio de este archivo
    plans: { plus: 'Pro', pro: 'Ultra', premium: 'Max' },
    statuses: {
      active: 'Activa',
      past_due: 'Pago pendiente',
      ended: 'Terminada',
    },
    renews: (date: string) => `Se renueva el ${date}.`,
    endsOn: (date: string) => `Se canceló. Conservas el acceso hasta el ${date}.`,
    pastDue: (date: string) =>
      `No pudimos cobrar la renovación. Tienes acceso hasta el ${date}. Actualiza tu tarjeta desde Administrar.`,
    pastDueNoAccess:
      'No pudimos cobrar la renovación. Tu acceso está en pausa hasta que se cobre. Actualiza tu tarjeta desde Administrar.',
    ended: (date: string) => `Terminó el ${date}.`,
    endedNoDate: 'Tu suscripción terminó.',
    manage: 'Administrar',
    managing: 'Abriendo',
    manageHint: 'Cambia tu tarjeta, cancela o descarga tus facturas.',
    resubscribe: 'Ver planes',
    pendingNote:
      'Estamos confirmando tu pago. Tu acceso aparece en unos minutos. Si no lo ves, vuelve a cargar esta página.',
    cancelledNote: 'No se hizo ningún cobro.',
    portalFailures: {
      no_subscription: 'No encontramos una suscripción para administrar.',
      not_configured: 'La administración de suscripciones no está disponible por ahora.',
      unsafe_url: 'No pudimos abrir el portal de forma segura. Intenta de nuevo más tarde.',
      failed: 'No pudimos abrir el portal. Intenta de nuevo en unos minutos.',
    },
  },
} as const;
