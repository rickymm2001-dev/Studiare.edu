// Un cajón de Ventas que se cierra al salir de ahí. Administración deja puestas las pestañas y los apartados ya abiertos, y
// el cajón se pinta fuera de ellos, así que sin esto se quedaría encima de la pantalla a la que se llegó. Vale para un
// enlace de adentro, para Ir a Por resolver y para Atrás
import { useCallback, useRef, useState } from 'react';
import { useLocation } from 'react-router';

export function useLeavingDrawer<T>() {
  const { key } = useLocation();
  const [opened, setOpened] = useState<{ value: T; at: string } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  // Lo abierto vale solo en la dirección donde se abrió. Se borra, para que regresar a ella no lo vuelva a abrir
  const current = opened?.at === key ? opened : null;
  if (opened !== current) setOpened(current);
  const open = useCallback(
    (value: T, from: HTMLElement) => {
      opener.current = from;
      setOpened({ value, at: key });
    },
    [key],
  );
  return {
    /** Lo que está abierto */
    value: current?.value ?? null,
    open,
    close: () => {
      setOpened(null);
    },
    /** El foco regresa al botón que lo abrió, salvo que haya quedado escondido. Entonces lo pone el destino */
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      const from = opener.current;
      opener.current = null;
      if (from?.isConnected && from.closest('[hidden]') === null) from.focus();
    },
  };
}

/** El botón de un renglón, para regresarle el foco al cerrar su cajón */
export const openerOf = (box: HTMLElement | null, id: string): HTMLElement | null =>
  Array.from(box?.querySelectorAll<HTMLElement>('[data-row]') ?? []).find(
    (button) => button.dataset.row === id,
  ) ?? null;
