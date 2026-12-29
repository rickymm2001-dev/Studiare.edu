// Textos de la encuesta de exalumnos (/resena), de su revisión en Administración y de la sección en cada curso. El
// porcentaje del descuento llega del servidor, aquí no se escribe. Español de México con trato de tú
import type { AlumniErrorCode } from '@/data/alumniReviews/alumniForm';
import type {
  AlumniAdminFailure,
  AlumniFailure,
  AlumniStatus,
  AlumniTeacher,
  SurveyTeacher,
} from '@/data/alumniReviews/alumniReviews';

/** Lo que cambia entre la encuesta general (/resena) y la de un solo tutor */
export interface SurveyWording {
  documentTitle: string;
  noticeTitle: string;
  noticeBody: string;
  title: string;
  lead: string;
  formTitle: string;
  rating: string;
  bodyPlaceholder: string;
  doneBody: string;
}

const percent = (pct: number) => `${pct.toLocaleString('es-MX')} %`;

export const alumniLaneText = {
  teachers: {
    joss_millet: 'Joss Millet',
    // La clave interna se queda como nació, porque la base solo acepta esa. Lo que se lee es el nombre
    paco_aviles: 'Paco Murguía',
    noe_ceballos: 'Noé Ceballos',
  } satisfies Record<AlumniTeacher, string>,
  rating: (rating: number) => (rating === 1 ? '1 estrella' : `${String(rating)} estrellas`),
  page: {
    documentTitle: 'Tu reseña',
    title: 'Cuéntanos cómo te fue en Studiare',
    lead: 'Toma un minuto y no necesitas cuenta.',
    movedTitle: 'Nos mudamos de página',
    movedBody: 'Ahora nos encuentras en',
    movedLink: 'www.studiare.com.mx',
    movedUrl: 'https://www.studiare.com.mx',
    loading: 'Cargando la encuesta',
    closedTitle: 'La encuesta está cerrada por ahora',
    closedBody: 'Intenta de nuevo más tarde. Mientras, puedes conocer la página nueva.',
    closedLink: 'Ir a Studiare',
    failedTitle: 'No pudimos cargar la encuesta',
    failedBody: 'Revisa tu conexión e intenta de nuevo.',
  },
  form: {
    title: 'Encuesta de exalumnos',
    errorSummary: 'Falta algo por revisar. Lo marcamos junto a cada pregunta.',
    name: 'Tu nombre',
    nameHint: 'Como quieres que aparezca junto a tu reseña.',
    email: 'Tu correo, opcional',
    emailHint: 'No lo publicamos.',
    teachers: '¿Quién te dio clase?',
    teachersHint: 'Marca a los dos si tomaste con ambos.',
    subjects: '¿Qué materias tomaste?',
    subjectsHint: 'Marca todas las que apliquen. Tu reseña saldrá en cada una.',
    rating: '¿Cuántas estrellas le das a Studiare?',
    body: 'Tu reseña',
    bodyHint: (left: number) =>
      `Con una o dos frases basta. Te quedan ${left.toLocaleString('es-MX')} letras.`,
    bodyPlaceholder: 'Qué te gustó y en qué te ayudó',
    researchTitle: 'Pronto abrimos un curso de Investigación',
    researchOffer: (pct: number) =>
      `Si te interesa, te mandamos a tu correo un código con ${percent(pct)} de descuento para ese curso. Solo sirve para las primeras personas que lo usen.`,
    researchNoOffer: 'Si te interesa, te avisamos por correo cuando abra.',
    research: '¿Te interesa?',
    researchYes: 'Sí',
    researchNo: 'No',
    researchEmail: 'Correo para tu código',
    researchEmailNoOffer: 'Correo para avisarte',
    consent: 'Acepto que Studiare publique mi nombre, mi reseña y mis estrellas en su página',
    privacyLead: 'Tratamos tus datos como dice el',
    privacyLink: 'aviso de privacidad',
    submit: 'Enviar mi reseña',
    sending: 'Enviando',
    errors: {
      name_required: 'Escribe tu nombre.',
      name_long: 'Tu nombre puede tener hasta 80 letras.',
      name_contact: 'Escribe solo tu nombre, sin correo ni teléfono.',
      email_invalid: 'Revisa tu correo, parece incompleto.',
      email_for_code: 'Escribe tu correo para poder escribirte sobre Investigación.',
      teachers_required: 'Marca al menos a una persona.',
      subjects_required: 'Marca al menos una materia.',
      rating_required: 'Elige de 1 a 5 estrellas.',
      body_short: 'Cuéntanos un poco más, al menos 10 letras.',
      body_long: 'Tu reseña puede tener hasta 500 letras.',
      body_contact: 'Quita el correo o el teléfono, porque la reseña es pública.',
      research_required: 'Elige Sí o No.',
      research_interest_required: 'Elige para qué te interesa el curso.',
      research_other_long: 'Usa hasta 200 caracteres.',
      consent_required: 'Necesitamos tu permiso para publicar la reseña.',
    } satisfies Record<AlumniErrorCode, string>,
    failures: {
      rate_limited: 'Hay muchas respuestas desde tu conexión. Espera un rato e inténtalo de nuevo.',
      unavailable: 'La encuesta está cerrada por ahora.',
      invalid: 'Revisa tus datos e inténtalo de nuevo.',
      network: 'No hubo conexión. Revisa tu internet e inténtalo de nuevo.',
      failed: 'No pudimos guardar tu reseña. Inténtalo de nuevo en un momento.',
    } satisfies Record<AlumniFailure, string>,
  },
  done: {
    title: (name: string) => `Gracias, ${name}`,
    body: '¡Qué gusto saber de ti! Tu experiencia les ayuda a quienes apenas van empezando la carrera.',
    /** Contempla a quien ya estaba registrado, porque la base contesta igual y a esa persona no le manda otro */
    researchOffer:
      'Tu código de Investigación te llega por correo en unos minutos. Revisa también tu correo no deseado. Si ya te habías registrado, usa el que te mandamos antes.',
    researchNoOffer: 'Te avisamos por correo cuando abra el curso de Investigación.',
    researchFailed: 'Tu registro a Investigación no se completó. Puedes hacerlo aquí.',
    researchLink: 'Registrarme a Investigación',
    visit: 'Conocer la página nueva',
  },
  course: {
    title: 'Lo que dicen los exalumnos',
    /**
     * Las de /resena califican a Studiare y las de /resena/noe las clases de Noé. Ninguna califica la materia, así que no
     * entran en el promedio del curso y se dice
     */
    note: 'Opiniones de exalumnos sobre sus clases. Sus estrellas no entran en la calificación del curso.',
    listLabel: 'Reseñas de exalumnos',
    withTeachers: (names: string) => `Clases con ${names}`,
    empty: 'Todavía no hay reseñas de exalumnos en esta materia.',
    loading: 'Cargando reseñas',
  },
  admin: {
    intro: 'Nada sale en los cursos hasta que lo publiques.',
    filterLabel: 'Ver',
    statuses: {
      pending: 'Por revisar',
      published: 'Publicadas',
      hidden: 'No publicadas',
    } satisfies Record<AlumniStatus, string>,
    empty: {
      pending: 'No hay reseñas por revisar.',
      published: 'Todavía no hay reseñas publicadas.',
      hidden: 'No has apartado ninguna reseña.',
    } satisfies Record<AlumniStatus, string>,
    noEmail: 'Sin correo',
    research: 'Le interesa Investigación',
    publish: 'Publicar',
    publishFor: (name: string) => `Publicar la reseña de ${name}`,
    hide: 'No publicar',
    hideFor: (name: string) => `No publicar la reseña de ${name}`,
    remove: 'Borrar',
    removeFor: (name: string) => `Borrar la reseña de ${name}`,
    removeTitle: (name: string) => `¿Borrar la reseña de ${name}?`,
    removeBody: 'Se borra también su correo de esta lista. No se puede deshacer.',
    removeConfirm: 'Borrar reseña',
    published: (name: string) => `La reseña de ${name} ya sale en sus materias.`,
    hidden: (name: string) => `La reseña de ${name} no se publica.`,
    removed: (name: string) => `Se borró la reseña de ${name}.`,
    loading: 'Cargando reseñas',
    retry: 'Intentar de nuevo',
    failures: {
      not_admin: 'Tu cuenta no tiene permiso para ver esto.',
      no_session: 'Tu sesión terminó. Entra de nuevo.',
      network: 'No hubo conexión. Inténtalo de nuevo.',
      unknown: 'No pudimos completar la acción. Inténtalo de nuevo.',
    } satisfies Record<AlumniAdminFailure, string>,
  },
  /**
   * La encuesta de un solo tutor (/resena/noe). No pregunta quién dio la clase ni qué materias tomó, la reseña va a sus
   * materias (hoy Fisiología Médica, pedido de Ricardo del 27 de diciembre de 2026). Lo demás sale como en la general
   */
  teacherSurvey: {
    noe_ceballos: {
      documentTitle: 'Tu reseña de las clases de Noé',
      noticeTitle: 'Las clases de Noé ya están en Studiare',
      noticeBody: 'Encuéntralas en',
      title: '¿Cómo te fue en las clases de Noé?',
      lead: 'Toma un minuto y no necesitas cuenta.',
      formTitle: 'Encuesta de alumnos de Noé',
      rating: '¿Cuántas estrellas le das a las clases de Noé?',
      bodyPlaceholder: 'Qué te gustó de sus clases y en qué te ayudaron',
      doneBody:
        '¡Qué gusto saber de ti! Tu opinión les ayuda a quienes están por tomar clase con Noé.',
    },
  } satisfies Record<SurveyTeacher, SurveyWording>,
  demo: {
    badge: 'Prototipo',
    formNote: 'Lo que escribas se queda en este navegador. No se envía ningún correo.',
    next: 'Ver qué pasa después',
    tourTitle: 'Qué pasa con cada reseña',
    tourLead: 'Primero la apruebas en Administración y entonces sale en cada materia que marcaron.',
    step1: '1. En Administración',
    step2: '2. En la página del curso',
    course: 'Materia',
    again: 'Contestar la encuesta',
    reset: 'Empezar de cero',
  },
};

/** Los textos de la encuesta general o, con tutor, los de la suya */
export function surveyWording(teacher?: SurveyTeacher): SurveyWording {
  if (teacher) return alumniLaneText.teacherSurvey[teacher];
  const { page, form, done } = alumniLaneText;
  return {
    documentTitle: page.documentTitle,
    noticeTitle: page.movedTitle,
    noticeBody: page.movedBody,
    title: page.title,
    lead: page.lead,
    formTitle: form.title,
    rating: form.rating,
    bodyPlaceholder: form.bodyPlaceholder,
    doneBody: done.body,
  };
}
