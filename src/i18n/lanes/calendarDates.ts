// Textos del calendario nuevo del alumno. El alta rápida, el detalle, la edición, la semana con horas, los avisos con
// Deshacer y los atajos. Lo que ya decía el calendario sigue en studentDates.ts y studentCalendar.ts. Español de México con
// trato de tú. Los importa solo el Calendario, que se baja aparte
import type { DateColor } from '@/data/schemas/studentDates';

const hourOf = (clock: string): string => {
  const hour = Number(clock.slice(0, 2)) % 12 || 12;
  const minutes = clock.slice(3, 5);
  return minutes === '00' ? String(hour) : `${String(hour)}:${minutes}`;
};
const halfOf = (clock: string): string => (clock < '12:00' ? 'a. m.' : 'p. m.');

/** «9 a. m.», «9 a 11 a. m.» o «11:30 a. m. a 1 p. m.» */
const timeRange = (startsAt: string, endsAt: string | null): string => {
  if (endsAt === null) return `${hourOf(startsAt)} ${halfOf(startsAt)}`;
  const start =
    halfOf(startsAt) === halfOf(endsAt)
      ? hourOf(startsAt)
      : `${hourOf(startsAt)} ${halfOf(startsAt)}`;
  return `${start} a ${hourOf(endsAt)} ${halfOf(endsAt)}`;
};

const colors: Record<DateColor, string> = {
  navy: 'Marino',
  blue: 'Azul',
  sky: 'Cielo',
  aqua: 'Aqua',
  lavender: 'Lavanda',
  graphite: 'Grafito',
};

export const calendarDatesText = {
  timeRange,
  /** En el mes, cuando a un día no le caben todas */
  moreOf: (left: number, day: string) =>
    `+${left.toLocaleString('es-MX')} más, ver todo lo del ${day}`,
  allDay: 'Todo el día',
  done: 'hecho',
  colors,
  colorAuto: 'El color de la materia',
  colorAutoNone: 'Sin color propio',
  week: {
    view: 'Semana',
    label: 'Semana con horas',
    hours: 'Horas de la semana',
    range: (from: string, to: string) => `${from} al ${to}`,
    prev: 'Semana anterior',
    next: 'Semana siguiente',
    /** En el teléfono solo caben tres días */
    prevDays: 'Tres días antes',
    nextDays: 'Tres días después',
    /** Repasos y nuevas juntos, en el renglón de todo el día */
    cards: (n: number) => (n === 1 ? '1 tarjeta' : `${n.toLocaleString('es-MX')} tarjetas`),
  },
  add: 'Agregar fecha',
  /** Las opciones del alta rápida, que separa los exámenes de lo demás */
  groups: { exam: 'Examen', pending: 'Pendiente', other: 'Otra fecha' },
  form: {
    group: 'Qué vas a anotar',
    examKind: 'Qué examen es',
    title: 'Título',
    titleOptional: 'Título (opcional)',
    titlePlaceholder: {
      exam: 'Agrega un título si quieres',
      pending: 'Qué tienes que hacer',
      other: 'Agrega un título',
    },
    startsAt: 'Empieza',
    endsAt: 'Termina',
    endsOptional: 'Termina (opcional)',
    color: 'Color',
    share: 'Que mi instructor vea este examen',
    shareOff: 'Solo tú lo verás.',
    shareOn:
      'Si tienes acceso a su curso, verá tu nombre completo, la materia, el tipo, el día y la nota. El título y la hora no.',
    /** De quien retiró su aceptación y corrige un examen que ya se veía */
    shareAlias:
      'Si tienes acceso a su curso, verá tu alias, la materia, el tipo, el día y la nota. El título y la hora no.',
    onlyYou: 'Solo tú la verás.',
    more: 'Más opciones',
    save: 'Guardar',
  },
  detail: {
    label: 'Detalle de la fecha',
    close: 'Cerrar',
    edit: 'Editar',
    remove: 'Borrar',
    markDone: 'Marcar como hecho',
    markOpen: 'Marcar como pendiente',
    markDoneFor: (what: string) => `Marcar como hecho, ${what}`,
    past: (days: number) => (days === 1 ? 'Fue ayer' : `Fue hace ${String(days)} días`),
  },
  toast: {
    undo: 'Deshacer',
    created: (what: string) => `Guardamos ${what}`,
    saved: (what: string) => `Guardamos los cambios de ${what}`,
    moved: (what: string, to: string) => `Movimos ${what} al ${to}`,
    resized: (what: string, time: string) => `${what} ahora va de ${time}`,
    painted: (what: string) => `Cambiamos el color de ${what}`,
    shared: (what: string) => `Tu instructor ya puede ver ${what}`,
    unshared: (what: string) => `Solo tú ves ${what}`,
    markedDone: (what: string) => `${what} quedó como hecho`,
    markedOpen: (what: string) => `${what} sigue pendiente`,
    removed: (what: string) => `Borramos ${what}`,
    undone: 'Deshicimos el cambio',
    restored: (what: string) => `Regresamos ${what}`,
    /** Deshacer un borrado cuando ya no se puede compartir */
    restoredPrivate: (what: string) =>
      `Regresamos ${what} solo para ti. Para que tu instructor lo vea, edítalo y marca la casilla.`,
    draft: 'Cerraste una fecha sin guardar',
    recover: 'Recuperar',
    nothingToUndo: 'No hay nada que deshacer',
  },
  /** La zona debajo del calendario con lo que aceptó */
  consentLabel: 'Lo que puede ver tu instructor',
  tooManyPending:
    'Llegaste al máximo de 300 pendientes. Borra alguno que ya hiciste para agregar otro.',
  keys: {
    title: 'Con el teclado',
    enabled: 'Atajos de una tecla',
    enabledHint: 'Apágalos si escribes con la voz o si los presionas sin querer.',
    list: [
      ['C', 'Agregar una fecha'],
      ['M', 'Ver el mes'],
      ['S', 'Ver la semana'],
      ['A', 'Ver la agenda'],
      ['H', 'Ir a hoy'],
      ['Z', 'Deshacer lo último'],
    ],
    /** Con el foco en una fecha. Estos no se apagan, porque no son de una sola letra */
    onDate: [
      ['Alt y flechas', 'En el mes y en la semana, mover una fecha de día o de hora'],
      ['Supr', 'Borrar la fecha'],
      ['Esc', 'Cancelar lo que arrastras'],
    ],
  },
  help: {
    pending: 'Un pendiente tuyo. Tachado si ya lo hiciste',
    drag: 'Arrastra una fecha para cambiarla de día o de hora. En la semana, arrastra su orilla de abajo para alargarla.',
    menu: 'Con clic derecho, o si dejas el dedo sobre una fecha, le cambias el color, la editas o la borras.',
    day: 'En el mes, haz clic en el hueco de un día para agregar algo ahí. Un clic en su número te enseña ese día. Si usas el dedo, toca el día y luego el botón de agregar.',
    slot: 'En la semana, toca una hora vacía para agregar algo ahí.',
  },
} as const;
