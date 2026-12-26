// Si la persona ya empezó a usar la pantalla abierta. Cuenta desde que llega a la dirección y vuelve a cero al cambiar de
// pantalla. Usarla es escribir, elegir o tocar un campo, un botón o una opción, también en un diálogo de la pantalla, que
// vive fuera del contenido. Leer o desplazarse no cuenta. El marco lo usa para no volver a montar la pantalla cuando llega
// la primera copia de banderas del servidor, que borraría lo que ya se escribió o eligió en un formulario
// (nuevo-banderas-primera-visita)
import { useEffect, useState } from 'react';

/** Los controles de una pantalla. Los botones cubren también las opciones de Radix y los segmentos */
const CONTROL_SELECTOR = [
  'input',
  'textarea',
  'select',
  'button',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="slider"]',
  '[role="combobox"]',
  '[role="option"]',
  '[role="textbox"]',
].join(', ');

/** Tocar, teclear y escribir. El de escribir alcanza también lo que se pega con el mouse o llena el navegador */
const USE_EVENTS = ['pointerdown', 'keydown', 'input'] as const;

function isControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(CONTROL_SELECTOR) !== null;
}

/** Si la persona ya usó algún control desde que llegó a pathname */
export function useScreenInUse(pathname: string): boolean {
  const [use, setUse] = useState({ pathname, inUse: false });
  if (use.pathname !== pathname) setUse({ pathname, inUse: false });
  useEffect(() => {
    const mark = (event: Event) => {
      if (!isControl(event.target)) return;
      setUse((current) => (current.inUse ? current : { ...current, inUse: true }));
    };
    // En la fase de captura, para que un control que detiene el evento no lo esconda
    for (const type of USE_EVENTS) document.addEventListener(type, mark, true);
    return () => {
      for (const type of USE_EVENTS) document.removeEventListener(type, mark, true);
    };
  }, []);
  return use.pathname === pathname && use.inUse;
}
