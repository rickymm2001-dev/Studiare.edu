// Si el video de la clase se queda fijo arriba en el teléfono. Con el teclado abierto, o con la ventana muy baja, el video
// fijo y las barras dejaban a la vista un solo renglón de los apuntes. Cuando debajo del video ya no caben las barras con
// unos renglones, el video deja de ser fijo y se va con la página al desplazarse. Conserva su lugar y su tamaño, así nada
// brinca y el audio sigue.
//
// El teclado de Android y el de iPhone no cambian el alto de la ventana ni el de los media queries. Lo que se encoge es
// visualViewport, y por eso se mide ahí
import { useEffect, useState, type RefObject } from 'react';

/** Lo que tiene que caber debajo del video para que se quede fijo. La barra de arriba, la del editor, el menú de abajo y
 * unos tres renglones. En rem, así con la letra grande se suelta antes */
const ROOM_REM = 19;
/** Mientras se escribe, lo que debe sobrar además para volver a fijarlo. Sin esto iría y vendría cuando el navegador
 * esconde su barra de direcciones */
const TYPING_SLACK_REM = 4;

/** El alto que de verdad se ve, sin lo que tapa el teclado. Ampliar con dos dedos no cuenta como teclado */
function visibleHeight(): number {
  const viewport = window.visualViewport;
  return viewport ? viewport.height * viewport.scale : window.innerHeight;
}

/** Si el foco está en algo donde se escribe */
function isTyping(): boolean {
  const focused = document.activeElement;
  return (
    focused instanceof HTMLElement &&
    (focused.isContentEditable || focused.matches('input, textarea, [contenteditable="true"]'))
  );
}

export function useVideoPinned(videoRef: RefObject<HTMLElement | null>, on: boolean): boolean {
  const [pinned, setPinned] = useState(true);
  useEffect(() => {
    const video = videoRef.current;
    if (!on || !video) return;
    const measure = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const room = visibleHeight() - video.getBoundingClientRect().height;
      setPinned((before) => {
        const slack = !before && isTyping() ? TYPING_SLACK_REM : 0;
        return room >= (ROOM_REM + slack) * rem;
      });
    };
    measure();
    const viewport = window.visualViewport;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(video);
    viewport?.addEventListener('resize', measure);
    window.addEventListener('resize', measure);
    // Al salir de donde se escribe ya no hace falta el margen
    const onFocusOut = () => {
      window.setTimeout(measure, 0);
    };
    document.addEventListener('focusout', onFocusOut);
    return () => {
      observer?.disconnect();
      viewport?.removeEventListener('resize', measure);
      window.removeEventListener('resize', measure);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, [videoRef, on]);
  return pinned;
}
