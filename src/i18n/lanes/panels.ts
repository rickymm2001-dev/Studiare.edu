// Textos del carril Paneles de instructor y de administrador (bloques D). Registrado en es-MX.ts bajo t.lanes.panels. Aquí solo
// se componen. Lo de cada sección vive en su archivo de panels/, para que dos personas no choquen en el mismo, y lo que
// comparten varias se queda aquí. Español de México con trato de tú
import { adminCommunityText } from './panels/adminCommunity';
import { adminCoursesText } from './panels/adminCourses';
import { adminPaymentsText } from './panels/adminPayments';
import { adminPeopleText } from './panels/adminPeople';
import { adminSalesText } from './panels/adminSales';
import { adminSettingsPanelText } from './panels/adminSettings';
import { instructorCoursesText } from './panels/instructorCourses';
import { instructorLessonQuizText } from './panels/instructorLessonQuiz';
import { instructorPeopleText } from './panels/instructorPeople';
import { panelsNav } from './panelsNav';

export const panelsLaneText = {
  paths: panelsNav.paths,
  courseAdmin: {
    ...adminCoursesText,
    ...adminSalesText,
    ...adminPaymentsText,
    ...adminPeopleText,
    ...adminCommunityText,
    ...adminSettingsPanelText,
    retry: 'Intentar de nuevo',
    edit: 'Editar',
    editContent: 'Editar contenido',
    editContentFor: (title: string) => `Editar el contenido de ${title}`,
    loading: 'Cargando',
    previous: 'Anterior',
    next: 'Siguiente',
    pageOf: (page: number, pages: number) => `Página ${page} de ${pages}`,
    cancel: 'Cancelar',
    failed: {
      not_admin:
        'Esta sesión no tiene permiso de administrador o este no es tu dispositivo activo.',
      no_session: 'Tu sesión terminó. Entra otra vez.',
      network: 'No hubo conexión con el servidor. Revisa tu internet e inténtalo de nuevo.',
      invalid: 'Revisa los datos.',
      unknown: 'No se pudo completar. Inténtalo de nuevo.',
    },
    scopes: {
      lesson: 'Clase',
      block: 'Unidad',
      subject: 'Curso',
      tools: 'Herramientas',
      all_courses: 'Todos los cursos',
      ai: 'Inteligencia artificial',
    },
    sources: {
      purchase: 'Compra',
      subscription: 'Suscripción',
      manual: 'A mano',
      migration: 'Migración',
    },
    statuses: {
      draft: 'Borrador',
      published: 'Publicada',
      hidden: 'Escondida',
    },
  },
  instructor: {
    ...instructorCoursesText,
    ...instructorLessonQuizText,
    ...instructorPeopleText,
    subjectPath: (id: string) => `/instructor/materias/${id}`,
    lessonPath: (subjectId: string, lessonId: string) =>
      `/instructor/materias/${subjectId}/clases/${lessonId}`,
    retry: 'Intentar de nuevo',
    edit: 'Editar',
    cancel: 'Cancelar',
    save: 'Guardar',
    saving: 'Guardando',
    saved: 'Los cambios quedaron guardados.',
    previous: 'Anterior',
    next: 'Siguiente',
    pageOf: (page: number, pages: number) => `Página ${page} de ${pages}`,
    titleLabel: 'Título',
    descriptionLabel: 'Descripción',
    failed: {
      not_instructor:
        'Esta sesión no tiene permiso de instructor o este no es tu dispositivo activo.',
      not_found: 'No encontramos eso. Puede que ya no exista o que no sea tuyo.',
      no_session: 'Tu sesión terminó. Entra otra vez.',
      network: 'No hubo conexión con el servidor. Revisa tu internet e inténtalo de nuevo.',
      invalid: 'Revisa los datos.',
      unknown: 'No se pudo completar. Inténtalo de nuevo.',
    },
    // Lo que contesta la base con su hint, en palabras de la pantalla
    hints: {
      invalid_title: 'Revisa el título. No puede quedar vacío ni ser muy largo.',
      invalid_text: 'El texto es muy largo. Acórtalo.',
      invalid_duration: 'La duración no es válida.',
      invalid_time: 'El tiempo límite debe ser de 1 a 240 minutos.',
      invalid_url:
        'La dirección debe empezar con https y ser una dirección completa, sin espacios.',
      invalid_question:
        'La pregunta no tiene una forma válida. Revisa el enunciado, las opciones y la respuesta correcta.',
      invalid_file: 'El archivo no es válido.',
      needs_content:
        'Sube un video o un archivo, o arma un cuestionario con preguntas, antes de publicar la clase. Si acabas de subir un video, espera a que termine de procesarse.',
      needs_lesson: 'Primero publica o envía a aprobación al menos una clase de esta unidad.',
      needs_block: 'Primero publica o envía a aprobación al menos una unidad de este curso.',
      needs_questions: 'Agrega al menos una pregunta antes de publicar el cuestionario.',
      cannot_hide_draft: 'Lo que todavía no se publica no se esconde. Si no lo quieres, bórralo.',
      not_draft: 'Lo publicado no se borra. Para sacarlo de la vitrina, escóndelo.',
      course_removed:
        'Este curso está eliminado. Un administrador lo tiene que restaurar antes de cambiar su estado.',
      has_published_below: 'Hay contenido publicado debajo. Primero escóndelo.',
      has_access: 'Alguien tiene acceso dado a esto. Pídele al admin que lo revise.',
      has_product: 'Esto ya tiene un producto a la venta. Pídele al admin que lo quite.',
      has_attempts: 'Ya hay intentos de alumnos y por eso esto no se puede cambiar ni borrar.',
      last_question: 'Un cuestionario publicado conserva al menos una pregunta.',
      last_asset:
        'Una clase publicada o enviada a aprobación conserva al menos un archivo, un video o un cuestionario.',
      // Esconder el único cuestionario publicado de una clase que ya salió de borrador y no tiene nada más
      last_content:
        'Este cuestionario es lo único que tiene la clase. Una clase que ya salió de borrador conserva al menos un archivo, un video o un cuestionario publicado. Agrégale otro contenido antes de esconderlo.',
      // Retirar de aprobación algo que ya no está pendiente, por ejemplo porque el administrador lo acaba de aprobar
      not_pending:
        'Esto ya no está pendiente de aprobación, así que no hay nada que retirar. Recarga la página para ver cómo quedó.',
      too_many_files: 'Ya hay demasiados archivos de ese tipo en la clase.',
      bad_order: 'No se pudo guardar el orden. Recarga la página.',
      not_instructor: 'Solo un instructor o un administrador puede crear un curso.',
      has_students:
        'Hay alumnos que hoy pueden ver esta clase, porque la compraron sola o dentro de su unidad, de su curso o de su plan. Escóndela para que deje de venderse o pídele al administrador que la elimine.',
      has_open_order:
        'Alguien está pagando esta clase en este momento. Espera a que termine su pago e inténtalo de nuevo.',
      has_archived_below:
        'Aquí hay clases eliminadas que conservan su historial, así que esto no se borra. Se puede esconder.',
      server_update_needed:
        'Eliminar una clase publicada estará disponible cuando se aplique la actualización del servidor.',
      published_move:
        'Una clase publicada no se cambia de unidad. Pídele al administrador que la mueva.',
      other_subject: 'Una clase solo se mueve entre unidades del mismo curso.',
      same_block: 'La clase ya está en esa unidad.',
    } as Record<string, string>,
    statuses: {
      draft: 'Borrador',
      pending: 'Pendiente de aprobación',
      published: 'Publicada',
      hidden: 'Escondida',
    },
    statusesMasculine: {
      draft: 'Borrador',
      pending: 'Pendiente de aprobación',
      published: 'Publicado',
      hidden: 'Escondido',
    },
    publish: 'Publicar',
    hide: 'Esconder',
    publishFor: (what: string) => `Publicar ${what}`,
    hideFor: (what: string) => `Esconder ${what}`,
    // Un curso, una unidad o una clase que nunca se ha aprobado no se publica, se envía al administrador
    submit: 'Enviar a aprobación',
    submitNoun: (noun: string) => `Enviar ${noun} a aprobación`,
    submitFor: (what: string) => `Enviar a aprobación ${what}`,
    submitted: 'Quedó pendiente de aprobación. Se publica cuando el administrador lo apruebe.',
    // Lo que se envió a aprobación se puede retirar mientras el administrador no lo apruebe. Vuelve a borrador
    withdraw: 'Retirar de aprobación',
    withdrawNoun: (noun: string) => `Retirar ${noun} de aprobación`,
    withdrawFor: (what: string) => `Retirar de aprobación ${what}`,
    withdrawn:
      'Quedó otra vez como borrador. Lo puedes cambiar y volver a enviarlo cuando quieras.',
    // Retirar una unidad o un curso regresa también lo que tenía dentro en espera de aprobación
    withdrawnWithin:
      'Quedó otra vez como borrador, junto con lo que tenía dentro en espera de aprobación. Lo puedes cambiar y volver a enviarlo cuando quieras.',
    withdrawUpdateNeeded:
      'Retirar de aprobación estará disponible cuando se aplique la actualización del servidor. Mientras tanto, pídele al administrador que no lo apruebe todavía.',
    published: 'Quedó publicado.',
    hidden: 'Quedó escondido. Quien ya lo compró lo sigue viendo.',
    delete: 'Borrar',
    deleteFor: (what: string) => `Borrar ${what}`,
    deleteConfirmTitle: 'Borrar este borrador',
    deletePendingTitle: 'Borrar lo que enviaste a aprobación',
    deleteConfirmBody: (what: string) =>
      `Vas a borrar ${what}. Solo se borra lo que nunca se ha publicado y no se puede deshacer.`,
    deleteConfirm: 'Sí, borrar',
    deleted: 'Se borró.',
    stale: 'No pudimos actualizar lo que ves. Puede faltar el último cambio.',
    // Las flechas de reordenar. No dicen subir, que en la misma unidad es subir videos (Subir varias clases)
    moveUp: (what: string) => `Mover ${what} hacia arriba`,
    moveDown: (what: string) => `Mover ${what} hacia abajo`,
    moved: 'El orden quedó guardado.',
    // Esconder un curso publicado lo saca de la venta, así que se confirma
    hideConfirmTitle: 'Esconder este curso',
    hideConfirmBody: (what: string) =>
      `Vas a esconder ${what}. Sale de la vitrina y deja de venderse. Quien ya lo compró lo sigue viendo. Lo puedes volver a publicar después.`,
    // Una unidad o una clase publicada también pregunta. Cada una dice lo que de verdad pasa
    hideBlockConfirmTitle: 'Esconder esta unidad',
    hideBlockConfirmBody: (what: string) =>
      `Vas a esconder la unidad ${what}. Sale de la vitrina y deja de venderse. Quien ya la compró la sigue viendo. La puedes volver a publicar después.`,
    hideLessonConfirmTitle: 'Esconder esta clase',
    hideLessonConfirmBody: (what: string) =>
      `Vas a esconder la clase ${what}. Sale de la vitrina y deja de venderse. Quien ya la compró la sigue viendo. La puedes volver a publicar después.`,
    hideConfirm: 'Sí, esconder',
    // Salir de la página con algo tecleado y sin guardar
    unsaved: {
      title: 'Tienes cambios sin guardar',
      body: 'Si sales ahora se pierde lo que escribiste y no has guardado.',
      stay: 'Seguir editando',
      leave: 'Salir sin guardar',
    },
    // Salir con más de una cosa a medias. Las subidas de Subir varias clases y, si typed, algo escrito sin guardar
    unsavedSeveral: (typed: boolean, uploads: number) => {
      const lost =
        uploads === 1
          ? 'se detiene la subida de varias clases que va a medias. Se corta el video que va subiendo y no se crean las clases que falten.'
          : `se detienen las ${String(uploads)} subidas de varias clases que van a medias. En cada una se corta el video que va subiendo y no se crean las clases que falten.`;
      return {
        title: typed
          ? 'Tienes cambios sin guardar y clases subiendo'
          : 'Se están subiendo tus clases',
        body: typed
          ? `Si sales ahora se pierde lo que escribiste y no has guardado. Además ${lost}`
          : `Si sales ahora ${lost}`,
        stay: 'Quedarme',
        leave: 'Salir de todos modos',
      };
    },
  },
} as const;
