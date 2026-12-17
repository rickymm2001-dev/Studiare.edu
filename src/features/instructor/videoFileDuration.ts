// Lee cuánto dura un archivo de video antes de subirlo, en el navegador del instructor. Sirve para llenar sola la
// duración de la clase, que es de donde sale el porcentaje de avance del alumno. No sube ni manda nada. Si el navegador
// no puede leer ese formato, contesta null y la duración se escribe a mano

/** Lo más que se espera a que el navegador lea el encabezado del archivo */
const DEFAULT_TIMEOUT_MS = 15_000;

export type ReadVideoDuration = (file: Blob) => Promise<number | null>;

export interface DurationOptions {
  timeoutMs?: number;
  /** Solo cambia en pruebas */
  createVideo?: () => HTMLVideoElement;
}

/** Segundos enteros que dura el video, o null si no se pudo saber. Nunca lanza */
export function readVideoDuration(
  file: Blob,
  options: DurationOptions = {},
): Promise<number | null> {
  return new Promise((resolve) => {
    let url: string | null = null;
    let video: HTMLVideoElement | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;
    const finish = (seconds: number | null) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      if (video) {
        video.onloadedmetadata = null;
        video.onerror = null;
        // Soltar el archivo. Sin esto el navegador lo sigue teniendo abierto
        video.removeAttribute('src');
        try {
          video.load();
        } catch {
          // No importa, ya se leyó lo que se necesitaba
        }
      }
      if (url !== null) URL.revokeObjectURL(url);
      resolve(seconds);
    };
    try {
      if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
        finish(null);
        return;
      }
      video = options.createVideo ? options.createVideo() : document.createElement('video');
      const element = video;
      element.preload = 'metadata';
      element.muted = true;
      element.onloadedmetadata = () => {
        const seconds = element.duration;
        // Una grabación sin encabezado de duración da infinito. Eso no es un dato
        finish(Number.isFinite(seconds) && seconds > 0 ? Math.max(1, Math.round(seconds)) : null);
      };
      element.onerror = () => {
        finish(null);
      };
      timer = setTimeout(() => {
        finish(null);
      }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      url = URL.createObjectURL(file);
      element.src = url;
    } catch {
      finish(null);
    }
  });
}
