// Ctrl Z, o Cmd Z en Mac, para deshacer la última calificación. Los atajos de estudio (useShortcuts) dejan pasar las
// combinaciones del navegador, así que esta va aparte. No se activa al escribir ni con un diálogo o un menú abierto, donde
// deshacer es otra cosa
import { useEffect, useEffectEvent } from 'react';

const BUSY =
  'input:not([type=radio]):not([type=checkbox]), textarea, select, [contenteditable], [role="dialog"], [role="alertdialog"], [role="menu"]';

export function useUndoShortcut(onUndo: () => void, enabled: boolean): void {
  const handle = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey) return;
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
    if (event.target instanceof Element && event.target.closest(BUSY)) return;
    event.preventDefault();
    // Mantener la tecla apretada no deshace otra vez
    if (!event.repeat) onUndo();
  });
  useEffect(() => {
    if (!enabled) return;
    const listener = (event: KeyboardEvent) => {
      handle(event);
    };
    window.addEventListener('keydown', listener);
    return () => {
      window.removeEventListener('keydown', listener);
    };
  }, [enabled]);
}
