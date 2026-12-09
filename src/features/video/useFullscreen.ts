// Pantalla completa propia sobre el contenedor del reproductor (C1, 4.1 del plan de pregrado). El marco de Bunny
// no recibe permiso de pantalla completa, así lo que se agranda es el contenedor con la marca de agua adentro. Si
// el navegador no deja agrandar un elemento cualquiera (iPhone), el contenedor se pone fijo sobre toda la ventana
// con estilos. Esc sale en los dos casos
import { useCallback, useEffect, useState, type RefObject } from 'react';

// Safari de iPhone y los Safari viejos solo tienen las versiones con prefijo, o ninguna. Los tipos del DOM las dan
// por seguras, así que aquí se declaran sueltas, todas opcionales
interface FullscreenCapable {
  requestFullscreen?: () => Promise<void>;
  webkitRequestFullscreen?: () => Promise<void> | void;
}
interface FullscreenDocument {
  fullscreenElement?: Element | null;
  webkitFullscreenElement?: Element | null;
  exitFullscreen?: () => Promise<void>;
  webkitExitFullscreen?: () => Promise<void> | void;
}

export interface FullscreenControl {
  /** El contenedor está agrandado, de verdad o con estilos */
  active: boolean;
  /** Se agranda con estilos y no con la API del navegador */
  simulated: boolean;
  toggle: () => void;
}

export function useFullscreen(target: RefObject<HTMLElement | null>): FullscreenControl {
  const [native, setNative] = useState(false);
  const [simulated, setSimulated] = useState(false);

  useEffect(() => {
    const doc = document as unknown as FullscreenDocument;
    const onChange = () => {
      const element = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      setNative(element !== null && element === target.current);
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, [target]);

  // Esc sale de la pantalla completa simulada. La nativa ya lo hace sola
  useEffect(() => {
    if (!simulated) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSimulated(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [simulated]);

  const toggle = useCallback(() => {
    const element = target.current;
    const doc = document as unknown as FullscreenDocument;
    if (!element) return;
    const api = element as unknown as FullscreenCapable;
    if (simulated) {
      setSimulated(false);
      return;
    }
    if ((doc.fullscreenElement ?? doc.webkitFullscreenElement) === element) {
      void (doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.());
      return;
    }
    const request =
      api.requestFullscreen?.bind(element) ?? api.webkitRequestFullscreen?.bind(element);
    if (!request) {
      setSimulated(true);
      return;
    }
    try {
      const result = request();
      if (result instanceof Promise) {
        result.catch(() => {
          setSimulated(true);
        });
      }
    } catch {
      setSimulated(true);
    }
  }, [simulated, target]);

  return { active: native || simulated, simulated, toggle };
}
