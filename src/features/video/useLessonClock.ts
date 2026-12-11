// Reloj de la clase (docs/CLASE_COMO_CENTRO.md, «Tiempo del video»). Deja que otras partes de la pantalla (apuntes,
// tarjetas) lean el minuto del video y salten a un minuto, sin tocar el reproductor. El tiempo vive en una ref y
// nunca en estado de React, porque llega varias veces por segundo. Solo `available` es reactivo, y cambia cuando el
// reproductor empieza o deja de informar el tiempo. Se escribió con createElement para que el archivo siga siendo .ts
import { createContext, createElement, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

export interface LessonMoment {
  part: number;
  seconds: number;
}

export interface LessonClock {
  /** null si el reproductor no informa el tiempo */
  now(): LessonMoment | null;
  /** Salta al minuto. Si la parte es otra, cambia de parte y salta al estar listo */
  seek(moment: LessonMoment): void;
  /** Si hay reproductor que informe el tiempo. Reactivo */
  available: boolean;
}

/** Lo que el reproductor sabe hacer para que el reloj le pida saltos */
export interface LessonClockController {
  seek(moment: LessonMoment): void;
}

/** Lado del reproductor. Es estable, así que usarlo no redibuja a nadie */
export interface LessonClockSource {
  /** Último momento informado. El primero válido enciende `available` */
  publish(moment: LessonMoment): void;
  /** El reproductor dejó de informar el tiempo. Apaga el reloj */
  clear(): void;
  /** Registra al reproductor para los saltos. Devuelve cómo quitarlo */
  attach(controller: LessonClockController): () => void;
}

const OFF: LessonClock = {
  now: () => null,
  seek: () => undefined,
  available: false,
};

const ClockContext = createContext<LessonClock>(OFF);
const SourceContext = createContext<LessonClockSource | null>(null);

/** El estado mutable del reloj vive en cierres y no en el render. Solo notifica a React cuando cambia `available` */
function createClockStore(onAvailable: (value: boolean) => void) {
  let moment: LessonMoment | null = null;
  let controller: LessonClockController | null = null;
  let on = false;
  const setOn = (value: boolean) => {
    if (on === value) return;
    on = value;
    onAvailable(value);
  };
  const source: LessonClockSource = {
    publish: (next) => {
      moment = next;
      setOn(true);
    },
    clear: () => {
      moment = null;
      setOn(false);
    },
    attach: (next) => {
      controller = next;
      return () => {
        if (controller === next) controller = null;
      };
    },
  };
  return {
    source,
    now: (): LessonMoment | null => moment,
    seek: (target: LessonMoment) => {
      controller?.seek(target);
    },
  };
}

export function LessonClockProvider({ children }: { children: ReactNode }) {
  const [available, setAvailable] = useState(false);
  const [store] = useState(() => createClockStore(setAvailable));

  // Cambia solo con `available`. Los consumidores no se redibujan con cada timeupdate
  const clock = useMemo<LessonClock>(
    () => ({ now: store.now, seek: store.seek, available }),
    [store, available],
  );

  return createElement(
    SourceContext.Provider,
    { value: store.source },
    createElement(ClockContext.Provider, { value: clock }, children),
  );
}

/** Fuera del proveedor devuelve un reloj apagado */
export function useLessonClock(): LessonClock {
  return useContext(ClockContext);
}

/** Para el reproductor. null fuera del proveedor */
export function useLessonClockSource(): LessonClockSource | null {
  return useContext(SourceContext);
}
