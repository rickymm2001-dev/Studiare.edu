// Los archivos PDF e imagen que se están subiendo desde la clase. Igual que los videos (videoUploads.ts) viven fuera de las pantallas,
// porque salir de la clase no los corta. Así quien regresa ve que sigue subiendo, o en qué quedó, y no lo sube otra vez creyendo que
// se perdió. Uno a la vez por clase. Cerrar o recargar la página sí lo corta, y el navegador pregunta antes
import { useSyncExternalStore } from 'react';
import { usePreferences } from '@/app/preferences';
import type { InstructorApi } from '@/data/instructor/api';

export type FileUploadResult = Awaited<ReturnType<InstructorApi['uploadLessonFile']>>;

export interface FileUpload {
  lessonId: string;
  file: File;
  /** El nombre que verá el alumno */
  name: string;
  /** null mientras viaja */
  result: FileUploadResult | null;
}

let uploads: ReadonlyMap<string, FileUpload> = new Map();
/** La clase a la vista. Con lo que pase se pone al día */
const watchers = new Map<string, (ended: FileUpload) => void>();
const listeners = new Set<() => void>();
const endListeners = new Set<(lessonId: string) => void>();

const warn = (event: BeforeUnloadEvent) => {
  event.preventDefault();
};

function publish(next: ReadonlyMap<string, FileUpload>): void {
  uploads = next;
  // Poner dos veces el mismo aviso no lo repite
  if ([...next.values()].some((one) => one.result === null))
    window.addEventListener('beforeunload', warn);
  else window.removeEventListener('beforeunload', warn);
  for (const listener of listeners) listener();
}

function drop(lessonId: string): void {
  if (!uploads.has(lessonId)) return;
  const next = new Map(uploads);
  next.delete(lessonId);
  publish(next);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** La subida de una clase, o null si no hay ninguna que contar */
export function useFileUpload(lessonId: string): FileUpload | null {
  const read = () => uploads.get(lessonId) ?? null;
  return useSyncExternalStore(subscribe, read, read);
}

/** Avisa cuando un archivo de cualquier clase quedó subido. Devuelve cómo dejar de avisar */
export function onFileUploadEnded(listener: (lessonId: string) => void): () => void {
  endListeners.add(listener);
  return () => {
    endListeners.delete(listener);
  };
}

/** La clase se puso a la vista. Devuelve cómo soltarla */
export function watchFileUpload(
  lessonId: string,
  watcher: (ended: FileUpload) => void,
): () => void {
  watchers.set(lessonId, watcher);
  return () => {
    if (watchers.get(lessonId) === watcher) watchers.delete(lessonId);
    // Lo que ya se dijo no se repite al volver. Se espera un momento por si solo se volvió a montar
    window.setTimeout(() => {
      if (!watchers.has(lessonId)) dismissFileUpload(lessonId);
    }, 0);
  };
}

/** Quita lo que se dijo de la última subida. No toca una que sigue */
export function dismissFileUpload(lessonId: string): void {
  if (uploads.get(lessonId)?.result) drop(lessonId);
}

export async function startFileUpload({
  api,
  lessonId,
  file,
  name,
}: {
  api: Pick<InstructorApi, 'uploadLessonFile'>;
  lessonId: string;
  file: File;
  name: string;
}): Promise<void> {
  if (uploads.get(lessonId)?.result === null) return;
  const upload: FileUpload = { lessonId, file, name, result: null };
  publish(new Map(uploads).set(lessonId, upload));
  // Si la sesión termina o entra otra persona en este navegador, lo que pasó no se le cuenta a ella
  const owner = usePreferences.getState().sessionUserId;
  const release = usePreferences.subscribe((state) => {
    if (state.sessionUserId !== owner && uploads.get(lessonId) === upload) drop(lessonId);
  });
  const result = await api
    .uploadLessonFile(lessonId, file, name)
    .catch(() => ({ ok: false, reason: 'failed' }) as const);
  release();
  if (uploads.get(lessonId) !== upload) return;
  const ended: FileUpload = { ...upload, result };
  publish(new Map(uploads).set(lessonId, ended));
  watchers.get(lessonId)?.(ended);
  if (!result.ok) return;
  for (const listener of endListeners) listener(lessonId);
}

/** Solo para pruebas. Deja la página como recién abierta */
export function resetFileUploads(): void {
  watchers.clear();
  publish(new Map());
}
