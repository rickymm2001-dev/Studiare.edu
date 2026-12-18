// Lo que el alumno vio de cada clase, guardado solo en este dispositivo. Es el respaldo de lo que guarda el servidor
// (record_lesson_progress, que desde la migración 20270121000001 también cuenta los videos de YouTube). Con esto la
// clase retoma donde ibas, y el temario, Mis cursos e Inicio saben cuánto llevas aunque el aviso al servidor no haya
// llegado, no haya red o el servidor todavía no tenga esa migración. Lo que se muestra es el mayor de los dos
// (resolveWatchedPercent en src/engines/lessonCompletion.ts). No es un registro de nada, se puede perder al limpiar
// el navegador, nunca sale del dispositivo y no cuenta para devoluciones ni para el panel del instructor
import { useEffect, useMemo, useState } from 'react';

const KEY = 'studiare.clase.vista.v1';
const EVENT = 'studiare:clase-vista';
/** Tope de partes guardadas. Se quedan las más recientes */
const MAX_ENTRIES = 400;

export interface LocalWatchEntry {
  /** Dónde iba, en segundos */
  position: number;
  /** Lo más lejos que llegó, en segundos */
  furthest: number;
  /** Duración que informó el reproductor. 0 si no se sabe */
  duration: number;
  /** Cuándo se guardó, en milisegundos */
  at: number;
}

type Store = Record<string, LocalWatchEntry>;

const entryKey = (viewerId: string, lessonId: string, part: number) =>
  `${viewerId}:${lessonId}:${String(part)}`;

function read(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === 'object' ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

function write(store: Store) {
  try {
    const entries = Object.entries(store);
    const kept =
      entries.length > MAX_ENTRIES
        ? Object.fromEntries(entries.sort((a, b) => b[1].at - a[1].at).slice(0, MAX_ENTRIES))
        : store;
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Sin almacenamiento no se recuerda, y la clase funciona igual
  }
}

/** Guarda dónde va el alumno en una parte. Lo más lejos que llegó nunca baja */
export function recordLocalWatch(
  viewerId: string,
  lessonId: string,
  part: number,
  seconds: number,
  duration: number,
  now: number = Date.now(),
): void {
  if (viewerId === '' || !Number.isFinite(seconds) || seconds < 0) return;
  const store = read();
  const key = entryKey(viewerId, lessonId, part);
  const before = store[key];
  const safeDuration = Number.isFinite(duration) && duration > 0 ? Math.floor(duration) : 0;
  store[key] = {
    position: Math.floor(seconds),
    furthest: Math.max(before?.furthest ?? 0, Math.floor(seconds)),
    duration: Math.max(before?.duration ?? 0, safeDuration),
    at: now,
  };
  write(store);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

export function readLocalWatch(
  viewerId: string,
  lessonId: string,
  part: number,
): LocalWatchEntry | null {
  if (viewerId === '') return null;
  return read()[entryKey(viewerId, lessonId, part)] ?? null;
}

/** Cuánto vio de la clase, de 0 a 100, sumando sus partes. null si nunca la abrió en este dispositivo */
export function localWatchedPercent(viewerId: string, lessonId: string): number | null {
  if (viewerId === '') return null;
  const prefix = `${viewerId}:${lessonId}:`;
  let furthest = 0;
  let duration = 0;
  let found = false;
  for (const [key, entry] of Object.entries(read())) {
    if (!key.startsWith(prefix)) continue;
    found = true;
    furthest += Math.min(entry.furthest, entry.duration || entry.furthest);
    duration += entry.duration;
  }
  if (!found || duration <= 0) return null;
  return Math.min(100, Math.round((furthest / duration) * 100));
}

/** Lo visto de varias clases, que se actualiza cuando el reproductor guarda */
export function useLocalWatched(
  viewerId: string,
  lessonIds: readonly string[],
): ReadonlyMap<string, number> {
  const key = lessonIds.join('|');
  // Sube cada vez que el reproductor guarda, aquí o en otra pestaña, para volver a leer
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const update = () => {
      setVersion((current) => current + 1);
    };
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  // Se lee al pintar, así una lista de clases que acaba de llegar ya sale con lo guardado, sin un cuadro de retraso
  return useMemo(() => {
    const out = new Map<string, number>();
    for (const id of key === '' ? [] : key.split('|')) {
      const percent = localWatchedPercent(viewerId, id);
      if (percent !== null) out.set(id, percent);
    }
    return out;
    // version no se lee, solo obliga a volver a leer lo guardado
    // eslint-disable-next-line react-hooks/exhaustive-deps -- version marca que lo guardado cambió
  }, [viewerId, key, version]);
}
