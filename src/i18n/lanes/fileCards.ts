// Textos de Tarjetas desde tus archivos (docs/TARJETAS_DESDE_ARCHIVOS.md). Elegir un archivo o pegar un texto, ver
// los pasajes, hacer tarjetas a mano con la frase literal y, con la IA de Max o Ultra, revisar las que propone.
// Registrado en es-MX.ts bajo t.lanes.fileCards. Español de México con trato de tú.
import { fileCardsPaths } from './fileCardsPaths';

const n = (value: number) => value.toLocaleString('es-MX');
const plural = (count: number, one: string, many: string) =>
  `${n(count)} ${count === 1 ? one : many}`;

export const fileCardsLaneText = {
  paths: fileCardsPaths,
  tab: 'Desde archivos',
  title: 'Tarjetas desde tus archivos',
  kicker: 'Estudio',
  description:
    'Sube un PDF, un Word, una presentación o pega un texto. Eliges los pasajes y haces tarjetas con la frase exacta que las respalda.',
  source: {
    title: 'Tu material',
    fileLabel: 'Archivo',
    fileHint: 'PDF, Word (.docx), PowerPoint (.pptx), texto (.txt) o Markdown (.md). Hasta 25 MB.',
    dropText: 'Suelta aquí tu archivo',
    chooseFile: 'Elegir archivo',
    noFileChosen: 'Ningún archivo elegido',
    pasteLabel: 'O pega un texto',
    pasteHint: 'Separa los párrafos con un renglón en blanco.',
    usePasted: 'Usar este texto',
    pastedTitle: 'Texto pegado',
    reading: 'Leyendo tu archivo…',
    privacy:
      'Tu archivo se lee aquí, en tu navegador, y no se sube a ningún lado. Si usas la IA, solo viaja el texto de los pasajes que elijas.',
    another: 'Usar otro archivo o texto',
    loaded: (title: string, passages: number) =>
      `${title}, ${plural(passages, 'pasaje', 'pasajes')}`,
    truncated:
      'Tu archivo era muy largo y se leyó solo una parte. Si te falta algo, divídelo en archivos más cortos.',
    errors: {
      too_large: 'El archivo pesa más de 25 MB. Prueba con uno más ligero o divídelo.',
      too_many_pages: 'El PDF tiene más de 200 páginas. Divídelo en partes más cortas.',
      too_many_slides:
        'La presentación tiene más de 200 diapositivas. Divídela en partes más cortas.',
      legacy_office:
        'Ese es un formato de Office de antes (.doc o .ppt). Guárdalo como .docx o .pptx y vuelve a subirlo.',
      unsupported:
        'Todavía no leemos ese tipo de archivo. Usa PDF, Word (.docx), PowerPoint (.pptx), .txt o .md.',
      corrupt: 'No pudimos abrir el archivo. Puede estar dañado.',
      no_text:
        'Este PDF no tiene texto que se pueda seleccionar, probablemente es un escaneo o una foto. Todavía no lo leemos.',
      empty: 'No encontramos texto en lo que elegiste.',
    },
  },
  deck: {
    label: 'Mazo donde caen tus tarjetas',
    hint: 'Si ya tienes un mazo propio con ese nombre, las tarjetas se juntan ahí.',
    required: 'Escribe el nombre del mazo.',
  },
  passages: {
    title: 'Pasajes',
    intro:
      'Selecciona una frase dentro de un pasaje y pulsa Hacer tarjeta, o márcalos para que la IA proponga tarjetas.',
    origin: {
      page: (from: number, to: number) =>
        from === to ? `Página ${n(from)}` : `Páginas ${n(from)} a ${n(to)}`,
      slide: (from: number, to: number) =>
        from === to ? `Diapositiva ${n(from)}` : `Diapositivas ${n(from)} a ${n(to)}`,
      paragraph: (from: number, to: number) =>
        from === to ? `Párrafo ${n(from)}` : `Párrafos ${n(from)} a ${n(to)}`,
    },
    choose: (origin: string) => `Elegir ${origin} para la IA`,
    chooseAll: 'Elegir todos',
    chooseNone: 'Quitar todos',
    goToAi: 'Ir a la IA',
    chosen: (count: number) => `${plural(count, 'pasaje elegido', 'pasajes elegidos')} para la IA`,
    makeCard: 'Hacer tarjeta',
    makeCardFor: (origin: string) => `Hacer tarjeta con ${origin}`,
  },
  manual: {
    title: 'Tarjeta a mano',
    quoteLabel: 'Frase que la respalda',
    quoteHint: 'Debe estar tal cual en el pasaje. Puedes recortarla para dejar solo lo importante.',
    front: 'Frente',
    back: 'Reverso',
    save: 'Guardar tarjeta',
    saving: 'Guardando…',
    cancel: 'Cancelar',
    quoteNotLiteral: 'La frase no está tal cual en el pasaje. Cópiala del texto de arriba.',
    frontRequired: 'Escribe el frente de la tarjeta.',
    backRequired: 'Escribe el reverso de la tarjeta.',
    saved: (deck: string) =>
      `Tarjeta guardada en el mazo ${deck}. Queda en borrador para que la revises cuando repases.`,
    saveError: 'No pudimos guardar la tarjeta. Intenta de nuevo.',
    savedCount: (count: number) =>
      `${plural(count, 'tarjeta guardada', 'tarjetas guardadas')} de este material`,
  },
  ai: {
    title: 'Proponer tarjetas con IA',
    intro:
      'La IA propone tarjetas solo con los pasajes que elijas. Cada una trae la frase exacta que la respalda, nace en borrador y tú decides si se queda.',
    propose: 'Proponer tarjetas',
    proposing: 'Proponiendo tarjetas…',
    chooseFirst: 'Elige al menos un pasaje para la IA.',
    tooShort: 'Los pasajes elegidos son muy cortos para proponer tarjetas. Elige más texto.',
    cut: (used: number) =>
      `Solo se usan los primeros ${plural(used, 'pasaje', 'pasajes')} elegidos en cada propuesta.`,
    left: (left: number, perDay: number) =>
      left === 0
        ? `Ya usaste tus ${n(perDay)} propuestas de hoy. Vuelven mañana. Mientras, puedes hacer tarjetas a mano.`
        : `Te quedan ${plural(left, 'propuesta', 'propuestas')} hoy de ${n(perDay)}.`,
    simulated: 'IA simulada. Las propuestas salen de reglas y no de un modelo de IA.',
    checking: 'Revisando si tu plan incluye la IA',
    checkFailed:
      'No pudimos comprobar si tu plan incluye la IA. Puedes seguir haciendo tarjetas a mano.',
    retry: 'Volver a comprobar',
    unavailable:
      'La IA no está disponible en este momento. Puedes seguir haciendo tarjetas a mano y volver a intentarlo más tarde.',
    failed:
      'No salieron propuestas esta vez. Tus pasajes siguen aquí y puedes hacer tarjetas a mano.',
    locked: {
      id: 'ia-archivos-cerrada',
      title: 'Las tarjetas con IA son de Max y Ultra',
      intro:
        'Con Max o Ultra, la IA lee los pasajes que elijas y te propone tarjetas para revisar.',
      points: [
        'Propuestas con la frase exacta de tu material',
        'Tú apruebas, editas o descartas cada una',
      ] as readonly string[],
      cta: 'Ver planes',
      kept: 'Hacer tarjetas a mano desde tus archivos sigue abierto para ti.',
    },
    results: {
      title: 'Tarjetas propuestas',
      summary: (count: number) => plural(count, 'tarjeta propuesta', 'tarjetas propuestas'),
      pending: (count: number) => `${plural(count, 'pendiente', 'pendientes')} de revisar`,
      nothing:
        'No salieron tarjetas de estos pasajes. Prueba con pasajes con datos concretos, como definiciones o pasos de un proceso.',
      label: 'Generada por IA, no validada',
      quote: 'Frase de tu material que la respalda',
      kinds: { basic: 'Pregunta y respuesta', cloze: 'Con huecos' },
      approve: 'Aprobar',
      approveNumber: (index: number) => `Aprobar la tarjeta ${n(index)}`,
      discard: 'Descartar',
      discardNumber: (index: number) => `Descartar la tarjeta ${n(index)}`,
      approveAll: 'Aprobar las pendientes',
      discardAll: 'Descartar las pendientes',
      edit: 'Editar antes de aprobar',
      editedIssues: 'Tu edición agrega algo que la frase no dice. Revísalo antes de aprobar.',
      approved: 'Aprobada, guardada en borrador',
      discarded: 'Descartada',
      duplicate: 'Ya tienes una tarjeta igual o muy parecida.',
      saveError: 'No pudimos guardar esta tarjeta. Intenta de nuevo.',
      again: 'Proponer con otros pasajes',
    },
  },
} as const;
