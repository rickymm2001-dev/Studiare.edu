// Textos del seguimiento del instructor por WhatsApp y sesión semanal en Google Meet (pedido de Ricardo del 16 de
// diciembre de 2026). Se importa directo, sin pasar por es-MX.ts. Español de México con trato de tú y sin dos puntos.
// Ningún precio va aquí. El número de WhatsApp, los enlaces y la formación del instructor salen de la base
import { supportPaths } from './supportPaths';

const WEEKDAYS = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
] as const;
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

const weekday = (day: number): string => WEEKDAYS[day] ?? '';
const replyWindow = (min: number, max: number): string =>
  min === max ? `${min} horas` : `${min} a ${max} horas`;
/** 20:00 se lee 20:00 h. Ya es como se escribe la hora en México en un horario */
const hourLabel = (time: string): string => `${time} h`;

export const supportLaneText = {
  weekdays: WEEKDAYS,
  weekday,
  slot: (day: number, time: string) => `Cada ${weekday(day)} a las ${hourLabel(time)}`,
  nextDate: (day: number, month: number) => `${day} de ${MONTHS[month - 1] ?? ''}`,
  replyWindow,

  // ------------------------------------------------------------------------------- Ficha del curso
  perks: {
    regionLabel: 'Seguimiento de tu instructor',
    title: 'No estudias solo. Tu instructor te acompaña',
    titleLead: 'No estudias solo.',
    titleAccent: 'Tu instructor te acompaña.',
    tiers: {
      whatsapp: {
        badge: 'Desde una clase',
        title: 'Dudas por WhatsApp',
        body: (min: number, max: number) =>
          `Recibe respuesta en ${replyWindow(min, max)}. Tu mensaje sale con la clase y el minuto exactos, para que no tengas que explicar dónde te perdiste.`,
      },
      group: {
        badge: (pct: number) => `A partir de la compra del ${pct}% del curso`,
        ribbon: 'El más completo',
        title: 'WhatsApp y sesión en vivo cada semana',
        body: 'Arma tu grupo con tus amigos y resuelvan dudas en vivo con tu instructor por Google Meet. Es opcional, entras las semanas que lo necesites.',
      },
    },
    slot: (day: number, time: string) =>
      `Sesión en vivo cada ${weekday(day)} a las ${hourLabel(time)}`,
    // El horario se guarda como «de 8 a 22 h». En la ficha se lee completo, como en la lámina 3
    hours: (hours: string) =>
      `Tu instructor responde en un horario ${hours.trim().replace(/ h\.?$/, ' horas')}`,
    groupSize: (max: number) => `Grupos de hasta ${max} personas`,
    status: {
      group: 'Ya tienes WhatsApp y la sesión semanal. Encuéntralos en Mis cursos.',
      whatsapp: (missing: number) =>
        `Ya tienes WhatsApp con tu instructor. Te faltan ${missing} % del curso para la sesión semanal en vivo.`,
      /** El curso no tiene sesión en vivo. No se promete nada más */
      whatsappOnly: 'Ya tienes WhatsApp con tu instructor. Encuéntralo en Mis cursos.',
    },
    cart: {
      unlocks: (pct: number) =>
        `Con lo que llevas en tu carrito tendrías ${pct} % del curso y desbloqueas la sesión semanal en vivo.`,
      /** missing son clases, no puntos de porcentaje */
      whatsapp: (pct: number, missing: number) =>
        `Con tu carrito tendrías ${pct} % del curso y WhatsApp con tu instructor. Agrega ${missing === 1 ? '1 clase' : `${missing} clases`} más para acceder a la sesión semanal.`,
      whatsappOnly: 'Con lo que llevas en tu carrito tendrías WhatsApp con tu instructor.',
    },
    fine: 'El seguimiento dura lo mismo que tu acceso al curso. La sesión en vivo es en grupo.',
    fineNoLive: 'El seguimiento dura lo mismo que tu acceso al curso.',
  },

  // ------------------------------------------------------------------------------- Mis cursos
  mine: {
    regionLabel: 'Tu instructor',
    title: 'Tu instructor, a un mensaje',
    /** Con esto el buscador también encuentra Mis cursos, donde viven el grupo y la sesión. No se muestra */
    searchWords: 'grupo de estudio en vivo',
    loading: 'Cargando tu seguimiento',
    whatsapp: 'Escribir por WhatsApp',
    whatsappLabel: (instructor: string, subject: string) =>
      `Escribir por WhatsApp a ${instructor}, dudas de ${subject}`,
    reply: (min: number, max: number) => `Respuesta en ${replyWindow(min, max)}`,
    // El horario se guarda como «de 8 a 22 h». En la ficha se lee completo, como en la lámina 3
    // En Mis cursos va corto, como en la lámina 10
    hours: (hours: string) => `Contesta ${hours}`,
    doubts: '¿Tienes dudas?',
    upsell: (missing: number) =>
      `Te faltan ${missing} % del curso para entrar a la sesión semanal en vivo con tu grupo.`,
    upsellLink: 'Completar mi curso',
    live: {
      title: 'Sesión semanal en vivo',
      join: 'Entrar a Google Meet',
      joinLabel: (subject: string) => `Entrar a Google Meet, sesión de ${subject}`,
      calendar: 'Agregar a mi Google Calendar',
      calendarLabel: (subject: string) =>
        `Agregar la sesión semanal de ${subject} a Google Calendar`,
      next: (date: string) => `La próxima es el ${date}`,
      pending: 'Tu instructor está por confirmar el enlace. Te aparece aquí en cuanto lo ponga.',
      eventTitle: (subject: string) => `${subject} en vivo con tu instructor`,
      eventDetails: (subject: string, group: string | null) =>
        group
          ? `Sesión semanal de dudas de ${subject} con tu grupo ${group}. Lleva tus preguntas apuntadas.`
          : `Sesión semanal de dudas de ${subject}. Lleva tus preguntas apuntadas.`,
    },
    group: {
      title: 'Tu grupo de estudio',
      /** El renglón plegado de quien todavía no tiene grupo. Dice lo que se hace al abrirlo */
      titleNone: 'Arma tu grupo de estudio o únete a uno',
      none: 'Arma tu grupo con tus amigos y entren juntos a la sesión de cada semana.',
      nameLabel: 'Nombre del grupo',
      namePlaceholder: 'Por ejemplo, Los de la 3B',
      create: 'Crear grupo',
      creating: 'Creando',
      joinTitle: '¿Te invitaron a un grupo?',
      join: 'Entrar',
      members: (count: number, max: number) => `${count} de ${max} lugares`,
      membersLabel: 'Integrantes',
      you: 'Tú armaste este grupo',
      invite: 'Invitar por WhatsApp',
      copy: 'Copiar enlace',
      copied: 'Enlace copiado',
      code: (code: string) => `Código ${code}`,
      leave: 'Salir del grupo',
      leaveConfirm:
        '¿Seguro que quieres salir? Puedes volver a entrar con el código mientras haya lugar.',
      leaveYes: 'Sí, salir',
      leaveNo: 'Quedarme',
      invitation: (group: string, subject: string, link: string) =>
        `Armé el grupo «${group}» de ${subject} en Studiare para la sesión en vivo de cada semana con el instructor. Únete aquí ${link}`,
    },
    errors: {
      unauthorized: 'Tu sesión terminó. Entra de nuevo para ver tu seguimiento.',
      device: 'Tu seguimiento se ve en el dispositivo activo de tu cuenta.',
      failed: 'No pudimos cargar tu seguimiento. Inténtalo de nuevo en un momento.',
      retry: 'Reintentar',
      not_available: 'Este curso todavía no tiene sesiones en grupo.',
      needs_more: (pct: number) =>
        `Para armar o entrar a un grupo necesitas ${pct} % del curso o más.`,
      already_in_group: 'Ya estás en un grupo de este curso. Sal de él para entrar a otro.',
      invalid_name: 'El nombre lleva de 3 a 40 letras.',
      not_found: 'Ese código no es de ningún grupo. Revisa que esté bien escrito.',
      group_full: 'Ese grupo ya está completo. Pide a tus amigos que armen otro o crea el tuyo.',
      invalid_code: 'El código tiene ocho letras y números.',
    },
  },

  // ------------------------------------------------------------------------------- Clase
  // El mensaje de WhatsApp desde la clase cuando no hay dudas guardadas (lámina 11). Con dudas va el de Mis dudas
  lesson: {
    message: (args: {
      instructor: string;
      subject: string;
      lesson: string;
      clock: string | null;
    }) =>
      `Hola ${args.instructor}, soy alumno de ${args.subject} en Studiare. Tengo una duda de la clase «${args.lesson}»${args.clock ? `, en el minuto ${args.clock}` : ''}.\n\nMi duda es `,
  },
  general: {
    message: (instructor: string, subject: string) =>
      `Hola ${instructor}, soy alumno de ${subject} en Studiare. Tengo una duda.\n\n`,
  },

  // ------------------------------------------------------------------------------- Invitación a un grupo
  join: {
    path: supportPaths.join,
    title: 'Te invitaron a un grupo de estudio',
    loading: 'Buscando el grupo',
    signIn: 'Entra o crea tu cuenta para unirte',
    signInBody: 'Con tu cuenta ves el grupo, quién está y cuándo es la sesión en vivo.',
    signInButton: 'Entrar',
    signUpButton: 'Crear mi cuenta',
    group: (name: string, subject: string) => `${name}, de ${subject}`,
    places: (count: number, max: number) => `${count} de ${max} lugares ocupados`,
    joinButton: 'Unirme al grupo',
    joining: 'Uniéndote',
    joined: 'Ya estás en el grupo. Tu sesión semanal y el enlace de Meet están en Mis cursos.',
    already: 'Ya eres parte de este grupo.',
    goToMyCourses: 'Ir a Mis cursos',
    needsMore: (pct: number, mine: number) =>
      `La sesión en vivo es para quien tiene ${pct} % del curso o más. Hoy tienes ${mine} %. Completa tu curso y entra con tus amigos.`,
    goToCourse: 'Ver el curso',
    full: 'Este grupo ya está completo. Puedes armar el tuyo desde Mis cursos.',
    notFound: 'No encontramos ese grupo. Pide a quien te invitó que te mande el enlace de nuevo.',
  },

  // ------------------------------------------------------------------------------- Instructor y admin
  staff: {
    title: 'Seguimiento por WhatsApp y Meet',
    description:
      'Tú decides si das seguimiento en cada curso. Prendido, tus alumnos te escriben por WhatsApp y, desde el porcentaje que elijas, entran a tu sesión semanal en Google Meet.',
    coursesLabel: 'Tus cursos',
    noSubjects: 'Todavía no tienes cursos.',
    loading: 'Cargando el seguimiento',
    status: {
      on: 'Seguimiento prendido',
      off: 'Seguimiento apagado',
      noLive: 'Sin sesión semanal',
    },
    switchLabel: (course: string) => `Seguimiento de ${course}`,
    on: 'Prendido',
    off: 'Apagado',
    turnedOn: 'Prendido. Tus alumnos ya ven el seguimiento en la ficha y en Mis cursos.',
    turnedOff: 'Apagado. Ya no sale en la ficha ni en Mis cursos. Tus datos quedan guardados.',
    offHint:
      'Está apagado. En la ficha del curso y en Mis cursos no sale nada del seguimiento. Puedes llenar tus datos y prenderlo cuando quieras.',
    noLiveNotice:
      'Este curso no tiene enlace de Google Meet guardado. Mientras no lo guardes, tus alumnos no ven la sesión en vivo. La ficha, el carrito y Mis cursos solo les ofrecen el WhatsApp.',
    sections: {
      whatsapp: 'WhatsApp de dudas',
      live: 'Sesión semanal en Meet',
      groups: 'Grupos',
    },
    active: 'Seguimiento prendido',
    whatsapp: 'WhatsApp para dudas',
    whatsappHint: 'Con + y lada, como +52.',
    credential: 'Quién contesta',
    credentialHint: 'Se ve en la ficha del curso, como tu formación.',
    replyMin: 'Mínimo de horas',
    replyMax: 'Máximo de horas',
    serviceHours: 'Horario en que contestas',
    /** Lo que lee el alumno con las horas que están escritas, con la misma forma que la ficha */
    replyPreview: (window: string) => `Así lo leerán tus alumnos, «Recibe respuesta en ${window}».`,
    serviceHoursHint: 'Por ejemplo, de 8 a 22 h.',
    threshold: 'Porcentaje mínimo',
    thresholdHint:
      'Quien tiene este porcentaje del curso o más entra a la sesión y puede armar grupo.',
    liveUrl: 'Enlace de Google Meet',
    liveUrlHint: 'El de una reunión de tu Google Calendar que se repita cada semana.',
    liveDay: 'Día',
    liveDayNone: 'Sin día fijo',
    liveTime: 'Hora',
    // Hay un solo día y una sola hora guardados, así que mover la de esta semana mueve todas
    liveTimeHint:
      'Hora de Ciudad de México, como 20:00. Se repite todas las semanas, así que cambiar el día o la hora vale para todas, no solo para esta.',
    liveMinutes: 'Minutos',
    groupMax: 'Lugares por grupo',
    save: 'Guardar cambios',
    saving: 'Guardando',
    saved: 'Guardado. Así lo ven tus alumnos desde ahora.',
    unsaved: 'Tienes cambios sin guardar.',
    errors: {
      invalid_whatsapp: 'Escribe el WhatsApp con + y lada, por ejemplo +52 y los diez dígitos.',
      needs_whatsapp: 'Para prenderlo, primero escribe tu WhatsApp y guarda.',
      invalid_url: 'El enlace debe empezar con https.',
      invalid_time: 'La hora va como 20:00.',
      // La base pide el día y la hora juntos o ninguno. Se revisa antes de guardar, para no contestar con Revisa los números
      day_and_time: 'Elige día y hora juntos.',
      invalid: 'Revisa los números. Algo quedó fuera de rango.',
      unauthorized: 'Tu sesión terminó. Entra de nuevo.',
      device: 'Esto se cambia desde el dispositivo activo de tu cuenta.',
      failed: 'No se pudo guardar. Inténtalo de nuevo.',
      loadFailed: 'No se pudo cargar. Inténtalo de nuevo.',
    },
    groups: {
      title: 'Grupos de estudio',
      empty: 'Todavía nadie arma un grupo en este curso.',
      members: (names: string[]) => names.join(', '),
      code: (code: string) => `Código ${code}`,
      caption: (course: string) => `Grupos de estudio de ${course}`,
      columns: {
        group: 'Grupo',
        members: 'Integrantes',
        meet: 'Meet propio',
        day: 'Día',
        time: 'Hora',
      },
      saveFor: (group: string) => `Guardar el Meet de ${group}`,
      ownLive: 'Enlace de Meet propio del grupo',
      ownLiveHint: 'Vacío usa la sesión general del curso.',
      save: 'Guardar',
      saved: 'Listo',
      // Renombrar, sacar a un integrante y deshacer. Cada una se confirma con una nota que queda en la bitácora
      manage: {
        menuFor: (group: string) => `Más acciones del grupo ${group}`,
        rename: 'Renombrar',
        renameFor: (group: string) => `Renombrar el grupo ${group}`,
        remove: 'Sacar integrante',
        removeFor: (group: string) => `Sacar a un integrante del grupo ${group}`,
        dissolve: 'Deshacer grupo',
        dissolveFor: (group: string) => `Deshacer el grupo ${group}`,
        noteLabel: 'Nota para la bitácora',
        noteHint: 'De 3 a 500 letras. Di por qué lo haces.',
        renameTitle: (group: string) => `Renombrar «${group}»`,
        renameBody: 'Sus integrantes ven el nombre nuevo desde ahora.',
        nameLabel: 'Nombre nuevo',
        renameConfirm: 'Renombrar',
        renamed: (name: string) => `Listo. El grupo ahora se llama «${name}».`,
        sameName: 'El grupo ya se llama así.',
        removeTitle: (group: string) => `Sacar a un integrante de «${group}»`,
        removeBody:
          'Sale del grupo y el código de invitación cambia, para que no vuelva a entrar con el anterior. Si era el único integrante, el grupo se archiva.',
        memberLabel: 'Integrante',
        memberNone: 'Elige a quién sacar',
        memberCreator: (alias: string) => `${alias}, armó el grupo`,
        membersLoading: 'Cargando integrantes',
        pickMember: 'Elige a quién sacar.',
        removeConfirm: 'Sacar del grupo',
        removed: (alias: string) => `Listo. ${alias} ya no está en el grupo.`,
        alreadyGone: 'Esa persona ya no estaba en el grupo.',
        dissolveTitle: (group: string) => `Deshacer «${group}»`,
        dissolveBody: (count: number) =>
          count === 1
            ? 'Sale su integrante y el grupo deja de existir. No se puede deshacer. Puede armar otro cuando quiera.'
            : `Salen sus ${count} integrantes y el grupo deja de existir. No se puede deshacer. Pueden armar otro cuando quieran.`,
        dissolveConfirm: 'Deshacer grupo',
        dissolved: (group: string) => `Listo. El grupo «${group}» se deshizo.`,
        errors: {
          unavailable: 'Esta acción llega con la próxima actualización del servidor.',
          not_found: 'Ese grupo ya no existe.',
          invalid_name: 'El nombre lleva de 3 a 40 letras.',
          invalid_note: 'La nota lleva de 3 a 500 letras.',
          unauthorized: 'Tu sesión terminó. Entra de nuevo.',
          device: 'Esto se cambia desde el dispositivo activo de tu cuenta.',
          failed: 'No se pudo hacer. Inténtalo de nuevo.',
        },
      },
    },
  },
  // El mismo panel abierto desde el panel del admin. El admin no contesta las dudas, prende el seguimiento de cada curso
  // y revisa sus grupos. Lo demás del panel se comparte con el del instructor
  staffAdmin: {
    title: 'Seguimiento por WhatsApp y Meet',
    description:
      'Prendido, los alumnos escriben al WhatsApp guardado y, desde el porcentaje elegido, entran a la sesión semanal en Meet.',
    coursesLabel: 'Cursos',
    noSubjects: 'Todavía no hay cursos.',
    turnedOn: 'Prendido. Los alumnos del curso ya ven el seguimiento en la ficha y en Mis cursos.',
    turnedOff: 'Apagado. Ya no sale en la ficha ni en Mis cursos. Los datos quedan guardados.',
    offHint:
      'Está apagado. En la ficha del curso y en Mis cursos no sale nada del seguimiento. Puedes llenar los datos y prenderlo cuando quieras.',
    noLiveNotice:
      'Este curso no tiene enlace de Google Meet guardado. Mientras no se guarde, los alumnos no ven la sesión en vivo. La ficha, el carrito y Mis cursos solo les ofrecen el WhatsApp.',
    saved: 'Guardado. Así lo ven los alumnos desde ahora.',
    // Los campos del formulario que al instructor le hablan de sus datos. El admin los llena por quien contesta
    credentialHint: 'Se ve en la ficha del curso, como la formación de quien contesta.',
    serviceHours: 'Horario en que se contesta',
    replyPreview: (window: string) => `Así lo leerán los alumnos, «Recibe respuesta en ${window}».`,
    liveUrlHint: 'El de una reunión de Google Calendar que se repita cada semana.',
    errors: {
      needs_whatsapp: 'Para prenderlo, primero escribe el WhatsApp de dudas y guarda.',
    },
  },
} as const;
