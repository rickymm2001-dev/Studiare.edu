// Textos de la guía de apuntes. Carga por demanda, solo con la guía. Los ejemplos no son de medicina a propósito, porque
// nada médico se escribe sin su fuente. Son los mismos de la ayuda de marcas de la clase. Español de México, trato de tú

/** Una línea del ejemplo. depth es cuánta sangría lleva */
export interface GuideLine {
  text: string;
  depth: number;
}

interface GuideTopicText {
  key: string;
  group: 'buttons' | 'marks' | 'keys';
  /** Lo que se escribe en el editor. Solo en las marcas */
  mark?: string;
  name: string;
  body: string;
  /** Lo que se escribe solo en la demostración. Sin líneas no hay demostración */
  lines: readonly GuideLine[];
  /** Cómo queda la línea al pulsar el botón. Las tarjetas salen de aquí */
  after?: string;
  /** Qué pasa cuando no sale una tarjeta */
  outcome?: string;
  keys?: readonly { keys: readonly string[]; does: string }[];
}

const line = (text: string, depth = 0): GuideLine => ({ text, depth });

export const outlinesGuideText = {
  title: 'Guía de apuntes',
  description: 'Mira cómo una línea se vuelve tarjeta y pruébalo aquí mismo.',
  back: 'Todos los apuntes',
  topicsLabel: 'Temas de la guía',
  groups: { buttons: 'Botones', marks: 'Marcas al escribir', keys: 'Teclado' },
  topics: [
    {
      key: 'tarjeta',
      group: 'buttons',
      name: 'Tarjeta',
      body: 'Escribe una línea y pulsa Tarjeta. La línea se parte en los dos puntos y se vuelve pregunta y respuesta. No necesitas saber ninguna marca.',
      lines: [line('Capital de Francia: París')],
      after: 'Capital de Francia >> París',
    },
    {
      key: 'duda',
      group: 'buttons',
      name: 'Guardar duda',
      body: 'Está en los apuntes de cada clase. Guarda la línea donde escribes en Mis dudas, para mandarla después a tu instructor.',
      lines: [line('¿Esto viene en el parcial?')],
      outcome: 'La línea se queda en tus apuntes y también en Mis dudas.',
    },
    {
      key: 'minuto',
      group: 'buttons',
      name: 'Minuto',
      body: 'Cuando guardas una duda con el video abierto, la línea recuerda en qué minuto ibas. El minuto aparece junto a la línea y te regresa a ese momento de la clase.',
      lines: [line('Volver a ver esta parte')],
      outcome: 'Al abrir el apunte, cada minuto está junto a su línea y te lleva a la clase.',
    },
    {
      key: 'practicar',
      group: 'buttons',
      name: 'Practicar',
      body: 'Abre Repasar con el mazo de tu apunte. Ves la pregunta, contestas de memoria y dices qué tan bien te fue. Con eso se decide cuándo te vuelve a salir.',
      lines: [line('Hola >> Hello')],
    },
    {
      key: 'pregunta',
      group: 'marks',
      mark: '>>',
      name: 'Pregunta y respuesta',
      body: 'Lo de la izquierda es la pregunta y lo de la derecha es la respuesta.',
      lines: [line('Capital de Francia >> París')],
    },
    {
      key: 'dos-sentidos',
      group: 'marks',
      mark: '::',
      name: 'En los dos sentidos',
      body: 'Salen dos tarjetas, una para cada lado. Sirve para palabras y sus significados.',
      lines: [line('Hola :: Hello')],
    },
    {
      key: 'hueco',
      group: 'marks',
      mark: '{{ }}',
      name: 'Con hueco',
      body: 'Esconde lo que va entre las llaves. Puedes poner varios huecos en una línea y cada uno es una tarjeta.',
      lines: [line('La capital de Francia es {{París}}')],
    },
    {
      key: 'respuesta-abajo',
      group: 'marks',
      mark: '>>>',
      name: 'Respuesta abajo',
      body: 'Para respuestas de varias líneas. La respuesta son las líneas que metes debajo con Tab.',
      lines: [
        line('Estaciones del año >>>'),
        line('Primavera', 1),
        line('Verano', 1),
        line('Otoño', 1),
        line('Invierno', 1),
      ],
    },
    {
      key: 'etiqueta',
      group: 'marks',
      mark: '#',
      name: 'Etiqueta',
      body: 'Pasa a la tarjeta de esa línea y a las de todo lo que cuelga de ella. Después encuentras juntas todas las que la llevan.',
      lines: [line('Capital de Italia >> Roma #parcial1')],
    },
    {
      key: 'enlace',
      group: 'marks',
      mark: '[[ ]]',
      name: 'Enlace a otro apunte',
      body: 'Escribe el título de otro apunte entre corchetes y los dos quedan unidos.',
      lines: [line('Ver también [[Capitales de América]]')],
      outcome:
        'El enlace aparece a un lado del apunte, en Enlaces. Si ese apunte no existe, ahí mismo lo creas.',
    },
    {
      key: 'teclado',
      group: 'keys',
      name: 'Teclas del editor',
      body: 'Con estas teclas escribes en esquema sin soltar el teclado.',
      lines: [],
      keys: [
        { keys: ['Enter'], does: 'Empieza otra línea' },
        { keys: ['Tab'], does: 'Mete la línea en la de arriba' },
        { keys: ['Shift', 'Tab'], does: 'Saca la línea un nivel' },
        { keys: ['Esc'], does: 'Sale del editor hacia los botones' },
      ],
    },
  ] satisfies readonly GuideTopicText[] as readonly GuideTopicText[],
  demo: {
    writing: 'Lo que escribes',
    pressed: 'Pulsas Tarjeta y la línea queda así',
    cards: 'La tarjeta que sale',
    manyCards: 'Las tarjetas que salen',
    outcome: 'Lo que pasa',
    again: 'Ver otra vez',
    tags: 'Etiquetas',
  },
  practice: {
    title: 'Práctica, no se guarda',
    hint: 'Escribe como en tus apuntes. Una línea con dos espacios al inicio queda debajo de la anterior.',
    label: 'Tu práctica',
    placeholder: 'Capital de Francia >> París',
    none: 'Todavía no sale ninguna tarjeta.',
    count: (n: number) =>
      n === 1
        ? 'Sale 1 tarjeta de lo que escribiste.'
        : `Salen ${n} tarjetas de lo que escribiste.`,
    clear: 'Limpiar',
    useInLesson: 'Usarlo en mi clase',
    challenges: 'Prueba estas cuatro',
    done: 'Hecho',
    items: {
      question: { name: 'Haz una pregunta con su respuesta', mark: '>>' },
      cloze: { name: 'Esconde una palabra', mark: '{{ }}' },
      both: { name: 'Haz una tarjeta en los dos sentidos', mark: '::' },
      tag: { name: 'Ponle una etiqueta', mark: '#' },
    },
  },
} as const;

export type GuideTopic = GuideTopicText;
export type GuideChallenge = keyof typeof outlinesGuideText.practice.items;
