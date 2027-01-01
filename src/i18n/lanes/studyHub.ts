// Textos de Repasar y Mazos en una sola pantalla, detrás de la bandera studyHub (rediseño de interiores). Los importa la
// pantalla directo y no pasan por es-MX.ts, así no cargan al arrancar. Español de México con trato de tú
import { formatCount as count, plural } from '../plural';

const cards = (n: number) => plural(n, 'tarjeta', 'tarjetas');

export const studyHubText = {
  loading: 'Cargando tus mazos',
  tabsLabel: 'Secciones de estudio',

  search: {
    label: 'Buscar un mazo o una tarjeta',
    placeholder: 'Busca mazo o tarjeta',
    open: 'Filtros',
    close: 'Ver mis mazos',
    filtersLabel: 'Filtros de la búsqueda',
    allDecks: 'Todos los mazos',
    more: 'Más filtros',
    leech: 'Se te olvidan seguido',
    sort: 'Ordenar por',
    sorts: {
      created: 'Lo más nuevo',
      deck: 'Mazo',
      lapses: 'Más fallos primero',
    },
    decksFound: (n: number) => plural(n, 'mazo', 'mazos'),
    cardsFound: (n: number) => cards(n),
    openDeck: (name: string) => `Abrir el mazo ${name}`,
    answer: (text: string) => `Responde ${text}`,
    none: 'Ninguna tarjeta cumple esta búsqueda',
    noneBody: 'Prueba con otra palabra o quita algún filtro.',
    list: 'Tarjetas encontradas',
  },

  today: {
    title: (n: number) => (n === 1 ? 'Hoy te toca 1 tarjeta' : `Hoy te tocan ${cards(n)}`),
    minutes: (n: number, measured: boolean) => {
      const time =
        n < 1 ? 'Menos de un minuto' : `Unos ${plural(Math.round(n), 'minuto', 'minutos')}`;
      return `${time}, ${measured ? 'a tu ritmo' : 'estimado general'}`;
    },
    figures: 'Qué te toca hoy',
    kinds: { new: 'Nuevas', learning: 'Por aprender', review: 'Por repasar' },
    start: (n: number) => `Repasar ${cards(n)}`,
    other: 'Otras formas de repasar',
    onlyReviews: (n: number) => `Solo repasos, ${count(n)}`,
    onlyNew: (n: number) => `Solo nuevas, ${count(n)}`,
    overdue: 'Atrasadas y cambio de fechas',
    /** Lo hecho hoy. Sin límite de nuevas no se cuentan aparte */
    done: (done: number, fresh: number | null) =>
      done === 0
        ? 'Hoy todavía no repasas.'
        : fresh === null || fresh === 0
          ? `Hoy llevas ${cards(done)}.`
          : `Hoy llevas ${cards(done)}, ${plural(fresh, 'nueva', 'nuevas')}.`,
    /** El tope diario, dicho como tope. Un 0 de 220 se leía como lo que faltaba por hacer */
    limit: (target: number, fresh: number | null) =>
      fresh === null || fresh === 0
        ? `Tu límite del día es de ${cards(target)}.`
        : `Tu límite del día es de ${cards(target)}, ${plural(fresh, 'de ellas nueva', 'de ellas nuevas')}.`,
    streak: (n: number) => plural(n, 'día seguido', 'días seguidos'),
    /** Verlas enseña también las de mazos en pausa, así que se dice cuando aquí no se contaron */
    hard: (n: number, pausedApart: boolean) => {
      const said =
        n === 1 ? '1 tarjeta se te olvida seguido' : `${count(n)} tarjetas se te olvidan seguido`;
      return pausedApart ? `${said}, sin contar las de mazos en pausa` : said;
    },
    hardOpen: 'Verlas',
    clearTitle: 'Por hoy no te toca ninguna tarjeta',
    clearBody: 'Vuelve mañana, o estudia un mazo completo. Eso no gasta tus tarjetas de otro día.',
    studyDeck: 'Estudiar un mazo completo',
    suspendedTitle: 'Todas tus tarjetas están suspendidas',
    suspendedBody: 'Reanuda las que quieras volver a ver en tu repaso.',
    suspendedOpen: 'Ver las suspendidas',
    lockedTitle: 'Para repasar necesitas un curso activo',
    lockedBody: 'Tus mazos se quedan aquí para que los consultes.',
    store: 'Ir a la tienda',
    emptyTitle: 'Todavía no tienes tarjetas',
    emptyBody: 'Salen solas de tus clases y de tus apuntes. También puedes escribirlas tú.',
    emptyCourses: 'Ir a Mis cursos',
    emptyOutlines: 'Ir a Apuntes',
    emptyDeck: 'Crear un mazo',
  },

  decks: {
    title: 'Tus mazos',
    /** Grupo que arma la pantalla con los mazos sueltos del alumno. No es un mazo guardado */
    mine: 'Mis tarjetas',
    due: (n: number) => (n === 1 ? '1 toca hoy' : `${count(n)} tocan hoy`),
    waiting: (n: number) => `${plural(n, 'nueva', 'nuevas')} por empezar`,
    inside: (n: number) => plural(n, 'mazo', 'mazos'),
    clear: (n: number) => `Al día, ${cards(n)}`,
    none: 'Sin tarjetas todavía',
    review: 'Repasar',
    reviewOf: (name: string) => `Repasar ${name}`,
    studyAll: 'Estudiar todo',
    studyAllOf: (name: string) => `Estudiar todo ${name}`,
    more: (name: string) => `Más opciones de ${name}`,
    expand: (name: string) => `Mostrar los mazos de ${name}`,
    collapse: (name: string) => `Ocultar los mazos de ${name}`,
    addCard: 'Tarjeta',
    addCardLabel: 'Agregar una tarjeta',
    addDeck: 'Mazo',
    addDeckLabel: 'Agregar un mazo',
    empty: 'Aquí van a aparecer tus mazos.',
    /** Un mazo en pausa no está al día, así que solo dice cuántas tiene */
    held: (n: number) => cards(n),
  },

  /** El estado de cada mazo, con las banderas studyHub y reviewEventsV2 prendidas */
  states: {
    filter: 'Ver mazos por estado',
    all: 'Todos',
    names: {
      active: 'Activo',
      maintenance: 'En mantenimiento',
      paused: 'En pausa',
      low: 'Sin prioridad',
    },
    plurals: {
      active: 'Activos',
      maintenance: 'En mantenimiento',
      paused: 'En pausa',
      low: 'Sin prioridad',
    },
    meaning: {
      active: 'Te llegan nuevas y repasos todos los días.',
      maintenance: 'Solo te llegan repasos, para no olvidar lo que ya sabes.',
      paused: 'No te llega nada hasta que lo vuelvas a activar.',
      low: 'Te llegan al final, después de tus mazos activos.',
    },
    menu: 'Estado del mazo',
    of: (name: string, state: string) => `Estado de ${name}, ${state}`,
    help: (state: string) => `Qué significa ${state}`,
    none: {
      active: 'No tienes mazos activos.',
      maintenance: 'No tienes mazos en mantenimiento.',
      paused: 'No tienes mazos en pausa.',
      low: 'No tienes mazos sin prioridad.',
    },
    noneHint: 'Abre un mazo para cambiar su estado.',
    moved: (name: string, state: string) => `Moviste ${name} a ${state}.`,
    undo: 'Deshacer',
    undone: (name: string, state: string) => `${name} regresó a ${state}.`,
    failed: 'No se pudo cambiar el estado. Intenta de nuevo.',
    /** Un curso con clases en varios estados */
    some: (n: number, of: number) =>
      n === 1
        ? `Así está 1 de sus ${count(of)} mazos.`
        : `Así están ${count(n)} de sus ${count(of)} mazos.`,
    whole: 'La cifra de hoy y Repasar son de todos sus mazos, no solo de los que están así.',
    /** Hay tarjetas y ninguna puede llegar por el estado de sus mazos */
    held: {
      paused: {
        title: 'Todos tus mazos están en pausa',
        body: 'No te llega ninguna tarjeta hasta que actives alguno en tu lista de mazos.',
      },
      maintenance: {
        title: 'Tus mazos están en mantenimiento',
        body: 'Ahí solo llegan repasos y lo que tienes son tarjetas nuevas. Te van a llegar cuando actives alguno en tu lista de mazos.',
      },
      mixed: {
        title: 'Tus mazos están en mantenimiento o en pausa',
        body: 'En mantenimiento solo llegan repasos y en pausa no llega nada. Activa alguno en tu lista de mazos para que te lleguen tarjetas.',
      },
    },
  },

  deck: {
    label: (name: string) => `Mazo ${name}`,
    close: 'Cerrar el mazo',
    due: (due: number, total: number) =>
      due === 1 ? `1 toca hoy de ${count(total)}` : `${count(due)} tocan hoy de ${count(total)}`,
    seen: (seen: number, total: number) => `${count(seen)} de ${count(total)} vistas`,
    /** Un mazo dentro de otro se repasa con el de arriba */
    within: (name: string) => `Se repasa junto con ${name}.`,
    addCard: 'Agregar tarjeta',
    search: 'Buscar tarjetas de este mazo',
    editCards: 'Editar tarjetas',
    organize: 'Organizar',
    download: 'Descargar en CSV',
    downloadEmpty: 'Este mazo no tiene tarjetas tuyas para descargar.',
    downloadError: 'No se pudo preparar el archivo. Intenta de nuevo.',
    downloaded: (n: number) => `Descargaste ${plural(n, 'nota', 'notas')}.`,
    remove: 'Eliminar mazo',
    /** n son las tarjetas que se van con él e inside los mazos que tiene adentro */
    removeBody: (n: number, inside: number) => {
      const gone = [
        ...(n > 0 ? [cards(n)] : []),
        ...(inside > 0 ? [plural(inside, 'mazo de adentro', 'mazos de adentro')] : []),
      ];
      return gone.length === 0
        ? 'Está vacío, así que no pierdes ninguna tarjeta.'
        : `También se van ${gone.join(' y ')}.`;
    },
    keep: 'Conservar',
    removed: (name: string) => `Eliminaste ${name}.`,
  },

  card: {
    label: 'Tarjeta abierta',
    move: 'Mover a otro mazo',
    moveTo: 'Mover a',
    moveHere: 'Mover aquí',
    moved: 'Tarjeta movida.',
    moveError: 'No se pudo mover. Intenta de nuevo.',
    remove: 'Eliminar tarjeta',
    removeTitle: '¿Eliminar esta tarjeta?',
    removeBody:
      'Sale de tu mazo junto con las que salen de la misma nota. Tus repasos de antes se quedan en tu historial.',
    keep: 'Conservar',
    removed: 'Tarjeta eliminada.',
    removeError: 'No se pudo eliminar. Intenta de nuevo.',
    more: 'Más opciones de la tarjeta',
    resetTitle: '¿Reiniciar esta tarjeta?',
    resetBody: 'Vuelve a ser nueva. Sus repasos de antes se quedan en tu historial.',
    reset: 'Reiniciar tarjeta',
  },

  menu: {
    label: 'Más opciones',
    import: 'Subir un mazo',
    export: 'Exportar mis tarjetas',
    ai: 'Tarjetas con IA',
    files: 'Tarjetas desde un archivo',
    settings: 'Ajustes del repaso',
  },

  drawers: {
    close: 'Cerrar',
    loading: 'Cargando',
    cancel: 'Cancelar',
    addDeck: 'Agregar mazo',
    addDeckHint: 'Tus mazos son privados y solo los ves tú.',
    createDeck: 'Crear mazo',
    creating: 'Creando…',
    created: (name: string) => `Creaste ${name}.`,
    organize: (name: string) => `Organizar ${name}`,
    exportEmpty: 'Todavía no tienes mazos propios para exportar.',
  },
} as const;
