// Textos de eliminar un curso (docs/DESPLIEGUE.md, 20270208000001_course_deletion.sql). Los del administrador, los del
// instructor y la marca que ve el alumno en Mis cursos. Con trato de tú
import type { DeletionCounts } from '@/data/courses/deletion/types';

const students = (n: number) =>
  n === 1 ? '1 alumno con acceso vigente' : `${String(n)} alumnos con acceso vigente`;
// Quien los tiene todos se dice aparte, para que nunca diga 0 alumnos habiendo quien sí lo ve
const reach = (direct: number, all: number) => {
  if (all === 0) return students(direct);
  const people = all === 1 ? '1 alumno' : `${String(all)} alumnos`;
  return direct === 0
    ? `${people} con acceso a todos los cursos`
    : `${students(direct)}, ${String(all)} más con acceso a todos los cursos`;
};
const purchases = (n: number) => (n === 1 ? '1 compra pagada' : `${String(n)} compras pagadas`);
const openOrders = (n: number) =>
  n === 1 ? '1 compra en espera de pago' : `${String(n)} compras en espera de pago`;

export const courseDeletionText = {
  reasonLabel: 'Motivo',
  cancel: 'Cancelar',
  retry: 'Intentar de nuevo',
  loading: 'Cargando las solicitudes de eliminación',
  counts: (count: DeletionCounts) =>
    `${reach(count.activeStudents, count.allCoursesStudents)}, ${purchases(count.purchases)} y ${openOrders(count.openOrders)}.`,
  failed: {
    denied: 'Tu cuenta no puede hacer esto, o este dispositivo no es el activo. Entra de nuevo.',
    not_found: 'No encontramos ese curso o esa solicitud. Recarga la página.',
    no_session: 'Tu sesión terminó. Vuelve a entrar.',
    network: 'No hubo conexión con el servidor. Revisa tu internet e inténtalo de nuevo.',
    invalid: 'El servidor no aceptó los datos. Revísalos e inténtalo de nuevo.',
    unavailable: 'Eliminar cursos llega con la próxima actualización del servidor.',
    unknown: 'Algo falló en el servidor. Inténtalo de nuevo en un momento.',
  },
  hints: {
    reason_required: 'Escribe el motivo, con al menos 3 letras.',
    reason_too_long: 'El motivo es muy largo. Déjalo en 500 letras o menos.',
    already_requested: 'Ya hay una solicitud pendiente de este curso.',
    course_removed: 'Este curso ya está eliminado.',
    not_removed: 'Este curso ya no está eliminado. Recarga la página.',
    not_pending: 'Esa solicitud ya se resolvió o se canceló. Recarga la página.',
  } as Record<string, string>,
  admin: {
    // El curso elegido
    button: 'Eliminar curso',
    buttonHint: 'Lo quita de la venta con sus unidades y sus clases. Se puede restaurar después.',
    confirmTitle: (title: string) => `Eliminar ${title}`,
    confirmBody:
      'El curso, sus unidades y sus clases dejan de verse y de venderse. Quien ya tiene acceso lo conserva hasta que venza. No se devuelve dinero ni se borra nada, y lo puedes restaurar.',
    openWarning:
      'Una ficha de pago o una página de pago que ya se abrió todavía se puede pagar. Si se paga, el alumno recibe su acceso.',
    hasRequest:
      'El instructor ya pidió eliminarlo. Al eliminarlo aquí, su solicitud queda autorizada.',
    reasonHint: 'Lo ve el instructor del curso en su panel.',
    typeName: (title: string) => `Para confirmar, escribe el nombre del curso, ${title}`,
    confirm: 'Eliminar curso',
    working: 'Eliminando',
    countLoading: 'Contando a los alumnos con acceso',
    done: (title: string) => `${title} quedó eliminado. Está en Cursos eliminados.`,
    // Solicitudes
    requestsTitle: 'Solicitudes de eliminación',
    requestsIntro: 'Cursos que su instructor pide eliminar. Nada cambia hasta que lo autorices.',
    requestsEmpty: 'No hay solicitudes pendientes.',
    askedBy: (name: string, date: string) => `Lo pide ${name}, ${date}`,
    unknownPerson: 'una cuenta que ya no existe',
    approve: 'Autorizar',
    approveFor: (title: string) => `Autorizar que se elimine ${title}`,
    approveTitle: (title: string) => `Autorizar que se elimine ${title}`,
    approveConfirm: 'Autorizar y eliminar',
    approveNote: 'Nota para el instructor, opcional',
    approved: (title: string) => `${title} quedó eliminado y se le avisa a su instructor.`,
    stale: (title: string) =>
      `${title} sigue como estaba. Quien envió la solicitud ya no da el curso, así que se cerró sola. Si todavía quieres eliminarlo, usa Eliminar curso.`,
    reject: 'Rechazar',
    rejectFor: (title: string) => `Rechazar que se elimine ${title}`,
    rejectTitle: (title: string) => `Rechazar la solicitud de ${title}`,
    rejectBody: 'El curso sigue como está. El instructor ve tu nota en su panel.',
    rejectNote: 'Por qué no',
    rejectConfirm: 'Rechazar solicitud',
    rejected: (title: string) =>
      `Rechazaste la solicitud de ${title}. Se le avisa a su instructor.`,
    // Eliminados
    removedTitle: 'Cursos eliminados',
    removedIntro: 'No se ven ni se venden. Restaurar uno lo regresa como estaba.',
    removedEmpty: 'No hay cursos eliminados.',
    removedBy: (name: string, date: string) => `Lo eliminó ${name}, ${date}`,
    requested: 'A petición del instructor',
    instructor: (name: string) => `Lo da ${name}`,
    reason: (value: string) => `Motivo. ${value}`,
    restore: 'Restaurar',
    restoreFor: (title: string) => `Restaurar ${title}`,
    restoreTitle: (title: string) => `Restaurar ${title}`,
    restoreBody: {
      published: 'El curso vuelve a verse y a venderse, con los mismos precios que tenía.',
      hidden: 'El curso regresa escondido, como estaba. Todavía no se vende.',
      pending: 'El curso regresa pendiente de aprobación, como estaba.',
      draft: 'El curso regresa como borrador, como estaba.',
    },
    restoreConfirm: 'Restaurar curso',
    restored: (title: string) => `${title} regresó como estaba.`,
  },
  instructor: {
    title: 'Eliminar este curso',
    intro: 'Lo pides aquí y un administrador lo autoriza. Mientras tanto el curso sigue igual.',
    button: 'Solicitar eliminación',
    confirmTitle: (title: string) => `Solicitar que se elimine ${title}`,
    confirmBody:
      'Si se autoriza, el curso, sus unidades y sus clases dejan de verse y de venderse. Tus alumnos con acceso lo conservan hasta que venza. Un administrador lo puede restaurar.',
    reasonHint: 'Lo lee el administrador que decide.',
    confirm: 'Enviar solicitud',
    working: 'Enviando',
    sent: 'Solicitud enviada. Te avisamos aquí cuando se resuelva.',
    pendingTitle: 'Solicitud de eliminación enviada',
    pendingBody: (date: string) =>
      `La enviaste el ${date}. Espera la respuesta de un administrador.`,
    withdraw: 'Cancelar solicitud',
    withdrawn: 'Cancelaste la solicitud. El curso sigue como estaba.',
    removedTitle: 'Este curso está eliminado',
    removedBody:
      'Ya no se ve ni se vende. Tus alumnos con acceso lo siguen viendo hasta que venza, así que puedes corregir su contenido. Para volver a publicarlo, pídele a un administrador que lo restaure.',
    badgePending: 'Eliminación solicitada',
    badgeRemoved: 'Eliminado',
    noticesLabel: 'Avisos sobre tus cursos',
    notice: {
      approved: (title: string) => `Se autorizó tu solicitud y ${title} quedó eliminado.`,
      rejected: (title: string) => `No se autorizó eliminar ${title}. El curso sigue como estaba.`,
      removed: (title: string) => `Un administrador eliminó tu curso ${title}.`,
      restored: (title: string) => `Un administrador restauró tu curso ${title}.`,
    },
    noticeNote: (note: string) => `Nota del administrador. ${note}`,
    dismiss: 'Entendido',
    dismissFor: (title: string) => `Entendido, quitar el aviso de ${title}`,
  },
  student: {
    badge: 'Ya no está a la venta',
  },
} as const;
