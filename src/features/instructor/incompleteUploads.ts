// Los videos cuya subida falló o se canceló, recordados en esta pestaña. El servidor apunta la clase al video nuevo
// antes de que el archivo suba, y hoy no le dice al panel si ese video terminó de subir. Mientras eso no exista, el
// panel recuerda aquí lo que él mismo vio fallar, para no darlo por cargado al volver a abrir la clase. Solo guarda
// el id de la clase y el número de video. Se borra al cerrar la pestaña y nunca sale del navegador
const KEY = 'studiare.instructor.video-incompleto.v1';

type Store = Record<string, number[]>;

function read(): Store {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object') return {};
    const store: Store = {};
    for (const [lessonId, parts] of Object.entries(parsed)) {
      if (Array.isArray(parts)) {
        store[lessonId] = parts.filter((part): part is number => Number.isInteger(part));
      }
    }
    return store;
  } catch {
    return {};
  }
}

function write(store: Store) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Sin almacenamiento solo se recuerda mientras la clase siga abierta
  }
}

/** Los números de video de esa clase que quedaron incompletos en esta pestaña */
export function readIncompleteUploads(lessonId: string): number[] {
  return read()[lessonId] ?? [];
}

/**
 * Guarda la lista de esa clase tal como la lleva la pantalla. La cuenta la lleva la pantalla y no este archivo, para
 * que con el almacenamiento bloqueado no se pierda ninguno mientras la clase siga abierta
 */
export function saveIncompleteUploads(lessonId: string, parts: readonly number[]): void {
  const rest = Object.fromEntries(Object.entries(read()).filter(([id]) => id !== lessonId));
  write(parts.length > 0 ? { ...rest, [lessonId]: [...parts] } : rest);
}
