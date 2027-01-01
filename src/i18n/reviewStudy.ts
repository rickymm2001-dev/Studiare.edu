// Textos del rediseño de Repasar. El resumen de hoy antes de empezar, la sesión con la tarjeta al centro, el cierre y
// el estado sin tarjetas. Se importan directo, como los de src/i18n/reviewPlan.ts, para no cargar el JavaScript
// inicial. En pregrado nunca dicen racha, sino días seguidos de estudio
import type { CounterKind } from '@/engines/counters';
import type { FsrsRating } from '@/engines/fsrs';
import { plural } from './plural';

const cards = (n: number) => plural(n, 'tarjeta', 'tarjetas');
const count = (n: number) => n.toLocaleString('es-MX');

export const reviewStudyText = {
  description: 'Contesta de memoria y califica. La app decide cuándo la vuelves a ver.',
  loading: 'Preparando tus tarjetas',

  hero: {
    today: (n: number) => (n === 1 ? 'Hoy te toca 1 tarjeta' : `Hoy te tocan ${cards(n)}`),
    due: (n: number) => `Tienes ${cards(n)} por repasar`,
    new: (n: number) => (n === 1 ? 'Tienes 1 tarjeta nueva' : `Tienes ${count(n)} tarjetas nuevas`),
    topic: (n: number) => `Vas a estudiar ${cards(n)}`,
    clearTitle: 'Por hoy no te toca ninguna tarjeta',
    clearBody:
      'Vuelve mañana, o estudia un mazo completo si tienes tiempo. Eso no gasta tus tarjetas de otro día.',
    emptyTitle: 'Aquí no hay tarjetas por ahora',
    emptyBody:
      'Con lo que elegiste no toca ninguna. Prueba otra forma de repasar o marca más mazos.',
    noDecksTitle: 'Elige al menos un mazo',
    noDecksBody: 'No tienes ningún mazo marcado. Marca uno en la lista de tus mazos para empezar.',
    studyMore: 'Estudiar un mazo completo',
    backToToday: 'Volver a lo que toca hoy',
    minutes: (n: number) =>
      n < 1 ? 'Menos de un minuto' : `Unos ${plural(Math.round(n), 'minuto', 'minutos')}`,
    measured: 'a tu ritmo',
    reference: 'estimado general',
  },

  kinds: {
    new: 'Las ves por primera vez',
    learning: 'Las viste hace poco, falta afianzarlas',
    review: 'Ya las conoces, toca recordarlas',
  } satisfies Record<CounterKind, string>,

  modes: {
    today: 'Repasos y nuevas del día',
    due: 'Las que ya conoces y vencieron',
    new: 'Las que nunca has visto',
    topic: 'Todas las del mazo, aunque no toquen',
  },

  /** Con lo de hoy hecho, las que regresan hoy mismo. next es en cuánto, como 10 min */
  returning: {
    waitingTitle: (n: number) =>
      n === 1 ? 'Hoy te regresa 1 tarjeta' : `Hoy te regresan ${cards(n)}`,
    waitingBody: (n: number, next: string) =>
      `${n === 1 ? 'Regresa' : 'La primera regresa'} en ${next}. Mientras, puedes estudiar un mazo completo.`,
    readyTitle: (n: number) => (n === 1 ? 'Ya regresó 1 tarjeta' : `Ya regresaron ${cards(n)}`),
    readyBody: 'Repásalas hoy para que se te queden.',
    readyBodyOne: 'Repásala hoy para que se te quede.',
    laterBody: (n: number, next: string) =>
      n === 1
        ? `La otra regresa en ${next}.`
        : `Las otras ${count(n)} regresan después, la primera en ${next}.`,
    start: (n: number) => `Repasar ${cards(n)}`,
  },

  /** Las barras del plan de hoy miden contra el tope diario, no contra lo que falta */
  planHint: 'Lo que llevas hoy, contra tu tope diario.',
  /** Lo mismo en pregrado. Un 0 de 220 se leía como lo que faltaba por hacer */
  planLimitHint: 'El segundo número es tu límite del día, no lo que te falta.',

  streak: (days: number) => plural(days, 'día seguido de estudio', 'días seguidos de estudio'),

  hard: {
    title: (n: number) =>
      n === 1 ? '1 tarjeta se te olvida seguido' : `${count(n)} tarjetas se te olvidan seguido`,
    body: 'Suele ayudar partirlas en dos o escribirlas con tus palabras.',
    link: 'Verlas en Buscar tarjetas',
  },

  how: {
    title: 'Cómo funciona el repaso',
    summary: 'En tres pasos',
    steps: [
      {
        title: 'Contesta de memoria',
        body: 'Lee la pregunta y piensa la respuesta antes de verla.',
      },
      { title: 'Voltea y compara', body: 'Mira la respuesta y revisa qué tan cerca estuviste.' },
      {
        title: 'Califica qué tan bien la recordaste',
        body: 'Lo que te cuesta regresa pronto. Lo que ya sabes regresa en días o semanas.',
      },
    ],
  },

  empty: {
    decks: 'Crear un mazo',
    files: 'Hacer tarjetas desde un archivo',
  },

  session: {
    think: 'Contéstala en tu mente antes de ver la respuesta.',
    question: 'Pregunta',
    spaceIsGood: 'también es Bien',
    revealed: 'Respuesta a la vista. Califica del 1 al 4.',
    rated: (rating: string, interval: string) => `Calificaste ${rating}. La verás ${interval}.`,
    saveFailed: 'No se pudo guardar tu calificación. Vuelve a elegirla.',
    preparing: 'Preparando tu sesión',
    learning: 'Por aprender',
    edit: 'Editar',
    more: 'Más opciones de la tarjeta',
    suspend: 'Suspender',
    suspended: 'Tarjeta suspendida. Ya no sale al repasar.',
    undo: 'Deshacer',
    undone: 'La tarjeta vuelve a salir al repasar.',
    undoRating: 'Deshacer la última calificación',
    ratingUndone: 'Deshiciste la calificación. Respuesta a la vista, califica del 1 al 4.',
    undoFailed: 'No se pudo deshacer. Intenta de nuevo.',
    actionFailed: 'No se pudo guardar el cambio. Intenta de nuevo.',
    outline: 'Ver el apunte del tema',
    left: (n: number, of: number) =>
      n === 0 ? 'Saliste del repaso.' : `Saliste del repaso, llevas ${count(n)} de ${count(of)}.`,
    resume: 'Seguir',
    last: (rating: string, interval: string) => `La anterior, ${rating}, vuelve ${interval}`,
    forgetsEdit: 'Edítala para hacerla más fácil de recordar.',
    editing: 'Editar esta tarjeta',
    pomodoro: (minutes: number) => `Pomodoro ${count(minutes)} min`,
    pomodoroPause: 'Pausar el Pomodoro',
    pomodoroResume: 'Seguir con el Pomodoro',
    pomodoroLeft: (clock: string) => `Quedan ${clock}`,
  },

  summary: {
    noneTitle: 'No calificaste ninguna tarjeta',
    noneBody: 'Tus tarjetas siguen aquí para cuando quieras empezar.',
    recalled: (n: number, of: number) => `Recordaste ${count(n)} de ${count(of)}`,
    allRecalled: 'Las recordaste todas.',
    againBody: (n: number) =>
      n === 1
        ? 'La que marcaste Otra vez regresa pronto, para que se te quede.'
        : `Las ${count(n)} que marcaste Otra vez regresan pronto, para que se te queden.`,
    chart: 'Cómo calificaste',
    time: 'Tiempo de estudio',
    timeValue: (ms: number) =>
      ms < 60_000 ? 'Menos de 1 min' : `${count(Math.round(ms / 60_000))} min`,
    tomorrow: 'Mañana',
    tomorrowValue: (n: number) => (n === 0 ? 'Sin repasos' : plural(n, 'repaso', 'repasos')),
    calibrating: 'Repasos de mañana',
    calibratingUnit: 'tarjetas estudiadas',
    /** Con pocas tarjetas estudiadas todavía no se dice cuánto toca mañana */
    tomorrowPending: (target: number, have: number) =>
      `Se calcula con ${cards(target)} estudiadas, llevas ${count(have)}`,
    days: 'Constancia',
    left: (n: number) =>
      n === 1 ? 'Te quedó 1 tarjeta en esta sesión.' : `Te quedaron ${cards(n)} en esta sesión.`,
    keepGoing: 'Seguir repasando',
    allDone: 'Ya no te queda nada en esta sesión.',
    backToStudy: 'Volver a Estudio',
  },

  // El editor de tarjeta en su propia pantalla
  editor: {
    newTitle: 'Tarjeta nueva',
    editTitle: 'Editar tarjeta',
    preview: 'Vista previa',
    keepWriting: 'Seguir editando',
    deck: (name: string) => `Mazo ${name}`,
    deckLabel: 'Mazo',
    /** El mazo que se crea al guardar la primera tarjeta de quien todavía no tiene ninguno */
    firstDeck: 'Mis tarjetas',
    deckMissing: (name: string) =>
      `El mazo que buscabas ya no está o no se puede cambiar. La tarjeta se guardará en «${name}».`,
    kind: 'Tipo de tarjeta',
    kinds: {
      basic: 'Pregunta y respuesta',
      basic_reverse: 'En los dos sentidos',
      cloze: 'Con hueco',
    },
    twoCards: 'Se crean dos tarjetas, una por cada lado.',
    question: 'Pregunta',
    answer: 'Respuesta',
    front: 'Frente',
    back: 'Reverso',
    clozeText: 'Texto con hueco',
    extra: 'Nota extra, opcional',
    questionPlaceholder: 'Escribe la pregunta',
    answerPlaceholder: 'Escribe la respuesta',
    frontPlaceholder: 'Escribe el frente',
    backPlaceholder: 'Escribe el reverso',
    clozePlaceholder: 'Escribe una frase completa',
    makeCloze: 'Convertir en hueco',
    clozeHint: 'Selecciona una o varias palabras y presiona el botón.',
    clozeNothing: 'Selecciona primero la palabra que quieres esconder.',
    clozeMade: (word: string) => `Escondiste «${word}».`,
    clozeCount: (n: number) =>
      n === 1
        ? 'Se crea 1 tarjeta.'
        : `Se crean ${count(n)} tarjetas, una por cada número de hueco.`,
    tabKey: 'Tab',
    tabHint: 'pasa a la respuesta',
    ctrlKey: 'Ctrl',
    enterKey: 'Enter',
    enterHintNew: 'guarda y crea otra',
    enterHintEdit: 'guarda los cambios',
    saveAndNew: 'Guardar y crear otra',
    save: 'Guardar tarjeta',
    saved: (n: number) => (n === 1 ? 'Guardaste la tarjeta.' : `Guardaste ${count(n)} tarjetas.`),
    savedChanges: 'Guardaste los cambios.',
    more: 'Ver más tarjetas',
    list: 'En este mazo',
    cloze: 'Con hueco',
    showAnswer: 'Toca para ver la respuesta',
    showQuestion: 'Toca para ver la pregunta',
    previewCard: (n: number, of: number) => `Tarjeta ${count(n)} de ${count(of)}`,
    nextPreview: 'Ver la otra tarjeta',
    removeTitle: '¿Borrar esta tarjeta?',
    removeBody: (preview: string) =>
      `Se borra «${preview}» del mazo y deja de salir al repasar. No se puede deshacer.`,
    remove: 'Borrar tarjeta',
    keep: 'Conservar',
    removed: 'Tarjeta borrada.',
    removeFailed: 'No se pudo borrar la tarjeta. Intenta de nuevo.',
    fromFile: 'Tarjetas desde un archivo',
    missing: 'Esa tarjeta ya no está en tus mazos, o no se puede editar aquí.',
    loading: 'Abriendo tus mazos',
  },
} as const;

/** El orden y los nombres cortos con que se dibuja cómo calificó */
export const RATING_ORDER: readonly FsrsRating[] = ['again', 'hard', 'good', 'easy'];
