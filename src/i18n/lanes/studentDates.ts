// Textos de las fechas importantes del alumno, en el Calendario y en el panel del instructor. Español de México con trato
// de tú. Los importan solo el Calendario y el panel del instructor, que se bajan aparte, nunca AppShell
import type { CalendarDateKind } from '@/data/schemas/studentDates';

const kinds: Record<CalendarDateKind, string> = {
  partial: 'Parcial',
  ordinary: 'Ordinario',
  extraordinary: 'Extraordinario',
  other: 'Otra fecha',
  pending: 'Pendiente',
};

const dayText = (day: string, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('es-MX', { ...options, timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  );

/** «3 de febrero», con el año solo si no es el de hoy */
const dayLabel = (day: string, today: string): string =>
  dayText(day, {
    day: 'numeric',
    month: 'long',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });

/** «Parcial de Bioquímica», o solo el tipo si no tiene materia */
const dateTitle = (kind: CalendarDateKind, subject: string | null): string =>
  subject === null ? kinds[kind] : `${kinds[kind]} de ${subject}`;

const hourOf = (clock: string): string => {
  const hour = Number(clock.slice(0, 2)) % 12 || 12;
  const minutes = clock.slice(3, 5);
  return minutes === '00' ? String(hour) : `${String(hour)}:${minutes}`;
};
// Con espacio que no se corta, para que «p. m.» no se parta en dos renglones en el teléfono
const halfOf = (clock: string): string => (clock < '12:00' ? 'a.\u00a0m.' : 'p.\u00a0m.');

/** «9 a. m.», «9 a 11 a. m.» o «11:30 a. m. a 1 p. m.» */
const timeRange = (startsAt: string, endsAt: string | null): string => {
  if (endsAt === null) return `${hourOf(startsAt)}\u00a0${halfOf(startsAt)}`;
  const start =
    halfOf(startsAt) === halfOf(endsAt)
      ? hourOf(startsAt)
      : `${hourOf(startsAt)}\u00a0${halfOf(startsAt)}`;
  return `${start} a ${hourOf(endsAt)}\u00a0${halfOf(endsAt)}`;
};

/** «3 de febrero, parcial de Bioquímica» */
const dayAndTitle = (day: string, title: string): string =>
  `${day}, ${title.charAt(0).toLocaleLowerCase('es-MX')}${title.slice(1)}`;

/** El día en que se aceptó, en la hora de la plataforma */
const acceptedOn = (at: string): string =>
  new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'long',
    timeZone: 'America/Mexico_City',
  }).format(new Date(at));

const count = (n: number, one: string, many: string): string =>
  `${n.toLocaleString('es-MX')} ${n === 1 ? one : many}`;

