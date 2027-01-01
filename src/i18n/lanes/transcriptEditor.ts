// Textos del apartado Transcripción del editor de clase del instructor (docs/TRANSCRIPCION.md). Registrado en es-MX.ts
// bajo t.lanes.transcriptEditor. Vive aparte del carril de paneles para que solo lo cargue el apartado, que llega con
// carga diferida y tras la bandera lessonTranscript. Español de México con trato de tú
import type { TranscriptHint } from '@/data/instructor/transcript';

export const transcriptEditorLaneText = {
  title: 'Transcripción',
  description:
    'Sube los subtítulos de la clase en VTT o SRT, o pega el texto. Revisa cada frase y su minuto, guarda y publica. El alumno solo la ve publicada y con acceso a la clase.',
  loading: 'Cargando la transcripción',
  partLabel: 'Parte del video',
  partOption: (part: number) => `Parte ${String(part)}`,
  switchBody: 'Si cambias de parte se pierde lo que no has guardado en esta.',
  switchLeave: 'Cambiar sin guardar',
  state: {
    none: 'Esta parte todavía no tiene transcripción.',
    published: 'Publicada',
    draft: 'Borrador',
    corrected: 'Corregida',
    uncorrected: 'Sin corregir',
    sourceUpload: 'Subida por ti',
    sourceAuto: 'Automática',
    uncorrectedHint:
      'Mientras no la corrijas, el alumno ve el aviso «Transcripción automática sin corregir». Al guardar correcciones el aviso se quita.',
    // Vale igual si se puso un video nuevo o se regresó el anterior, si lo hizo otra persona o el reloj de videos, y si la
    // transcripción nunca se había publicado
    videoChanged: 'Cambió el video',
    videoChangedHint:
      'El video de esta parte cambió. La transcripción quedó en borrador y sin corregir porque sus tiempos son del video anterior. Revisa que cuadren y publícala.',
  },
  importTitle: 'Subir o pegar',
  fileLabel: 'Archivo de subtítulos',
  fileHint:
    'VTT o SRT, como los que exporta tu programa de video o YouTube. También sirve un .txt.',
  fileChoose: 'Elegir archivo',
  fileNone: 'Ningún archivo elegido',
  fileTooBig: 'El archivo es muy grande. Sube uno de menos de 3 MB.',
  fileUnreadable: 'No pudimos leer ese archivo. Revisa que sea texto, VTT o SRT.',
  pasteLabel: 'O pega el texto',
  pasteHint:
    'Una frase por renglón. Si un renglón empieza con su minuto, como 0:15 o [01:02:03], se usa. Si no, va después del anterior y luego lo corriges.',
  pasteRead: 'Leer el texto pegado',
  parsed: (count: number, skipped: number) =>
    `Leímos ${count.toLocaleString('es-MX')} ${count === 1 ? 'frase' : 'frases'}${
      skipped > 0
        ? ` y descartamos ${skipped.toLocaleString('es-MX')} sin texto o sin minuto válido`
        : ''
    }. Revísalas y guarda el borrador.`,
  parseErrors: {
    empty: 'No encontramos ninguna frase con texto.',
    too_many: 'Son más de 4,000 frases. Divide la clase en partes.',
    too_large: 'El texto es muy grande. Divide la clase en partes.',
  },
  replaceWarning:
    'Lo que subas reemplaza la transcripción de esta parte y la deja en borrador hasta que la publiques.',
  listTitle: (count: number) =>
    count === 1 ? '1 frase' : `${count.toLocaleString('es-MX')} frases`,
  listLabel: 'Frases de la transcripción',
  startLabel: (index: number) => `Minuto de la frase ${String(index + 1)}`,
  textLabel: (index: number) => `Texto de la frase ${String(index + 1)}`,
  startHint: 'Como 1:05 o 1:02:03',
  remove: 'Quitar',
  removeFor: (index: number) => `Quitar la frase ${String(index + 1)}`,
  add: 'Agregar una frase al final',
  pageLabel: (from: number, to: number, total: number) =>
    `Frases ${from.toLocaleString('es-MX')} a ${to.toLocaleString('es-MX')} de ${total.toLocaleString('es-MX')}`,
  previous: 'Anteriores',
  next: 'Siguientes',
  saveUpload: 'Guardar borrador',
  saveEdit: 'Guardar correcciones',
  saving: 'Guardando',
  saved: 'Transcripción guardada.',
  savedEdit: 'Correcciones guardadas. La transcripción queda como corregida.',
  discard: 'Descartar cambios',
  unsaved: 'Tienes cambios sin guardar.',
  publish: 'Publicar',
  unpublish: 'Regresar a borrador',
  publishing: 'Guardando',
  publishedNote: 'Publicada. Los alumnos con acceso ya la ven.',
  unpublishedNote: 'Regresó a borrador. Los alumnos ya no la ven.',
  saveBeforePublish: 'Guarda tus cambios antes de publicar.',
  problems: {
    none_left: 'Agrega al menos una frase.',
    too_many: 'Son más de 4,000 frases. Divide la clase en partes.',
    empty_text: (index: number) => `La frase ${String(index + 1)} no tiene texto.`,
    too_long: (index: number) =>
      `La frase ${String(index + 1)} pasa de 500 caracteres. Pártela en dos.`,
    has_html: (index: number) => `La frase ${String(index + 1)} lleva < o >. Quítalos.`,
    bad_time: (index: number) =>
      `El minuto de la frase ${String(index + 1)} no vale. Escríbelo como 1:05.`,
    out_of_order: (index: number) => `La frase ${String(index + 1)} va antes que la anterior.`,
  },
  failed: {
    not_instructor: 'Solo el instructor de esta materia o el admin editan su transcripción.',
    not_found: 'No encontramos esta clase.',
    no_session: 'Tu sesión terminó. Vuelve a entrar.',
    network: 'No pudimos conectar. Revisa tu conexión e intenta de nuevo.',
    invalid: 'El servidor no aceptó la transcripción. Revisa las frases.',
    unknown: 'Algo salió mal. Intenta de nuevo.',
    unavailable:
      'La transcripción todavía no está activa en el servidor. Pídele al admin que la active.',
  },
  hints: {
    invalid_segments: 'Alguna frase no tiene minuto o texto.',
    empty_transcript: 'Agrega al menos una frase.',
    too_many_segments: 'Son más de 4,000 frases. Divide la clase en partes.',
    invalid_time: 'Algún minuto no vale. Revisa que el fin no vaya antes del inicio.',
    segment_order: 'Las frases deben ir en orden de minuto.',
    segment_empty: 'Alguna frase no tiene texto.',
    segment_too_long: 'Alguna frase pasa de 500 caracteres.',
    segment_html: 'El texto no lleva < ni >.',
    invalid_source: 'El origen de la transcripción no vale.',
    invalid_part: 'La parte debe ir de 1 a 20.',
    no_transcript: 'Guarda la transcripción antes de publicarla.',
    not_found: 'No encontramos esta clase.',
  } satisfies Record<TranscriptHint, string>,
  retry: 'Volver a intentar',
} as const;
