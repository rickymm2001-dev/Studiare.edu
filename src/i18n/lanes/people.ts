// Textos del panel Personas de Administración. Una tabla con el rol y la comisión a la mano y, al abrir a alguien, su ficha
// con los cursos que puede ver, su semblanza y su foto si es instructor, sus dispositivos y su bitácora. Español de México
// con trato de tú. Nada de códigos de error ni de identificadores en los avisos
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
  roleName: (role: string): string =>
    (roleNames as Record<string, string>)[role] ?? 'Sin rol conocido',
  search: {
    label: 'Correo o nombre',
    placeholder: 'Buscar',
    filterLabel: 'Filtrar',
    filters: {
      all: 'Todas las personas',
      student: 'Alumnos',
      instructor: 'Instructores',
      admin: 'Administradores',
      promoter: 'Promotores',
      suspended: 'Suspendidas',
    },
    clear: 'Quitar filtros',
    suspendedUnavailable:
      'El filtro de cuentas suspendidas llega con la próxima actualización del servidor. Mientras, la marca sale al abrir la ficha.',
    button: 'Buscar',
    searching: 'Buscando',
    none: 'No encontramos a nadie. Revisa el correo y que ya haya creado su cuenta.',
    count: (total: number) =>
      total === 1 ? '1 persona' : `${total.toLocaleString('es-MX')} personas`,
    failed: 'No pudimos buscar.',
  },
  table: {
    caption: 'Personas',
    columns: {
      name: 'Persona',
      university: 'Universidad',
      role: 'Rol',
      courses: 'Cursos que puede ver',
      since: 'Miembro desde',
    },
    open: (name: string) => `Abrir a ${name}`,
    promoter: 'Promotor',
    suspended: 'Suspendida',
    roleOf: (name: string) => `Rol de ${name}`,
    promoterOf: (name: string) => `${name} es promotor`,
    allCourses: 'Todos',
    allCoursesShort: 'Todos los cursos',
    noCourses: 'Ninguno todavía',
    noCoursesShort: 'Sin cursos todavía',
    coursesShort: (courses: string) => `${courses} ${courses === '1' ? 'curso' : 'cursos'}`,
    noData: 'Sin dato',
    noName: 'Sin nombre',
    noEmail: 'Sin correo',
  },
  // Se llega desde otro panel para nombrar a alguien
  naming: {
    hint: {
      instructor:
        'Busca a quien vas a nombrar, abre su ficha y elige Instructor en Rol. A un administrador solo nómbralo en su curso.',
      promoter: 'Busca a quien vas a nombrar, abre su ficha y marca Promotor.',
    },
    back: {
      instructor: 'Volver a Cursos y precios',
      promoter: 'Volver a Pagos',
    },
  },
  counts: {
    label: 'Resumen de personas',
    activeStudents: 'Alumnos activos',
    seeActiveStudents: 'Ver a los alumnos activos',
    students: 'Alumnos',
    seeStudents: 'Ver a todos los alumnos',
    instructors: 'Instructores',
    seeInstructors: 'Ver a todos los instructores',
    noPassword: 'Sin contraseña',
    noPasswordHint: 'Ver la lista',
    noPasswordFailed: 'No se pudo contar. Abre la lista',
    suspended: 'Suspendidas',
    seeSuspended: 'Ver estas cuentas',
  },
  // Las herramientas que se abren en un cajón desde la tabla, y el camino a las invitaciones, que viven en Ajustes
  tools: {
    invite: 'Invitar',
    close: 'Cerrar',
  },
  drawer: {
    close: 'Cerrar la vista rápida',
    openFile: 'Abrir ficha completa',
    give: 'Dar acceso',
  },
  purchases: {
    caption: 'Compras de esta persona',
    loading: 'Cargando sus compras',
    actions: 'Acciones',
    see: 'Ver en Ventas',
    seeFor: (what: string, date: string) => `Ver en Ventas la compra de ${what} del ${date}`,
    goSales: 'Ir a Ventas',
    none: 'No tiene compras.',
    noneShown: 'No salió ninguna entre las compras revisadas.',
    partial: 'Aquí salen solo las más recientes. El resto está en Ventas.',
    refunds: 'Las devoluciones se resuelven en Ventas.',
    paid: (amount: string) => `Cobrado en compras pagadas, ${amount}`,
    noEmail: 'Sin correo no se pueden buscar sus compras.',
    unavailable: 'Las compras por persona llegan con la próxima actualización del servidor.',
    failed: 'No pudimos cargar sus compras.',
  },
  retry: 'Reintentar',
  loading: 'Cargando',
  card: {
    close: 'Personas',
    closeLabel: (alias: string) => `Volver a Personas desde la ficha de ${alias}`,
    tabs: {
      label: (name: string) => `Ficha de ${name}`,
      profile: 'Perfil',
      access: 'Accesos',
      purchases: 'Compras',
      log: 'Historial',
      account: 'Cuenta',
    },
    since: (date: string) => `Cuenta desde el ${date}`,
    you: 'Es tu cuenta',
    staffFile: 'Ficha de instructor',
  },
  // Nombrar a alguien instructor de un curso desde su ficha. Un administrador da cursos sin cambiar de rol
  teach: {
    title: 'Cursos que da',
    staffNote: 'Dar un curso no le cambia el rol. Sigue siendo administrador.',
    mine: 'Cursos a su nombre',
    none: 'Todavía no tiene cursos a su nombre.',
    noSubjects: 'Todavía no hay cursos. Se crean en Cursos y precios.',
    pickLabel: 'Curso',
    choose: 'Elige un curso',
    givenBy: (title: string, who: string) => `${title}, hoy lo da ${who}`,
    assign: 'Nombrar instructor de este curso',
    assignFor: (name: string) => `Nombrar a ${name} instructor del curso elegido`,
    pickFirst: 'Elige un curso.',
    done: (name: string, title: string) =>
      `Listo. ${name} ya es instructor de ${title} y lo edita desde su panel de instructor.`,
    failedTitle: 'No pudimos cargar los cursos.',
  },
  // Eliminar la cuenta de alguien desde su ficha. No se deshace, por eso pide escribir su correo
  remove: {
    zone: 'Zona de peligro',
    zoneHint: 'Eliminar la cuenta de esta persona',
    button: 'Eliminar cuenta',
    buttonFor: (name: string) => `Eliminar la cuenta de ${name}`,
    checking: 'Revisando la cuenta',
    selfNote:
      'Tu propia cuenta no se elimina desde aquí. Hazlo en tu Perfil, en Eliminar mi cuenta.',
    noEmail: 'Esta cuenta no tiene correo, así que no se puede confirmar desde aquí.',
    title: (name: string) => `Eliminar la cuenta de ${name}`,
    body: 'Se borran su cuenta, su correo, su avance, sus apuntes, sus accesos y sus intentos de compra sin pagar en Studiare. Su correo queda libre para registrarse otra vez. No se puede deshacer.',
    // Lo que Studiare conserva de verdad. Una cuenta con cobros no llega hasta aquí, porque no se elimina desde el panel
    kept: 'En la bitácora del panel queda el registro de que la eliminaste, con su identificador interno y sin su nombre ni su correo. Los libros de comisiones no se tocan.',
    typeLabel: 'Para confirmar, escribe el correo de la cuenta',
    mismatch: 'El correo no coincide con el de esta cuenta.',
    confirm: 'Sí, eliminar para siempre',
    done: (name: string) => `Listo. La cuenta de ${name} se eliminó.`,
    // Eliminar una cuenta suspendida deja la huella de su correo, y con ella el aviso si vuelve a registrarse
    sanctionTip:
      'Si la eliminas por una sanción, suspéndela primero. Así su correo deja una huella y te avisamos si vuelve a registrarse.',
  },
  // Sancionar una cuenta que grabó o repartió contenido (20270121000001_account_sanctions.sql)
  sanction: {
    title: 'Suspensión de la cuenta',
    hint: 'Para una cuenta que grabó o repartió contenido de los cursos',
    loading: 'Revisando la cuenta',
    badge: 'Cuenta suspendida',
    what: 'Una cuenta suspendida no ve las clases, los archivos ni los cuestionarios, tampoco las clases de muestra, y no puede comprar. Sí puede entrar, ver sus recibos y eliminar su cuenta. Sus accesos y sus compras no se tocan, y al levantar la suspensión todo vuelve.',
    selfNote: 'Tu propia cuenta no se suspende.',
    staffNote:
      'Solo se suspenden cuentas de alumnos. A alguien del equipo primero se le cambia el rol.',
    button: 'Suspender cuenta',
    buttonFor: (name: string) => `Suspender la cuenta de ${name}`,
    confirmTitle: (name: string) => `Suspender la cuenta de ${name}`,
    confirmBody:
      'Desde ahora deja de ver el contenido de sus cursos y de poder comprar. No se le devuelve dinero ni se le quita ningún acceso. Puedes levantar la suspensión cuando quieras. Queda en el historial de esta persona.',
    reasonLabel: 'Motivo',
    reasonHint:
      'Obligatorio, de 3 a 300 letras. Por ejemplo, dónde apareció la copia. No escribas correos ni nombres.',
    reasonNeeded: 'Escribe el motivo, de 3 a 300 letras.',
    confirm: 'Sí, suspender',
    done: (name: string) => `Listo. La cuenta de ${name} quedó suspendida.`,
    since: (date: string) => `Suspendida desde el ${date}`,
    reasonTitle: 'Motivo',
    bySignup:
      'La suspendió el sistema al registrarse, porque usó el correo de una cuenta que se eliminó estando suspendida.',
    times: (times: number) =>
      times === 1
        ? 'Esta cuenta ya estuvo suspendida 1 vez.'
        : `Esta cuenta ya estuvo suspendida ${times.toLocaleString('es-MX')} veces.`,
    lift: 'Levantar suspensión',
    liftFor: (name: string) => `Levantar la suspensión de ${name}`,
    liftTitle: (name: string) => `Levantar la suspensión de ${name}`,
    liftBody:
      'Vuelve a ver todo lo que tiene vigente y a poder comprar. Queda en el historial de esta persona.',
    liftNoteLabel: 'Nota',
    liftNoteHint: 'Opcional, hasta 300 letras. No escribas correos ni nombres.',
    liftConfirm: 'Sí, levantar',
    lifted: (name: string) => `Listo. La cuenta de ${name} ya no está suspendida.`,
    liftedAlready: 'Esta cuenta ya no estaba suspendida.',
    // Quitar un acceso que viene de una compra sin devolver el dinero. Solo sale con el ajuste sanction_policy prendido
    revoke: {
      button: 'Quitar por sanción',
      buttonFor: (what: string) => `Quitar por sanción ${what}`,
      title: 'Quitar este acceso por sanción',
      body: (what: string, name: string) =>
        `${name} deja de ver ${what} y no se le devuelve el dinero. La compra sigue registrada como pagada y las comisiones no cambian. Un pago repetido de esa compra no lo regresa. Si fue un error, dale el acceso otra vez a mano.`,
      reasonLabel: 'Motivo',
      reasonHint:
        'Obligatorio, de 3 a 300 letras. Queda en el historial de esta persona. No escribas correos ni nombres.',
      reasonNeeded: 'Escribe el motivo, de 3 a 300 letras.',
      confirm: 'Sí, quitar sin devolución',
      done: 'El acceso quedó quitado por sanción. No se devolvió dinero.',
      already: 'Ese acceso ya estaba quitado.',
    },
  },
  device: {
    title: 'Dispositivo',
    unnamed: 'Dispositivo sin nombre',
    none: 'No tiene dispositivos activos.',
    lastSeen: (date: string) => `Última vez el ${date}`,
    release: 'Liberar',
    releaseFor: (device: string) => `Liberar ${device}`,
    confirmTitle: (device: string) => `Liberar ${device}`,
    confirmBody: 'Si está abierto ahí, se cierra. Deja libre su lugar para entrar desde otro.',
    confirm: 'Sí, liberar',
    released: (device: string) => `Listo. ${device} quedó liberado.`,
    resetMfa: 'Restablecer verificación en dos pasos',
    resetMfaBody: 'Al entrar tendrá que volver a activar la verificación en dos pasos.',
    resetMfaConfirm: 'Sí, restablecer',
  },
  file: {
    bio: {
      title: 'Semblanza',
      request: 'Solicitar semblanza',
      approve: 'Autorizar semblanza',
      hide: 'Ocultar semblanza',
      nothingYet: 'Todavía no hay semblanza que autorizar.',
      alreadyApproved: 'Ya está autorizada.',
      requested: (date: string) => `La pediste el ${date}.`,
      requestedNote: 'Listo. Ya le salió el aviso en su panel.',
      approvedNote: 'Listo. La semblanza quedó autorizada.',
      hiddenNote: 'Listo. La semblanza ya no sale en la página.',
      none: 'Todavía no tiene semblanza.',
      write: 'Escribir semblanza',
      edit: 'Editar',
    },
    photo: {
      title: 'Foto de perfil',
      request: 'Solicitar nueva foto',
      approve: 'Autorizar foto',
      hide: 'Ocultar foto',
      nothingYet: 'Todavía no hay foto que autorizar.',
      alreadyApproved: 'Ya está autorizada.',
      requested: (date: string) => `La pediste el ${date}.`,
      requestedNote: 'Listo. Ya le salió el aviso en su panel.',
      approvedNote: 'Listo. La foto quedó autorizada.',
      hiddenNote: 'Listo. La foto ya no sale en la página.',
      upload: 'Subir foto',
      change: 'Cambiar foto',
      needsBio: 'Primero escribe su semblanza.',
      saving: 'Guardando la foto',
      savedNote: 'Listo. La foto quedó guardada y autorizada.',
      notImage: 'Ese archivo no es una foto. Elige una en JPG, PNG o WebP.',
    },
    states: { review: 'En revisión', approved: 'Autorizada', hidden: 'Oculta' },
    noBio: 'Sin semblanza',
    noPhoto: 'Sin foto',
    facts: {
      name: 'Nombre.',
      birthDate: 'Fecha de nacimiento.',
      age: 'Edad.',
      discipline: 'Disciplina.',
      license: 'Cédula profesional.',
      university: 'Universidad.',
      courses: 'Cursos afiliados.',
      years: (years: number) => `${String(years)} años.`,
      noCourses: 'Ninguno',
      noData: 'Sin dato',
      since: (date: string) => `Miembro desde el ${date}`,
    },
    form: {
      name: 'Nombre',
      tagline: 'Una línea que lo presenta',
      discipline: 'Disciplina',
      license: 'Cédula profesional',
      university: 'Universidad',
      birthDate: 'Fecha de nacimiento',
      birthDateHint: 'Solo la ves tú. No sale en la página.',
      bio: 'Semblanza',
      bioHint: 'Hasta 2000 letras. Lo que escribes queda autorizado.',
      save: 'Guardar semblanza',
      saving: 'Guardando',
      cancel: 'Cancelar',
      saved: 'Listo. La semblanza quedó guardada y autorizada.',
      nameNeeded: 'Escribe su nombre, de 2 a 80 letras.',
      licenseWrong: 'La cédula lleva de 5 a 10 números.',
    },
    publish: 'Publicar perfil de instructor',
    unpublish: 'Ocultar perfil de instructor',
    published: 'Listo. Su perfil ya sale en la página.',
    unpublished: 'Listo. Su perfil ya no sale en la página.',
    see: 'Ver su perfil en la página',
    failedTitle: 'No pudimos abrir su ficha.',
  },
  role: {
    ownerNote: 'Es el dueño de la plataforma. Su rol no se cambia desde aquí.',
    physicianNote: 'Su rol es de otra versión de Studiare y no se cambia desde aquí.',
    twoStep: 'Al entrar le pediremos activar la verificación en dos pasos.',
    denied: {
      not_admin: 'Solo un administrador puede cambiar roles.',
      self: 'No puedes cambiar tu propio rol.',
      owner_not_assignable: 'El rol de dueño no se asigna desde aquí.',
      cannot_remove_owner: 'Nadie puede quitar al dueño.',
      only_owner_manages_admins: 'Solo el dueño puede nombrar o quitar administradores.',
    } satisfies Record<RoleChangeDenied, string>,
    teach: 'Nombrar instructor',
    teachFor: (alias: string) => `Nombrar instructor a ${alias} en un curso`,
    adminTeaches:
      'Un administrador ya puede dar cursos sin cambiar de rol. Abre su ficha y nómbralo en Cursos que da, o elígelo en Cursos y precios.',
    keepSubjects: (count: number) =>
      count === 1
        ? 'Primero pasa su curso a otro instructor en Cursos y precios.'
        : `Primero pasa sus ${String(count)} cursos a otro instructor en Cursos y precios.`,
    confirmTitle: 'Confirma el cambio de rol',
    confirmBody: (alias: string, from: string, to: string, effect: string) =>
      `${alias} pasa de ${from} a ${to}. ${effect}`,
    effects: {
      instructor: 'Podrá crear y editar sus cursos.',
      admin: 'Un administrador ve compras, precios y datos de todos los alumnos.',
      student: 'Ya no tendrá permisos de equipo y estudiará como cualquier alumno.',
    },
    confirm: 'Sí, cambiar rol',
    changed: (alias: string, to: string) => `Listo. ${alias} ahora es ${to}.`,
  },
  promoter: {
    rateNumber: 'Escribe un número, por ejemplo 20.',
    directRange: 'La comisión de primer nivel va de 0 a 30.',
    secondRange: 'La comisión de segundo nivel va de 0 a 20.',
    secondAboveDirect: 'El segundo nivel no puede ser mayor que el primero.',
    self: 'No puedes nombrarte promotor en tu propia cuenta.',
    bothOrNone: 'Escribe las dos comisiones o deja las dos vacías.',
    directBelowSecond: (second: number) =>
      `El primer nivel no puede quedar abajo del segundo, ${second.toLocaleString('es-MX')} %.`,
    reasonNeeded: 'Escribe el motivo, de 3 a 300 letras.',
    reasonLabel: 'Motivo',
    revokeReasonHint: 'Obligatorio, de 3 a 300 letras. Queda en el historial de esta persona.',
    addTitle: 'Confirma el alta de promotor',
    addBody: (alias: string) =>
      `${alias} ganará comisión por las compras nuevas de quienes invite. Empieza con la comisión normal y la cambias en Ventas, en Pagos.`,
    addConfirm: 'Sí, hacerlo promotor',
    revokeTitle: 'Confirma la baja de promotor',
    revokeBody: (alias: string) =>
      `${alias} deja de ganar comisión por compras nuevas. Lo ya ganado se le sigue pagando.`,
    revokeConfirm: 'Sí, dar de baja',
    added: (alias: string) => `Listo. ${alias} ya es promotor.`,
    revoked: (alias: string) => `Listo. ${alias} ya no es promotor.`,
    alreadyRevoked: (alias: string) => `${alias} ya no era promotor.`,
  },
  log: {
    title: 'Historial de cambios',
    empty: 'Todavía no hay cambios registrados para esta persona.',
    more: 'Ver más',
    capped: (count: number) => `Se muestran los ${String(count)} movimientos más recientes.`,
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
      title === null ? `${who} asignó un curso` : `${who} asignó el curso ${title}`,
    payout: (who: string) => `${who} registró un pago de comisiones`,
    bookingUrl: (who: string) => `${who} cambió la liga de asesorías`,
    reviewHidden: (who: string) => `${who} ocultó una reseña`,
    reviewShown: (who: string) => `${who} volvió a mostrar una reseña`,
    panelWrite: (who: string) => `${who} editó contenido de un curso`,
    course: {
      instructor_profile_saved: (who: string) => `${who} editó su semblanza`,
      instructor_photo_saved: (who: string) => `${who} cambió su foto`,
      instructor_photo_removed: (who: string) => `${who} quitó su foto`,
      instructor_profile_published: (who: string) => `${who} publicó su página de instructor`,
      instructor_profile_unpublished: (who: string) => `${who} ocultó su página de instructor`,
      lesson_archived: (who: string) => `${who} eliminó una clase publicada de sus cursos`,
      user_suspended: (who: string) => `${who} suspendió esta cuenta`,
      user_unsuspended: (who: string) => `${who} levantó la suspensión de esta cuenta`,
      access_revoked_sanction: (who: string) =>
        `${who} quitó por sanción un acceso comprado, sin devolución`,
      study_group_member_removed: (who: string) =>
        `${who} sacó a esta cuenta de un grupo de estudio`,
    } as Readonly<Record<string, (who: string) => string>>,
    /** Las acciones sobre una parte de la ficha, la semblanza o la foto */
    part: {
      instructor_part_approved: (who: string, part: string) => `${who} autorizó ${part}`,
      instructor_part_hidden: (who: string, part: string) => `${who} ocultó ${part}`,
      instructor_part_requested: (who: string, part: string) => `${who} le pidió cambiar ${part}`,
    } as Readonly<Record<string, (who: string, part: string) => string>>,
    parts: { bio: 'su semblanza', photo: 'su foto' } as Readonly<Record<string, string>>,
    anyPart: 'su ficha',
    otherCourse: (who: string) => `${who} hizo un cambio en sus cursos`,
    otherPromoter: (who: string) => `${who} cambió algo de su alta como promotor`,
    scopes: {
      lesson: 'una clase',
      block: 'una unidad',
      subject: 'un curso',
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
    instructorOtherRole:
      'Esa cuenta no cambia a instructor. Si es administrador, ya puede dar cursos sin cambiar de rol. Abre su ficha y nómbralo en Cursos que da.',
    instructorHasSubjects: 'Primero pasa sus cursos a otro instructor en Cursos y precios.',
    accountMissing: 'Esa cuenta ya no existe.',
    delete_self: 'Tu propia cuenta no se elimina desde el panel. Hazlo en tu Perfil.',
    delete_owner: 'La cuenta del dueño de la plataforma no se elimina.',
    delete_admin_needs_owner: 'Solo el dueño puede eliminar la cuenta de un administrador.',
    delete_active_subscription:
      'Esta cuenta tiene un plan con tarjeta activo. Primero se cancela, porque eliminar la cuenta no detiene los cobros. No se borró nada.',
    delete_has_paid_orders:
      'Esta cuenta tiene compras pagadas. Se conserva para no perder el registro de ventas. No se borró nada.',
    delete_has_open_order:
      'Esta cuenta tiene un pago en curso, como una ficha de OXXO, una transferencia o un pago que todavía no se confirma. Si vence sin pagarse, la podrás eliminar. Si se paga, la cuenta se conserva. No se borró nada.',
    delete_has_commission_balance:
      'Esta cuenta tiene saldo de comisiones por pagar. Primero se salda en Ventas, en Pagos, porque con la cuenta se van los datos para pagarle. No se borró nada.',
    delete_has_records:
      'Esta cuenta tiene registros que deben conservarse y no se puede eliminar desde aquí. No se borró nada.',
    delete_unavailable:
      'Eliminar cuentas estará disponible cuando se aplique la actualización del servidor.',
    suspend_self: 'Tu propia cuenta no se suspende.',
    suspend_staff:
      'Solo se suspenden cuentas de alumnos. A alguien del equipo primero se le cambia el rol.',
    suspend_already: 'Esta cuenta ya está suspendida.',
    suspend_active_subscription:
      'Esta cuenta tiene un plan con tarjeta activo. Primero se cancela, porque suspender la cuenta no detiene los cobros. No se suspendió.',
    sanction_reason: 'Escribe el motivo, de 3 a 300 letras.',
    sanction_revoke_disabled:
      'Quitar un acceso comprado sin devolución está apagado en los ajustes de la plataforma.',
    sanction_not_purchase: 'Ese acceso no viene de una compra. Quítalo con el botón Quitar.',
    sanction_grant_missing: 'Ese acceso ya no existe.',
    sanction_unavailable:
      'Suspender cuentas estará disponible cuando se aplique la actualización del servidor.',
  },
  // Número de registros y números de página de una tabla
  pages: {
    size: 'Número de registros',
    label: 'Páginas',
    range: (from: number, to: number, total: number) =>
      `${from.toLocaleString('es-MX')} a ${to.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')}`,
    go: (page: number) => `Página ${String(page)}`,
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
