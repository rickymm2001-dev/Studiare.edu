// Textos de la pantalla Personas del administrador (/admin/personas). Una sola pantalla para buscar a alguien por su
// correo y darle o quitarle Administrador, Instructor o Promotor, con su bitácora a la vista. Español de México con
// trato de tú. Nada de códigos de error ni de identificadores en los avisos
import type { RoleChangeDenied } from '@/engines/roles';

type RoleKey = 'student' | 'instructor' | 'admin' | 'owner' | 'physician';

const roleNames: Record<RoleKey, string> = {
  student: 'Alumno',
  instructor: 'Instructor',
  admin: 'Administrador',
  owner: 'Dueño',
  physician: 'Médico',
};

const pct = (value: number): string => `${value.toLocaleString('es-MX')} %`;

export const peopleLaneText = {
  path: '/admin/personas',
  nav: 'Personas',
  title: 'Personas',
  description:
    'Busca a alguien por su correo y dale o quítale permisos. Cada cambio queda en su bitácora.',
  roleNames,
  roleName: (role: string): string =>
    (roleNames as Record<string, string>)[role] ?? 'Sin rol conocido',
  search: {
    label: 'Correo o nombre',
    hint: 'Escribe al menos tres letras.',
    button: 'Buscar',
    searching: 'Buscando',
    tooShort: 'Escribe al menos tres letras del correo o del nombre.',
    guide:
      'Empieza buscando a una persona por su correo. Aquí verás su rol, si es promotor y todo lo que se le ha cambiado.',
    none: 'No encontramos a nadie con ese correo o nombre. Revisa que ya haya creado su cuenta.',
    resultsLabel: 'Resultados de la búsqueda',
    count: (shown: number, total: number) =>
      total > shown
        ? `Mostrando ${String(shown)} de ${String(total)} personas. Escribe más del correo para acotar.`
        : shown === 1
          ? '1 persona encontrada.'
          : `${String(shown)} personas encontradas.`,
    open: 'Abrir',
    openLabel: (alias: string) => `Abrir a ${alias}`,
    noEmail: 'Sin correo',
    failed: 'No pudimos buscar.',
  },
  retry: 'Reintentar',
  loading: 'Cargando',
  card: {
    close: 'Cerrar',
    closeLabel: (alias: string) => `Cerrar la tarjeta de ${alias}`,
    email: 'Correo',
    since: 'Cuenta desde',
    role: 'Rol actual',
    you: 'Es tu cuenta',
    failedTitle: 'No pudimos abrir a esta persona.',
  },
  role: {
    legend: 'Rol',
    hint: 'Una cuenta tiene un solo rol.',
    descriptions: {
      student: 'Estudia con sus accesos y compras. No ve nada de administración.',
      instructor: 'Crea y edita sus materias y ve a sus alumnos y sus ventas.',
      admin: 'Ve compras, precios y datos de todos los alumnos y cambia permisos.',
    },
    subjects: (count: number) =>
      count === 1 ? 'Tiene 1 materia.' : `Tiene ${String(count)} materias.`,
    ownerNote: 'Es el dueño de la plataforma. Su rol no se cambia desde aquí.',
    physicianNote: 'Tiene un rol del ENARM que no se maneja en esta versión.',
    save: 'Guardar rol',
    saveLabel: (alias: string) => `Guardar el rol de ${alias}`,
    twoStep: 'Al entrar le pediremos activar la verificación en dos pasos.',
    denied: {
      not_admin: 'Solo un administrador puede cambiar roles.',
      self: 'No puedes cambiar tu propio rol.',
      owner_not_assignable: 'El rol de dueño no se asigna desde aquí.',
      cannot_remove_owner: 'Nadie puede quitar al dueño.',
      only_owner_manages_admins: 'Solo el dueño puede nombrar o quitar administradores.',
    } satisfies Record<RoleChangeDenied, string>,
    keepSubjects: (count: number) =>
      count === 1
        ? 'Primero reasigna su materia en Cursos, Instructores.'
        : `Primero reasigna sus ${String(count)} materias en Cursos, Instructores.`,
    confirmTitle: 'Confirma el cambio de rol',
    confirmBody: (alias: string, from: string, to: string, effect: string) =>
      `${alias} pasa de ${from} a ${to}. ${effect}`,
    effects: {
      instructor: 'Podrá crear y editar sus materias.',
      admin: 'Un administrador ve compras, precios y datos de todos los alumnos.',
      student: 'Ya no tendrá permisos de equipo y estudiará como cualquier alumno.',
    },
    confirm: 'Sí, cambiar rol',
    changed: (alias: string, to: string) => `Listo. ${alias} ahora es ${to}.`,
  },
  promoter: {
    legend: 'Promotor',
    switchLabel: 'Es promotor',
    on: 'Sí',
    off: 'No',
    explain:
      'Un promotor gana comisión por las compras de quienes invita. Es independiente del rol.',
    rates: (direct: number, second: number) =>
      `${pct(direct)} directo y ${pct(second)} segundo nivel`,
    students: (count: number) =>
      count === 1 ? '1 alumno invitado.' : `${String(count)} alumnos invitados.`,
    since: (date: string) => `Promotor desde el ${date}.`,
    wasPromoter: 'Fue promotor y está dado de baja.',
    editRates: 'Editar tasas',
    directLabel: 'Tasa directa, de 0 a 30 %',
    secondLabel: 'Tasa de segundo nivel, de 0 a 20 %',
    ratesHint:
      'Si las dejas vacías, el servidor usa las tasas que ya tiene definidas. El segundo nivel no puede ser mayor que el directo.',
    rateNumber: 'Escribe un número, por ejemplo 20.',
    directRange: 'La tasa directa va de 0 a 30.',
    secondRange: 'La tasa de segundo nivel va de 0 a 20.',
    secondAboveDirect: 'El segundo nivel no puede ser mayor que el directo.',
    self: 'No puedes darte de alta como promotor a tu propia cuenta.',
    bothOrNone: 'Escribe las dos tasas o deja las dos vacías.',
    directBelowSecond: (second: number) =>
      `El directo no puede quedar abajo del segundo nivel vigente, ${second.toLocaleString('es-MX')} %.`,
    badRates:
      'Revisa las tasas. El directo va de 0 a 30, el segundo nivel de 0 a 20 y el segundo no puede superar al directo.',
    reasonNeeded: 'Escribe el motivo, de 3 a 300 letras.',
    revokeReasonHint: 'Obligatorio, de 3 a 300 letras. Queda en la bitácora de esta persona.',
    viewIn: 'Ver en Personas',
    editIn: 'Editar en Personas',
    add: 'Dar de alta',
    addLabel: (alias: string) => `Dar de alta como promotor a ${alias}`,
    saveRates: 'Guardar tasas',
    cancel: 'Cancelar',
    addTitle: 'Confirma el alta de promotor',
    addBody: (alias: string, direct: number | null, second: number | null) =>
      direct === null && second === null
        ? `${alias} podrá ganar comisión por las compras nuevas de quienes invite, con las tasas que el servidor tiene definidas.`
        : `${alias} podrá ganar comisión por las compras nuevas de quienes invite. ${direct === null ? '' : `${pct(direct)} directo`}${direct !== null && second !== null ? ' y ' : ''}${second === null ? '' : `${pct(second)} segundo nivel`}.`,
    addConfirm: 'Sí, dar de alta',
    ratesTitle: 'Confirma el cambio de tasas',
    ratesBody: (alias: string, direct: number | null, second: number | null) =>
      `${alias} pasa a ${direct === null ? 'su tasa directa actual' : `${pct(direct)} directo`} y ${second === null ? 'su tasa actual de segundo nivel' : `${pct(second)} segundo nivel`}. Cuenta para las compras nuevas.`,
    ratesConfirm: 'Sí, guardar tasas',
    revokeTitle: 'Confirma la baja de promotor',
    revokeBody: 'Deja de ganar comisión por compras nuevas. Lo ya ganado se le sigue pagando.',
    revokeConfirm: 'Sí, dar de baja',
    reasonLabel: 'Motivo',
    reasonHint: 'Opcional. Queda en la bitácora de esta persona.',
    added: (alias: string) => `Listo. ${alias} ya es promotor.`,
    updated: (alias: string) => `Listo. Cambiaron las tasas de ${alias}.`,
    revoked: (alias: string) => `Listo. ${alias} ya no es promotor.`,
    alreadyRevoked: (alias: string) => `${alias} ya no era promotor.`,
  },
  log: {
    title: 'Bitácora de esta persona',
    empty: 'Todavía no hay cambios registrados para esta persona.',
    more: 'Ver más',
    unavailable: 'La bitácora estará disponible cuando se aplique la actualización del servidor.',
    failed: (why: string) => `No pudimos cargar la bitácora. ${why}`,
    someone: 'Alguien del equipo',
    directChange: 'Alguien con acceso directo a la base',
    byWho: 'Quién',
    when: 'Cuándo',
    reasonQuote: (note: string) => `“${note}”`,
    roleChanged: (who: string, from: string, to: string) =>
      `${who} cambió el rol de ${from} a ${to}`,
    roleSet: (who: string, to: string) => `${who} le puso el rol ${to}`,
    promoterAdd: (who: string, direct: number | null, second: number | null) =>
      `${who} dio de alta a esta cuenta como promotor${tasas(direct, second)}`,
    promoterUpdate: (who: string, direct: number | null, second: number | null) =>
      `${who} cambió sus tasas de promotor${tasas(direct, second)}`,
    promoterRevoke: (who: string) => `${who} dio de baja a esta cuenta como promotor`,
    accessGranted: (who: string, scope: string) => `${who} dio acceso a ${scope}`,
    accessRevoked: (who: string) => `${who} quitó un acceso`,
    subjectAssigned: (who: string, title: string | null) =>
      title === null ? `${who} asignó una materia` : `${who} asignó la materia ${title}`,
    payout: (who: string) => `${who} registró un pago de comisiones`,
    bookingUrl: (who: string) => `${who} cambió la liga de asesorías`,
    reviewHidden: (who: string) => `${who} ocultó una reseña`,
    reviewShown: (who: string) => `${who} volvió a mostrar una reseña`,
    panelWrite: (who: string) => `${who} editó contenido de una materia`,
    otherCourse: (who: string) => `${who} hizo un cambio en sus cursos`,
    otherPromoter: (who: string) => `${who} cambió algo de su alta como promotor`,
    scopes: {
      lesson: 'una clase',
      block: 'un bloque',
      subject: 'una materia',
      tools: 'las herramientas de estudio',
      all_courses: 'todos los cursos',
    } as Record<string, string>,
  },
  failures: {
    not_admin: 'Esta sesión no tiene permiso de administrador o este no es tu dispositivo activo.',
    no_session: 'Tu sesión terminó. Entra otra vez.',
    network: 'No hubo conexión con el servidor. Revisa tu internet e inténtalo de nuevo.',
    invalid: 'Revisa los datos e inténtalo de nuevo.',
    unknown: 'No se pudo completar. Inténtalo de nuevo.',
    log_missing: 'La bitácora aún no está disponible en el servidor.',
    instructorOtherRole: 'Solo un alumno puede pasar a instructor. Primero déjalo como alumno.',
    instructorHasSubjects: 'Primero reasigna sus materias en Cursos, Instructores.',
    accountMissing: 'Esa cuenta ya no existe.',
  },
} as const;

function tasas(direct: number | null, second: number | null): string {
  if (direct === null && second === null) return '';
  const parts = [
    direct === null ? null : `${pct(direct)} directo`,
    second === null ? null : `${pct(second)} segundo nivel`,
  ].filter((part): part is string => part !== null);
  return `, ${parts.join(' y ')}`;
}