export const studentDatesText = {
  kinds,
  dayLabel,
  dateTitle,
  timeRange,
  dayAndTitle,
  /** Debajo del formulario, siempre a la vista. Dice quién verá la fecha antes de guardarla */
  audience: {
    instructor:
      'El instructor de esta materia verá esta fecha con tu nombre completo si tienes acceso a su curso. Si no has escrito tu nombre en tu cuenta, verá tu alias.',
    /** Una que ya estaba visible, de quien retiró su aceptación */
    instructorAlias:
      'El instructor de esta materia verá esta fecha con tu alias si tienes acceso a su curso.',
    onlyMe: 'Solo tú verás esta fecha',
    undecided: 'Elige quién puede ver esta fecha para guardarla',
  },
  calendar: {
    title: 'Tus fechas importantes',
    lead: 'Anota tus parciales, ordinarios y extraordinarios para tenerlos a la vista en todos tus equipos.',
    legend: 'Tus fechas',
    loading: 'Cargando tus fechas',
    add: 'Agregar fecha',
    empty: 'Todavía no tienes fechas próximas.',
    past: 'Fechas que ya pasaron',
    listLabel: 'Tus próximas fechas',
    onlyMe: 'Solo tú la ves',
    seenByInstructor: 'La puede ver tu instructor',
    edit: 'Editar',
    editFor: (what: string) => `Editar ${what}`,
    remove: 'Borrar',
    removeFor: (what: string) => `Borrar ${what}`,
    moreFor: (what: string) => `Opciones de ${what}`,
    confirmRemove: (what: string) => `¿Borrar ${what}? No se puede deshacer.`,
    confirmYes: 'Sí, borrar',
    confirmNo: 'No, dejarla',
    form: {
      newTitle: 'Nueva fecha',
      editTitle: 'Editar fecha',
      kind: 'Tipo',
      kindOther: 'Otro',
      subject: 'Materia',
      subjectChoose: 'Elige la materia',
      subjectNone: 'Sin materia',
      subjectsFailed: 'No pudimos cargar las materias. Revisa tu conexión y vuelve a intentar.',
      subjectsRetry: 'Cargar materias otra vez',
      day: 'Día',
      note: 'Nota (opcional)',
      noteHint: (max: number) => `Hasta ${String(max)} caracteres. No escribas datos personales.`,
      visibility: 'Quién puede ver esta fecha',
      visible: 'Visible para el instructor de la materia',
      onlyMe: 'Solo para mí',
      accept: 'Acepto que el instructor de la materia vea esta fecha con mi nombre completo',
      acceptHint: 'Vale para todas tus fechas visibles. La puedes retirar cuando quieras.',
      /** Junto a la casilla, para leer el aviso antes de marcarla */
      readNotice: 'Lee en el aviso de privacidad cómo se usan tus fechas',
      save: 'Guardar fecha',
      saving: 'Guardando',
      cancel: 'Cancelar',
    },
    saved: 'Guardamos tu fecha',
    removed: 'Borramos tu fecha',
    /** La aceptación vigente, debajo de la lista, con el botón para retirarla */
    consent: {
      accepted: (at: string) =>
        `El ${acceptedOn(at)} aceptaste que el instructor vea tu nombre completo en tus fechas visibles. Si lo retiras, verá tu alias.`,
      withdraw: 'Retirar mi aceptación',
      withdrawn: 'Retiraste tu aceptación. Tus fechas visibles ahora salen con tu alias.',
    },
    /** El aviso de privacidad cambió y falta aceptarlo. Sin eso no se guarda una fecha visible */
    notice: {
      title: 'Falta que aceptes el aviso de privacidad vigente',
      body: 'El aviso cambió y ahora explica qué ve tu instructor en estas fechas. Léelo y acéptalo para guardar una fecha visible. Mientras no lo aceptes, tu instructor ve tu alias y no tu nombre completo.',
      read: 'Leer el aviso',
      newTab: 'se abre en otra pestaña',
      accept: 'Aceptar el aviso vigente',
      saving: 'Guardando',
      done: 'Guardamos que aceptaste el aviso de privacidad',
      failed: 'No pudimos guardar tu aceptación del aviso. Revisa tu conexión y vuelve a intentar.',
    },
    offline:
      'No tienes conexión. Ves tus fechas como estaban la última vez y ahora no se pueden guardar cambios.',
    offlineEmpty: 'No tienes conexión, así que ahora no podemos mostrar ni guardar tus fechas.',
    retry: 'Volver a intentar',
    /** No se pudieron leer. Se queda a la vista lo último que se conoce */
    loadFailed: {
      failed: 'No pudimos actualizar tus fechas. Lo que ves puede no estar al día.',
      unauthorized: 'Vuelve a iniciar sesión para ver y guardar tus fechas.',
      device: 'Tu cuenta está activa en otro equipo. Actívala aquí para ver y guardar tus fechas.',
      unavailable: 'Las fechas importantes todavía no están disponibles. Intenta más tarde.',
    },
    saveFailed: {
      failed: 'No pudimos guardar el cambio. Revisa tu conexión y vuelve a intentar.',
      unauthorized: 'Vuelve a iniciar sesión para guardar el cambio.',
      device: 'Tu cuenta está activa en otro equipo. Actívala aquí para guardar el cambio.',
      unavailable: 'Las fechas importantes todavía no están disponibles. Intenta más tarde.',
      not_found: 'Esa fecha ya no existe. Quizá la borraste en otro equipo.',
      invalid: 'Revisa los datos de la fecha y vuelve a intentar.',
    },
    problems: {
      invalid_kind: 'Elige el tipo de fecha.',
      subject_required: 'Elige la materia.',
      invalid_subject: 'Esa materia ya no está en el catálogo. Elige otra.',
      invalid_day: 'Elige un día entre hace un año y dentro de dos años.',
      invalid_note: 'La nota es muy larga o tiene caracteres que no se pueden guardar.',
      invalid_private: 'Elige quién puede ver esta fecha.',
      notice_required:
        'Para que el instructor vea esta fecha falta que aceptes el aviso de privacidad vigente. También puedes elegir que sea solo para ti.',
      consent_required:
        'Para que el instructor vea esta fecha falta que marques tu aceptación. También puedes elegir que sea solo para ti.',
      duplicate: 'Ya tienes registrado ese examen ese día.',
      too_many: 'Llegaste al máximo de 100 fechas. Borra alguna que ya pasó para agregar otra.',
      invalid_title: 'El título es muy largo o tiene caracteres que no se pueden guardar.',
      title_required: 'Escribe qué tienes que hacer.',
      invalid_time: 'Revisa las horas. La de término va después de la de inicio, el mismo día.',
      invalid_color: 'Elige uno de los colores de la lista.',
      not_pending: 'Solo un pendiente se puede marcar como hecho.',
      invalid_done: 'No pudimos cambiar ese pendiente. Vuelve a intentar.',
    },
  },
  instructor: {
    title: 'Fechas de mis alumnos',
    description:
      'Los exámenes que tus alumnos con acceso anotaron en su calendario. No salen los que marcaron solo para ellos. Ves el nombre completo de quien lo aceptó, y de los demás su alias.',
    loading: 'Cargando las fechas de tus alumnos',
    subjectFilter: 'Curso',
    allSubjects: 'Todos mis cursos',
    empty: 'Tus alumnos todavía no han anotado fechas de tus cursos.',
    emptyUpcoming: 'No hay fechas próximas.',
    upcomingLabel: 'Próximas fechas',
    past: 'Ya pasaron, últimos 30 días',
    pastLabel: 'Fechas de los últimos 30 días',
    students: (n: number) => count(n, 'alumno', 'alumnos'),
    /** En «otra fecha» un alumno puede anotar varias el mismo día, así que se cuentan fechas */
    dates: (n: number) => count(n, 'fecha', 'fechas'),
    sameName: (name: string, place: number) => `${name} (${String(place)})`,
    truncated: (max: number) =>
      `Se muestran las primeras ${max.toLocaleString('es-MX')} fechas. Elige un curso para ver menos.`,
    unavailable:
      'Esta parte todavía no está disponible en el servidor. El administrador tiene que terminar de activarla.',
  },
} as const;
