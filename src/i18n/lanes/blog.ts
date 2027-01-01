// Textos del blog (docs/BLOG.md). La lista pública, cada entrada y el editor de la pestaña Blog del panel de cursos.
// Español de México con trato de tú. Todo se prende con la bandera blog. Ninguna entrada ni dato de ejemplo vive aquí
import { blogPaths } from './publicPaths';
import { shellNavText } from './shellNav';

export const blogLaneText = {
  paths: blogPaths,
  // Lista pública, /blog
  list: {
    title: 'Blog',
    documentTitle: 'Blog de Studiare',
    description: 'Notas del equipo de Studiare sobre cómo estudiar mejor ciencias básicas.',
    metaDescription:
      'Entradas del blog de Studiare con ideas y avisos para estudiar ciencias básicas de medicina.',
    regionLabel: 'Entradas del blog',
    loading: 'Cargando las entradas',
    emptyTitle: 'Todavía no hay entradas',
    emptyBody: 'Estamos preparando las primeras. Vuelve pronto.',
    errorTitle: 'No pudimos cargar el blog',
    errorBody: 'Revisa tu conexión e inténtalo de nuevo.',
    unavailableTitle: 'El blog no está disponible por ahora',
    unavailableBody: 'Vuelve a intentarlo más tarde.',
    retry: 'Intentar de nuevo',
    byline: (author: string, date: string) => `Por ${author}, ${date}`,
    read: (title: string) => `Leer la entrada ${title}`,
    more: 'Ver entradas anteriores',
    moreLoading: 'Cargando',
    moreFailed: 'No pudimos cargar más entradas. Inténtalo de nuevo.',
    end: 'No hay más entradas.',
    backToHome: 'Ir al inicio',
  },
  // Una entrada, /blog/:slug
  post: {
    loading: 'Cargando la entrada',
    notFoundTitle: 'No encontramos esta entrada',
    notFoundBody: 'Puede que la dirección esté mal escrita o que la entrada ya no esté publicada.',
    errorTitle: 'No pudimos cargar la entrada',
    errorBody: 'Revisa tu conexión e inténtalo de nuevo.',
    retry: 'Intentar de nuevo',
    backToList: 'Volver al blog',
    byline: (author: string) => `Por ${author}`,
    published: (date: string) => `Publicada el ${date}`,
    updated: (date: string) => `Actualizada el ${date}`,
    articleLabel: 'Texto de la entrada',
    documentTitle: (title: string) => `${title}, blog de Studiare`,
  },
  // Editor, pestaña Blog del panel de cursos
  admin: {
    tab: 'Blog',
    title: 'Blog',
    description:
      'Escribe las entradas en Markdown. Una entrada nace como borrador y solo se ve en el sitio cuando la publicas.',
    listLabel: 'Entradas del blog',
    loading: 'Cargando las entradas',
    empty: 'Todavía no hay entradas. Crea la primera.',
    retry: 'Intentar de nuevo',
    newPost: 'Nueva entrada',
    filters: {
      label: 'Ver las entradas',
      all: 'Todas',
      published: 'Publicadas',
      draft: 'Borradores',
    },
    emptyFilter: {
      published: 'Todavía no hay entradas publicadas.',
      draft: 'No hay borradores.',
    },
    edit: (title: string) => `Editar ${title}`,
    columns: { title: 'Entrada', status: 'Estado', date: 'Fecha', actions: 'Acciones' },
    status: { draft: 'Borrador', published: 'Publicada' },
    publishedOn: (date: string) => `Publicada el ${date}`,
    changedOn: (date: string) => `Cambiada el ${date}`,
    view: 'Ver en el sitio',
    form: {
      titleNew: 'Nueva entrada',
      titleEdit: 'Editar entrada',
      title: 'Título',
      titleHint: 'De 3 a 140 caracteres.',
      slug: 'Dirección de la entrada',
      slugHint:
        'Se sugiere desde el título. Solo minúsculas, números y guiones. Si la cambias en una entrada publicada, el enlace anterior deja de servir.',
      slugPreview: (slug: string) => `Se verá en ${shellNavText.paths.blog}/${slug}`,
      summary: 'Resumen',
      summaryHint:
        'Una o dos frases. Sale en la lista y en lo que se comparte. Hasta 300 caracteres.',
      author: 'Nombre del autor',
      authorHint: 'Es el nombre que se muestra. No pongas un correo.',
      authorDefault: 'Equipo de Studiare',
      body: 'Texto en Markdown',
      bodyHint:
        'Usa # para un título, ** para negritas, * para cursivas, - para una lista, > para una cita y [texto](https://dirección) para un enlace. No se admite HTML.',
      counter: (used: number, max: number) => `${String(used)} de ${String(max)} caracteres`,
      previewTitle: 'Vista previa',
      previewEmpty: 'Aquí verás cómo queda el texto mientras escribes.',
      save: 'Guardar',
      saving: 'Guardando',
      publish: 'Publicar',
      unpublish: 'Volver a borrador',
      cancel: 'Cerrar el editor',
      saved: (title: string) => `Se guardó ${title}.`,
      savedDraft: (title: string) => `Se guardó ${title} como borrador.`,
      published: (title: string) => `Se publicó ${title}. Ya se ve en el sitio.`,
      unpublished: (title: string) => `${title} volvió a borrador y ya no se ve en el sitio.`,
      saveFirst: 'Guarda la entrada antes de publicarla.',
      publishNeedsSave: 'Hay cambios sin guardar. Se guardarán antes de publicar.',
      publishConfirm: {
        title: '¿Publicar esta entrada?',
        body: 'Se guarda lo que ves en el editor y cualquiera que abra el blog podrá leerla.',
        confirm: 'Sí, publicar',
      },
      discard: {
        title: '¿Cerrar sin guardar?',
        body: 'Se pierde lo que escribiste desde la última vez que guardaste.',
        confirm: 'Sí, cerrar sin guardar',
        stay: 'Seguir escribiendo',
      },
    },
    // Lo que dice la base cuando algo no cuadra, por su hint
    hints: {
      invalid_slug:
        'La dirección debe tener de 3 a 80 letras minúsculas, números o guiones, sin guiones al inicio, al final ni dobles.',
      invalid_title: 'El título debe tener de 3 a 140 caracteres.',
      invalid_summary: 'El resumen no puede pasar de 300 caracteres.',
      invalid_body: 'El texto es demasiado largo. El máximo es de 60 000 caracteres.',
      invalid_author:
        'El nombre del autor debe tener de 2 a 80 caracteres y no puede llevar una arroba.',
      invalid_status: 'No se entendió el estado de la entrada.',
      slug_taken: 'Esa dirección ya la usa otra entrada. Elige otra.',
      not_found: 'Esa entrada ya no existe. Recarga la lista.',
      incomplete: 'Una entrada publicada necesita resumen y texto.',
    },
    failed: {
      denied: 'Solo un administrador puede editar el blog.',
      network: 'No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.',
      invalid: 'Revisa los datos de la entrada.',
      unavailable:
        'El servidor todavía no tiene activado el blog. Avisa a quien administra la base de datos.',
      unknown: 'No pudimos completar la acción. Inténtalo de nuevo.',
    },
    localErrors: {
      title: 'Escribe un título de 3 a 140 caracteres.',
      slug: 'Escribe una dirección de 3 a 80 letras minúsculas, números o guiones.',
      author: 'Escribe el nombre del autor, de 2 a 80 caracteres y sin arroba.',
    },
  },
} as const;
