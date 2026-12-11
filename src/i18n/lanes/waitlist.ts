// Textos del registro anticipado de los cursos próximos (docs/REGISTRO_ANTICIPADO.md). El porcentaje y la vigencia del
// descuento llegan del servidor (upcoming_courses) y aquí solo se arman las frases, nunca se escriben números.
// Español de México con trato de tú
import { plural } from '../plural';
import type { WaitlistInterest, WaitlistSpecialty, WaitlistStage } from '@/data/waitlist/waitlist';

/** Un porcentaje como 20 %, con espacio, como se escribe en México */
const percent = (pct: number) => `${pct.toLocaleString('es-MX')} %`;

export const waitlistLaneText = {
  paths: {
    /** /proximamente/:slug. Pública, está en PUBLIC_LANE_PREFIXES (screens.ts) */
    prefix: '/proximamente/',
  },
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
    backHome: 'Volver al inicio',
    badge: 'Próximamente',
    titleSuffix: 'Registro anticipado',
    intro:
      'Déjanos tu nombre y tu correo y te avisamos por correo cuando abra el curso. No necesitas cuenta y no pagas nada.',
    conditionsTitle: 'Condiciones del registro',
    conditions: (pct: number, days: number) => [
      'El registro es gratis y no te obliga a comprar.',
      ...(pct > 0
        ? [
            `Cuando el curso abra, tendrás ${percent(pct)} de descuento sobre su precio.`,
            'El descuento es para el correo con el que te registras, se usa una sola vez y no se suma a otras promociones.',
            ...(days > 0
              ? [`Está vigente ${plural(days, 'día', 'días')} desde que abra el curso.`]
              : []),
          ]
        : []),
      'Solo usamos tus datos para escribirte sobre este curso.',
    ],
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
    title: 'Listo',
    body: 'Listo. Te avisaremos por correo cuando abra el curso.',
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
    general_physician: 'Médico general',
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
    tab: 'Registro anticipado',
    title: 'Registro anticipado',
    description:
      'Quién se registró para los cursos próximos y para qué le interesan. Los datos son personales, no los compartas ni los pegues en ninguna herramienta de IA.',
    total: (n: number) => `${plural(n, 'registro', 'registros')} en total`,
    byInterest: 'Por interés',
    byStage: 'Por etapa',
    noStage: 'Sin etapa',
    countsLabel: 'Conteos',
    empty: 'Todavía no hay registros para este curso.',
    tableLabel: 'Registros',
    cols: {
      date: 'Fecha',
      course: 'Curso',
      name: 'Nombre',
      email: 'Correo',
      interest: 'Interés',
      stage: 'Etapa',
      invite: 'Invitación',
      offer: 'Oferta',
    },
    offer: (pct: number, days: number) => `${percent(pct)}, ${plural(days, 'día', 'días')}`,
    csv: 'Descargar CSV',
    csvBusy: 'Preparando',
    csvDone: (n: number) => `Archivo listo con ${plural(n, 'registro', 'registros')}.`,
    csvName: (date: string) => `registro-anticipado-${date}.csv`,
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
    ] as const,
    remove: 'Dar de baja',
    removeTitle: 'Dar de baja este registro',
    removeBody:
      'Se borra el registro de esta persona y deja de recibir avisos de este curso. No se puede deshacer.',
    removeConfirm: 'Sí, dar de baja',
    removed: 'Registro dado de baja.',
    removeUnchanged: 'Ese registro ya no existía.',
  },
} as const;
