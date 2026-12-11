// Textos del perfil público del instructor (etapa 4 del replanteo). La página pública, la sección de la portada, la
// pestaña Instructor de la ficha, el formulario del panel del instructor y la revisión del admin. Español de México con
// trato de tú. Todo se prende con la bandera instructorProfiles. Ningún dato de personas vive aquí
import { shellNavText } from './shellNav';

export const instructorsLaneText = {
  paths: {
    /** /instructores no es una pantalla, la lista vive en la portada. Solo existe el perfil */
    profile: `${shellNavText.paths.instructors}/:slug`,
  },
  photoAlt: (name: string) => `Foto de ${name}`,
  // Lo que se ve cuando no hay foto, las iniciales dentro de un círculo
  noPhotoLabel: 'Sin foto',
  // Página pública /instructores/:slug
  page: {
    loading: 'Cargando el perfil',
    notFoundTitle: 'No encontramos a este instructor',
    notFoundBody:
      'Puede que la dirección esté mal escrita o que el perfil todavía no esté publicado.',
    errorTitle: 'No pudimos cargar el perfil',
    errorBody: 'Revisa tu conexión e inténtalo de nuevo.',
    retry: 'Intentar de nuevo',
    backToCatalog: 'Ver los cursos',
    aboutTitle: 'Sobre el instructor',
    aboutEmpty: 'Este instructor todavía no escribe su semblanza.',
    coursesTitle: 'Sus cursos',
    coursesEmpty: 'Todavía no tiene cursos publicados.',
    courseOf: (subject: string) => `De ${subject}`,
    documentTitle: (name: string) => `${name}, instructor`,
    role: 'Instructor',
  },
  // Sección de la portada
  landing: {
    title: 'Quién te da las clases',
    intro: 'Cada curso lo prepara y lo publica su instructor. Conócelos antes de empezar.',
    listLabel: 'Instructores de Studiare',
    openProfile: (name: string) => `Ver el perfil de ${name}`,
  },
  // Pestaña Instructor de la ficha de curso
  tab: {
    label: 'Instructor',
    loading: 'Cargando al instructor',
    title: 'Tu instructor',
    seeProfile: 'Ver su perfil completo',
    seeProfileOf: (name: string) => `Ver el perfil completo de ${name}`,
    empty: 'Este curso todavía no tiene un perfil de instructor publicado.',
    error: 'No pudimos cargar al instructor. Inténtalo de nuevo más tarde.',
  },
  // Formulario del instructor, /instructor/perfil
  panel: {
    tab: 'Perfil público',
    title: 'Tu perfil público',
    description:
      'Es lo que ven los alumnos en la portada y en tus cursos. Un administrador lo revisa antes de publicarlo.',
    loading: 'Cargando tu perfil',
    retry: 'Intentar de nuevo',
    statusLabel: 'Estado',
    statusNew: 'Todavía no lo guardas',
    statusReview: 'En revisión. Todavía no se ve en el sitio',
    statusPublished: 'Publicado',
    reviewNote: 'Cada cambio de texto, de dirección o de foto vuelve a pasar por revisión.',
    slugLabel: 'Dirección de tu perfil',
    slugHint: 'Minúsculas, números y guiones, de 3 a 60 letras. Por ejemplo, ana-torres.',
    nameLabel: 'Nombre para mostrar',
    nameHint: 'Sin correo. Es el nombre con el que te van a ver.',
    taglineLabel: 'Una línea sobre ti',
    taglineHint: (left: number) => `Hasta 140 letras. Te quedan ${left}.`,
    bioLabel: 'Semblanza',
    bioHint: (left: number) => `Hasta 2000 letras. Te quedan ${left}.`,
    save: 'Guardar perfil',
    saving: 'Guardando',
    savedReview: 'Listo. Guardamos tu perfil y quedó en revisión.',
    savedPublished: 'Listo. Guardamos tu perfil.',
    previewLabel: 'Así se verá tu dirección',
    photoTitle: 'Tu foto',
    photoNeedsProfile: 'Guarda primero los datos de tu perfil para poder subir una foto.',
    photoNote:
      'Se recorta en un círculo y se guarda como JPEG de menos de 400 KB. No se admiten direcciones de otros sitios.',
    photoPick: 'Elegir foto',
    photoChange: 'Cambiar foto',
    photoRemove: 'Quitar foto',
    photoSaving: 'Subiendo la foto',
    photoSavedReview: 'Listo. Subimos tu foto y tu perfil quedó en revisión.',
    photoRemoved: 'Quitamos tu foto.',
    photoOpenError: 'No pudimos abrir esa imagen. Prueba con otra.',
    failures: {
      invalid_slug:
        'La dirección debe tener de 3 a 60 letras minúsculas, números o guiones, sin espacios ni guiones al inicio o al final.',
      slug_taken: 'Esa dirección ya la usa otro perfil. Elige otra.',
      invalid_name: 'Escribe tu nombre, de 2 a 80 letras y sin arroba.',
      invalid_tagline: 'La línea puede tener hasta 140 letras.',
      invalid_bio: 'La semblanza puede tener hasta 2000 letras.',
      no_profile: 'Guarda primero los datos de tu perfil.',
      photo_missing: 'La foto no llegó al servidor. Inténtalo de nuevo.',
      photo_too_big: 'La foto pesa demasiado. Elige una más ligera.',
      photo_upload: 'No pudimos subir la foto. Inténtalo de nuevo.',
      unauthorized: 'Tu sesión terminó. Entra de nuevo.',
      device: 'Tu cuenta está activa en otro dispositivo. Cámbiala a este desde Configuración.',
      failed: 'No pudimos guardar. Inténtalo de nuevo.',
    },
  },
  // Revisión del admin, /admin/cursos/perfiles
  admin: {
    tab: 'Perfiles',
    title: 'Perfiles de instructores',
    description:
      'Revisa el nombre, la línea, la semblanza y la foto antes de publicar. Los perfiles que cambiaron esperan aquí. Cada cambio queda en la bitácora.',
    loading: 'Cargando los perfiles',
    empty: 'Todavía no hay perfiles.',
    errorTitle: 'No pudimos cargar los perfiles',
    errorBody: 'Revisa tu conexión e inténtalo de nuevo.',
    retry: 'Intentar de nuevo',
    publishedBadge: 'Publicado',
    reviewBadge: 'En revisión',
    publish: 'Publicar',
    unpublish: 'Despublicar',
    publishFor: (name: string) => `Publicar el perfil de ${name}`,
    unpublishFor: (name: string) => `Despublicar el perfil de ${name}`,
    published: 'Perfil publicado.',
    unpublished: 'Perfil despublicado.',
    unchanged: 'El perfil ya estaba así.',
    address: (slug: string) => `Dirección ${slug}`,
    noBio: 'Sin semblanza.',
    noPhoto: 'Sin foto',
    seePublic: 'Ver la página pública',
    failures: {
      no_profile: 'Ese perfil ya no existe.',
      not_instructor: 'Esa cuenta ya no es instructor. No se puede publicar.',
      unauthorized: 'Tu sesión terminó. Entra de nuevo.',
      device: 'Tu cuenta está activa en otro dispositivo.',
      failed: 'No pudimos hacerlo. Inténtalo de nuevo.',
    },
  },
} as const;
