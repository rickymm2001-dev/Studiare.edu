// Textos de la mudanza de los videos a Bunny, en Cursos y precios. Español de México con trato de tú, sin signos de
// exclamación y sin dos puntos en la prosa
import { rateLimitedText } from './rateLimited';

export const videoMovesText = {
  title: 'Pasar los videos a Bunny',
  summary: 'Sube los originales y cámbialos uno por uno',
  close: 'Cerrar los videos de Bunny',
  loading: 'Cargando los videos',
  unavailable: 'Esta herramienta llega con la próxima actualización del servidor.',
  forbidden: 'Tu sesión no alcanza para esto. Confirma tu segundo factor y vuelve a intentar.',
  failed: 'No se pudo cargar la lista. Vuelve a intentar en un momento.',
  retry: 'Intentar de nuevo',
  intro:
    'Cada clase sigue con su video de YouTube hasta que Bunny termina de procesar el nuevo y su duración cuadra. Entonces se cambia sola. Si algo sale mal, la clase se queda como estaba.',
  count: (moved: number, total: number) =>
    `${String(moved)} de ${String(total)} videos ya se ven desde Bunny`,
  listLabel: 'Lista de videos',
  listHint:
    'El archivo VIDEOS-PARA-BUNNY.csv. Sirve para reconocer cada video por su título de YouTube. Se lee aquí y no se sube a ningún lado.',
  listChoose: 'Elegir lista',
  listNone: 'Ninguna lista elegida',
  listRead: (n: number) => `Lista leída con ${String(n)} videos.`,
  listBad: 'Ese archivo no es la lista de videos. Busca VIDEOS-PARA-BUNNY.csv.',
  filesLabel: 'Videos originales',
  filesHint:
    'Puedes elegir muchos a la vez. No cambies el nombre con el que los bajó YouTube Studio.',
  filesChoose: 'Elegir videos',
  filesNone: 'Ningún video elegido',
  filesChosen: (n: number) => (n === 1 ? '1 video elegido' : `${String(n)} videos elegidos`),
  matched: (n: number) =>
    n === 1 ? '1 clase lista para subir' : `${String(n)} clases listas para subir`,
  unmatchedTitle: 'Archivos que no se reconocieron',
  unmatchedHint: 'Búscales su clase en la lista de abajo y elige el archivo ahí.',
  start: (n: number) => (n === 1 ? 'Subir 1 video' : `Subir ${String(n)} videos`),
  stop: 'Detener',
  stopping: 'Deteniendo',
  running: (current: number, total: number, percent: number) =>
    `Subiendo ${String(current)} de ${String(total)}, ${String(percent)} por ciento del actual`,
  keepOpen:
    'Deja esta página abierta mientras suben. Si se cierra, lo que ya subió completo no se pierde, y el que iba a medias sigue donde iba si eliges el mismo archivo antes de 6 horas.',
  done: 'Terminó la subida. Lo que sigue en proceso se cambia solo, aunque cierres esta página.',
  stopped: 'Se detuvo la subida. Lo que ya subió completo sigue su camino.',
  blocked: {
    not_configured:
      'La subida de video no está configurada en el servidor. Revisa los secretos de Bunny.',
    unauthorized: 'Tu sesión terminó. Entra otra vez y sigue donde te quedaste.',
    forbidden: 'Tu cuenta no puede subir video a esta clase.',
    rate_limited:
      'Se llegó al tope de subidas por hora. Los videos que faltan siguen listos. Espera un rato y vuelve a subirlos.',
  },
  filterLabel: 'Mostrar',
  filters: {
    all: 'Todos',
    todo: 'Siguen en YouTube',
    moving: 'En proceso',
    attention: 'Necesitan que los revises',
    moved: 'Ya en Bunny',
  },
  empty: 'No hay videos en este grupo.',
  caption: 'Videos de las clases',
  colLesson: 'Clase',
  colCourse: 'Curso',
  colLength: 'Duración',
  colState: 'Estado',
  colActions: 'Acciones',
  lesson: (title: string, part: number) => `${title}, video ${String(part)}`,
  hidden: 'No publicada',
  noLength: 'Sin dato',
  /** La parte o la clase guardan una duración que ninguna clase tiene */
  oddLength: (length: string) =>
    `Hay guardada una duración de ${length}, que no parece correcta. Corrígela antes de pasar este video.`,
  states: {
    youtube: 'En YouTube',
    ready: (file: string) => `Listo para subir, ${file}`,
    queued: 'En la fila',
    uploading: 'Subiendo',
    uploadFailed: 'No subió completo. Se puede reintentar',
    rejected:
      'El archivo pesa más de lo permitido o no es un tipo de video que se acepte. Elige otro',
    processing: 'Bunny lo está procesando',
    review: (measured: string, expected: string) =>
      `Dura ${measured} y el de antes ${expected}. Revisa que sea el correcto`,
    reviewUnknown: 'Listo, pero no se sabe cuánto dura y sin eso no se puede poner',
    failed: 'Bunny no pudo procesarlo. Súbelo otra vez',
    reverted: 'Regresado al anterior',
    live: 'En Bunny',
  },
  choose: 'Elegir archivo',
  chooseFor: (what: string) => `Archivo de ${what}`,
  none: 'Sin archivo',
  confirm: 'Es el correcto',
  confirmFor: (what: string) => `Poner el nuevo de ${what}`,
  cancel: 'Dejar el anterior',
  cancelFor: (what: string) => `Dejar el anterior de ${what}`,
  restore: 'Regresar al anterior',
  restoreFor: (what: string) => `Regresar al anterior de ${what}`,
  youtube: 'Regresar a YouTube',
  youtubeFor: (what: string) => `Regresar a YouTube ${what}`,
  again: 'Volver a poner el de Bunny',
  againFor: (what: string) => `Volver a poner el de Bunny de ${what}`,
  actionDone: (what: string) => `Listo, ${what} quedó actualizado.`,
  actionFailed: {
    unavailable: 'Falta publicar la función lesson-video-status en el servidor.',
    not_configured: 'Bunny no está configurado en el servidor. Revisa sus secretos.',
    forbidden: 'Tu cuenta no puede cambiar el video de esta clase.',
    unauthorized: 'Tu sesión terminó. Entra otra vez.',
    provider: 'Bunny no contestó. Inténtalo en unos minutos.',
    rate_limited: rateLimitedText,
    conflict: 'Ese video cambió mientras tanto. Revisa su estado y vuelve a intentar.',
    no_duration:
      'Bunny no dice cuánto dura ese video, así que no se puso. Revisa en unos minutos o súbelo otra vez.',
    previous_gone:
      'El video anterior ya no está en Bunny, así que no se cambió nada. Si aparece la opción, regresa a YouTube.',
    failed: 'No se pudo hacer el cambio. Revisa tu internet e inténtalo de nuevo.',
  },
} as const;
