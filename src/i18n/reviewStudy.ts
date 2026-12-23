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

  /** Las barras del plan de hoy miden contra el tope diario, no contra lo que falta */
  planHint: 'Lo que llevas hoy, contra tu tope diario.',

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
    days: 'Constancia',
    left: (n: number) =>
      n === 1 ? 'Te quedó 1 tarjeta en esta sesión.' : `Te quedaron ${cards(n)} en esta sesión.`,
    keepGoing: 'Seguir repasando',
    allDone: 'Ya no te queda nada en esta sesión.',
  },
} as const;

/** El orden y los nombres cortos con que se dibuja cómo calificó */
export const RATING_ORDER: readonly FsrsRating[] = ['again', 'hard', 'good', 'easy'];
