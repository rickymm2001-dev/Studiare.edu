// Textos del registro anticipado de los cursos próximos (docs/REGISTRO_ANTICIPADO.md). El porcentaje del descuento y
// el texto de las condiciones llegan del servidor (upcoming_courses) y aquí no se escribe ninguna condición comercial.
// Español de México con trato de tú
import { plural } from '../plural';
import { waitlistPaths } from './publicPaths';
import type { SurveyOrigin } from '@/data/waitlist/surveyOrigin';
import type { WaitlistInterest, WaitlistSpecialty, WaitlistStage } from '@/data/waitlist/waitlist';

/** Un porcentaje como 20 %, con espacio, como se escribe en México */
const percent = (pct: number) => `${pct.toLocaleString('es-MX')} %`;

export const waitlistLaneText = {
  paths: waitlistPaths,
  /** Las tarjetas de la portada y de la tienda */
  card: {
    sectionLabel: 'Cursos próximos',
    badge: 'Próximamente',
    cta: 'Registro anticipado',
    discountLine: (pct: number) => `${percent(pct)} de descuento al abrir`,
  },
  page: {
    loading: 'Cargando',
    notFoundTitle: 'Este curso no está disponible',
    notFoundBody: 'No encontramos un registro anticipado abierto para este curso.',
    failedTitle: 'No pudimos cargar este curso',
    failedBody: 'Revisa tu conexión e intenta de nuevo.',
    backHome: 'Volver al inicio',
    badge: 'Próximamente',
    titleSuffix: 'Registro anticipado',
    // El correo de apertura lo manda el admin al abrir el curso, con Avisar que ya abrió (docs/REGISTRO_ANTICIPADO.md)
    intro:
      'Déjanos tu nombre y tu correo para apartar tu lugar. No necesitas cuenta y no pagas nada. Cuando el curso abra te avisamos por correo y lo vas a encontrar en la Tienda.',
    conditionsTitle: 'Condiciones del registro',
    /** Va junto al texto de condiciones del servidor, con el porcentaje del servidor */
    offerLine: (pct: number) => `Descuento de registro anticipado, ${percent(pct)}`,
    removal: 'Puedes pedir tu baja cuando quieras escribiendo a soporte.',
    removalWithEmail: 'Puedes pedir tu baja cuando quieras escribiendo a',
    removalMailSubject: 'Baja del registro anticipado',
  },
  form: {
    title: 'Regístrate',
    name: 'Nombre',
    email: 'Correo',
    interestLegend: '¿Para qué te interesa?',
    interestOther: 'Cuéntanos para qué (opcional)',
    stage: '¿En qué etapa estás? (opcional)',
    stageEmpty: 'Prefiero no decirlo',
    semester: '¿En qué semestre vas? (opcional)',
    semesterEmpty: 'Prefiero no decirlo',
    semesterOption: (n: number) => `${String(n)}.º semestre`,
    university: 'Universidad (opcional)',
    specialty: '¿Qué especialidad te interesa? (opcional)',
    specialtyEmpty: 'Prefiero no decirlo',
    specialtyOther: '¿Cuál especialidad? (opcional)',
    consent: 'Acepto recibir correos sobre este curso',
    privacyLead: 'Lee el',
    privacyLink: 'aviso de privacidad',
    submit: 'Quiero el registro anticipado',
    sending: 'Enviando',
    errorSummary: 'Revisa lo marcado antes de enviar.',
    errors: {
      name_required: 'Escribe tu nombre.',
      name_long: 'Tu nombre es muy largo. Usa hasta 120 caracteres.',
      email_required: 'Escribe tu correo.',
      email_invalid: 'Revisa tu correo, parece que le falta algo.',
      interest_required: 'Elige para qué te interesa el curso.',
      other_long: 'Usa hasta 200 caracteres.',
      university_long: 'Usa hasta 120 caracteres.',
      specialty_other_long: 'Usa hasta 80 caracteres.',
      consent_required: 'Para registrarte necesitas aceptar que te escribamos sobre este curso.',
    },
    failures: {
      rate_limited:
        'Hubo demasiados intentos desde tu conexión. Espera un rato e inténtalo de nuevo.',
      unavailable: 'Este registro ya no está disponible.',
      invalid: 'Revisa tus datos e inténtalo de nuevo.',
      network: 'No hubo conexión. Revisa tu internet e inténtalo de nuevo.',
      failed: 'No pudimos guardar tu registro. Inténtalo de nuevo en un momento.',
    },
  },
  done: {
    title: 'Quedaste registrado',
    // El aviso de apertura sale cuando el admin lo manda desde Encuestas, con Avisar que ya abrió
    body: 'Guardamos tu registro. Cuando el curso abra te avisamos por correo y lo vas a encontrar en la Tienda.',
    seeCourses: 'Ver los cursos',
    /** Solo cuando el curso todavía anuncia descuento. No dice si a esta persona le tocó, porque el alta contesta igual */
    codeNote:
      'Tu código de descuento te llega por correo en unos minutos. Revisa también tu correo no deseado. Si ya te habías registrado, usa el que te mandamos antes.',
  },
  interests: {
    thesis: 'Para mi tesis',
    publish: 'Para publicar y crecer mi currículum',
    residency_cv: 'Para la residencia',
    personal: 'Por gusto',
    other: 'Otro',
  } satisfies Record<WaitlistInterest, string>,
  stages: {
    basic_sciences: 'Ciencias básicas',
    clinical: 'Ciclos clínicos',
    internship: 'Internado',
    social_service: 'Servicio social',
    general_physician: 'Medicina general (ya con título)',
    resident: 'Residente',
  } satisfies Record<WaitlistStage, string>,
  specialties: {
    undecided: 'Todavía no lo sé',
    internal_medicine: 'Medicina interna',
    general_surgery: 'Cirugía general',
    pediatrics: 'Pediatría',
    gynecology_obstetrics: 'Ginecología y obstetricia',
    family_medicine: 'Medicina familiar',
    anesthesiology: 'Anestesiología',
    emergency_medicine: 'Urgencias',
    radiology: 'Imagenología',
    psychiatry: 'Psiquiatría',
    orthopedics: 'Ortopedia y traumatología',
    ophthalmology: 'Oftalmología',
    dermatology: 'Dermatología',
    urology: 'Urología',
    other: 'Otra',
  } satisfies Record<WaitlistSpecialty, string>,
  admin: {
    description:
      'Son datos personales. No los compartas ni los pegues en ninguna herramienta de IA.',
    surveysLabel: 'Encuestas sobre próximos cursos',
    surveysEmpty: 'Todavía no hay encuestas.',
    newSurvey: 'Nueva encuesta',
    noStage: 'Sin etapa',
    noAnswers: 'Sin respuestas',
    noCoupon: 'Sin cupón',
    noDiscount: 'Sin descuento',
    discount: (pct: number) => `Descuento ${percent(pct)}`,
    days: (n: number) => plural(n, 'día', 'días'),
    surveyCols: {
      course: 'Curso',
      registered: 'Registros',
      interest: 'Interés',
      stage: 'Etapa',
      coupon: 'Cupón asociado',
      offer: 'Oferta',
      validity: 'Vigencia',
      actions: 'Acciones',
    },
    hidden: 'No se ve en la página',
    openEntries: (n: number, title: string) =>
      `${plural(n, 'registro', 'registros')}, ver quiénes se registraron en ${title}`,
    entriesTitle: (title: string) => `Registros de ${title}`,
    closeEntries: 'Cerrar la lista',
    activate: 'Activar',
    deactivate: 'Apagar',
    edit: 'Editar',
    removeSurvey: 'Eliminar',
    activateLabel: (title: string) => `Activar la encuesta de ${title}`,
    deactivateLabel: (title: string) => `Apagar la encuesta de ${title}`,
    editLabel: (title: string) => `Editar la encuesta de ${title}`,
    removeSurveyLabel: (title: string) => `Eliminar la encuesta de ${title}`,
    activated: (title: string) => `La encuesta de ${title} ya se ve en la página.`,
    deactivated: (title: string) => `La encuesta de ${title} ya no se ve en la página.`,
    saved: (title: string) => `La encuesta de ${title} quedó guardada.`,
    created: (title: string) =>
      `La encuesta de ${title} quedó creada y apagada. Actívala para que se vea en la página.`,
    surveyRemoved: (title: string) => `La encuesta de ${title} quedó eliminada.`,
    removeSurveyTitle: (title: string) => `Eliminar la encuesta de ${title}`,
    removeSurveyBody:
      'Sale de la página y de este panel. La lista de quienes se registraron se conserva. Si la vas a necesitar, descárgala antes.',
    removeSurveyConfirm: 'Sí, eliminar',
    // El aviso de que el curso ya abrió (20270122000004_student_emails.sql). Manda correos a personas, así que la
    // confirmación dice a cuántas
    openNotice: {
      action: 'Avisar que ya abrió',
      actionLabel: (title: string) => `Avisar por correo que ya abrió ${title}`,
      loading: 'Contando a quién le llegaría el aviso',
      title: (title: string) => `Avisar que ya abrió ${title}`,
      body: (n: number, title: string) =>
        n === 1
          ? `Se va a enviar un correo a 1 persona que se registró en ${title}. Le dice que el curso ya abrió y la lleva a su ficha. Un correo enviado no se puede retirar.`
          : `Se van a enviar correos a ${n.toLocaleString('es-MX')} personas que se registraron en ${title}, uno a cada una. Les dice que el curso ya abrió y las lleva a su ficha. Un correo enviado no se puede retirar.`,
      confirm: (n: number) => `Sí, enviar ${plural(n, 'correo', 'correos')}`,
      subject: 'Curso que abrió',
      subjectHint:
        'El botón del correo lleva a la ficha de este curso. Solo salen los cursos publicados.',
      choose: 'Elige el curso',
      needSubject: 'Elige el curso que abrió.',
      withCode: (n: number, code: string) =>
        n === 1
          ? `1 correo lleva el código ${code}.`
          : `${n.toLocaleString('es-MX')} correos llevan el código ${code}.`,
      already: (n: number) =>
        n === 1
          ? 'A 1 persona ya se le avisó antes y no recibe otro correo.'
          : `A ${n.toLocaleString('es-MX')} personas ya se les avisó antes y no reciben otro correo.`,
      optedOut: (n: number) =>
        n === 1
          ? '1 persona pidió no recibir avisos y queda fuera.'
          : `${n.toLocaleString('es-MX')} personas pidieron no recibir avisos y quedan fuera.`,
      paused:
        'Este tipo de correo está en pausa. Los correos se quedan en la cola y salen cuando lo reanudes en Correos automáticos.',
      nobody: 'No hay a quién avisar. Nadie recibe un correo.',
      noneRegistered: 'Nadie se ha registrado en este curso, así que no hay a quién avisar.',
      deliveryOff:
        'El envío de correos está apagado, así que no se puede avisar. Préndelo en Correos automáticos y vuelve a intentarlo.',
      couponMissing: (code: string) =>
        `El cupón ${code} todavía no existe, está apagado o no está vigente. Créalo en Cupones antes de avisar, porque el correo lleva ese código y sin el cupón no serviría.`,
      noSubjects: 'No hay ningún curso publicado. Publica el curso antes de avisar que ya abrió.',
      subjectGone: 'Ese curso ya no está publicado. Elige otro.',
      close: 'Cerrar',
      sent: (n: number, title: string) =>
        n === 1
          ? `Se puso en la cola 1 correo para avisar que ya abrió ${title}. Sale en los próximos minutos.`
          : `Se pusieron en la cola ${n.toLocaleString('es-MX')} correos para avisar que ya abrió ${title}. Salen en los próximos minutos.`,
      sentPaused: (n: number, title: string) =>
        `${plural(n, 'correo quedó', 'correos quedaron')} en la cola para avisar que ya abrió ${title}. Salen cuando reanudes ese tipo de correo.`,
      sentNone: 'No había a quién avisar. Nadie recibió un correo.',
    },
    surveyForm: {
      newTitle: 'Nueva encuesta',
      editTitle: (title: string) => `Editar la encuesta de ${title}`,
      title: 'Nombre del curso',
      blurb: 'Descripción',
      blurbHint: 'Sale en la tarjeta del curso. Hasta 400 letras.',
      code: 'Cupón asociado',
      codeHint: 'Se manda por correo a quien se registra. Vacío es sin código.',
      pct: 'Descuento',
      pctHint: 'Por ciento.',
      days: 'Vigencia',
      daysHint: 'Días desde que abre el curso.',
      limit: 'Tope de códigos',
      limitHint: 'A cuántas personas se les manda. Vacío es sin tope.',
      terms: 'Condiciones',
      termsHint: 'Salen junto al formulario. Hasta 1000 letras.',
      save: 'Guardar',
      saving: 'Guardando…',
      cancel: 'Cancelar',
      errors: {
        title: 'Escribe el nombre del curso.',
        pct: 'Un número entero de 0 a 100.',
        pctWithCode: 'Con un cupón, un número entero de 1 a 99.',
        days: 'Un número entero de 0 a 365.',
        limit: 'Un número entero mayor a 0, o vacío.',
      },
    },
    empty: 'Todavía nadie se ha registrado.',
    cols: {
      date: 'Fecha',
      name: 'Nombre',
      email: 'Correo',
      interest: 'Interés',
      stage: 'Etapa',
      semester: 'Semestre',
      university: 'Universidad',
      specialty: 'Especialidad',
      invite: 'Invitación',
      origin: 'Viene de',
      offer: 'Oferta',
      actions: 'Acciones',
    },
    /** De qué encuesta de exalumnos llegó el registro (surveyOrigin.ts) */
    origins: {
      paco: 'Encuesta de Paco',
      noe: 'Encuesta de Noé',
    } satisfies Record<SurveyOrigin, string>,
    offer: (pct: number, days: number) => `${percent(pct)}, ${plural(days, 'día', 'días')}`,
    csv: 'Descargar CSV',
    csvBusy: 'Preparando',
    csvDone: (n: number) => `Archivo listo con ${plural(n, 'registro', 'registros')}.`,
    csvName: (slug: string, date: string) => `registro-anticipado-${slug}-${date}.csv`,
    csvHeaders: [
      'Fecha',
      'Curso',
      'Nombre',
      'Correo',
      'Interés',
      'Otro interés',
      'Etapa',
      'Semestre',
      'Universidad',
      'Especialidad de interés',
      'Otra especialidad',
      'Invitación',
      'Descuento (%)',
      'Vigencia (días)',
      'Viene de',
    ] as const,
    remove: 'Dar de baja',
    removeTitle: 'Dar de baja este registro',
    removeBody: (email: string) =>
      `Se borra el registro de ${email} y deja de recibir avisos de este curso. No se puede deshacer.`,
    removeConfirm: 'Sí, dar de baja',
    removed: 'Registro dado de baja.',
    removeUnchanged: 'Ese registro ya no existía.',
  },
} as const;
