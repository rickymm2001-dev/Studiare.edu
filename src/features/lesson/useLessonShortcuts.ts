// Atajos de teclado de la clase (D3). Son para quien escribe apuntes sin soltar el teclado, así que al revés que los de
// repaso sí actúan dentro de un campo, y por eso todos llevan Ctrl o Alt
//   - Ctrl y espacio pausa o sigue el video, Ctrl y coma regresa 10 segundos, Ctrl y punto adelanta 10
//   - Ctrl y Enter hace tarjeta, Alt y Enter guarda la duda, Ctrl, Mayús y Enter pone el minuto de ahora
//
// La maqueta proponía Ctrl y M para el minuto. Firefox y Edge usan esa combinación para silenciar la pestaña, que en una
// clase en video es lo último que se quiere, así que va la otra
//
// Los modificadores tienen que ser justo esos. Con AltGr, que en Windows llega como Ctrl con Alt, no se hace nada, porque
// así se escriben símbolos. Ninguno choca con el escudo de captura (src/engines/captureShortcut.ts), que busca Meta,
// Impr Pant o Ctrl con Mayús y S. Ctrl y espacio lo puede tomar antes el sistema de quien tiene varios idiomas de teclado
import { useEffect, useEffectEvent, type RefObject } from 'react';
import type { KeyStroke } from '@/engines/captureShortcut';

export type LessonShortcut = 'toggle' | 'back' | 'forward' | 'card' | 'doubt' | 'minute';

/** Qué pide una combinación de teclas en la clase. null si no es un atajo suyo */
export function lessonShortcut(stroke: KeyStroke): LessonShortcut | null {
  if (stroke.metaKey) return null;
  if (stroke.altKey) {
    return stroke.key === 'Enter' && !stroke.ctrlKey && !stroke.shiftKey ? 'doubt' : null;
  }
  if (!stroke.ctrlKey) return null;
  if (stroke.key === 'Enter') return stroke.shiftKey ? 'minute' : 'card';
  if (stroke.shiftKey) return null;
  // Con Ctrl apretado algunos sistemas no mandan el espacio en key, así que también cuenta su posición
  if (stroke.key === ' ' || stroke.key === 'Spacebar' || stroke.code === 'Space') return 'toggle';
  if (stroke.key === ',') return 'back';
  if (stroke.key === '.') return 'forward';
  return null;
}

/** Cada atajo devuelve si hizo algo. Con false la tecla sigue siendo del navegador */
export type LessonShortcutHandlers = Partial<Record<LessonShortcut, () => boolean>>;

/** Mantener la tecla apretada solo sirve para recorrer el video */
const REPEATS: ReadonlySet<LessonShortcut> = new Set(['back', 'forward']);

/** Un diálogo o un menú abiertos encima de la clase tienen sus propias teclas */
const covered = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest('[role="dialog"][aria-modal="true"], [role="alertdialog"], [role="menu"]') !==
    null;

const FIELDS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * Si se está escribiendo en un campo que no es de root, como la tarjeta rápida o el buscador de arriba. Los atajos que
 * cambian los apuntes no actúan desde ahí, porque guardarían otra cosa que la que se está escribiendo
 */
export function typingOutside(root: Element | null): boolean {
  const active = document.activeElement;
  return active instanceof HTMLElement && active.matches(FIELDS) && root?.contains(active) !== true;
}

/** Atajos activos mientras enabled sea true. Con root no actúan al escribir en un campo que no es suyo */
export function useLessonShortcuts(
  handlers: LessonShortcutHandlers,
  enabled = true,
  root?: RefObject<Element | null>,
): void {
  const handle = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return;
    const shortcut = lessonShortcut(event);
    if (shortcut === null) return;
    const action = handlers[shortcut];
    if (!action || covered(event.target)) return;
    if (root && typingOutside(root.current)) return;
    if (event.repeat && !REPEATS.has(shortcut)) {
      event.preventDefault();
      return;
    }
    if (!action()) return;
    event.preventDefault();
    // El editor de apuntes también escucha Enter con cualquier modificador. Si el atajo ya hizo algo, no le llega
    event.stopPropagation();
  });
  useEffect(() => {
    if (!enabled) return;
    const listener = (event: KeyboardEvent) => {
      handle(event);
    };
    // Antes que los campos, porque el editor de apuntes da por suyo todo Enter y el atajo nunca llegaría
    window.addEventListener('keydown', listener, true);
    return () => {
      window.removeEventListener('keydown', listener, true);
    };
  }, [enabled]);
}
