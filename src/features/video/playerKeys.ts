// Atajos de teclado del reproductor. Flecha izquierda o J retrocede, flecha derecha o L adelanta, y espacio o K
// pausa y reanuda. Funciones puras, más una que lee dónde está el foco.
//
// Conviven con el escudo contra capturas (useCaptureShield y src/engines/captureShortcut.ts), que escucha el teclado
// de toda la ventana. Para no chocar con él
// - Ningún atajo de aquí lleva modificador. Con Meta, Ctrl, Alt o Shift apretados no se hace nada, y todos los
//   atajos de captura llevan Meta o Ctrl, salvo Impr Pant, que no es ninguna de estas teclas
// - Además se le pregunta al mismo motor del escudo. Si para él la tecla significa algo, aquí no significa nada
// - Quien usa estos atajos solo lee la tecla. No detiene el aviso para los demás, así el escudo la sigue viendo
//
// Nunca actúan al escribir. En un campo de texto, un selector, la barra de avance o un editor (apuntes, tarjetas)
// las flechas y las letras son del campo. El espacio sobre un botón o un enlace es de ese botón
import { captureShortcut, type KeyStroke } from '@/engines/captureShortcut';

export type PlayerShortcut = 'toggle' | 'back' | 'forward';

/** Cuánto salta cada atajo y cada botón de salto */
export const SKIP_SECONDS = 10;

/** Dónde cayó la tecla */
export interface KeyContext {
  /** En un campo donde se escribe o se elige. Ahí ningún atajo actúa */
  editable: boolean;
  /** Sobre un botón o un enlace, que ya hacen algo con el espacio */
  activates: boolean;
}

/** Qué pide una tecla al reproductor. null si no es un atajo suyo o si no le toca actuar */
export function playerShortcut(stroke: KeyStroke, context: KeyContext): PlayerShortcut | null {
  if (context.editable) return null;
  if (stroke.metaKey || stroke.ctrlKey || stroke.altKey || stroke.shiftKey) return null;
  // Lo que el escudo de captura entiende, en cualquier sistema, no es del reproductor
  if (captureShortcut(stroke) !== null || captureShortcut(stroke, { apple: true }) !== null) {
    return null;
  }
  switch (stroke.key) {
    case 'ArrowLeft':
      return 'back';
    case 'ArrowRight':
      return 'forward';
    case ' ':
    case 'Spacebar':
      return context.activates ? null : 'toggle';
    default:
      break;
  }
  switch (stroke.key.toLowerCase()) {
    case 'j':
      return 'back';
    case 'l':
      return 'forward';
    case 'k':
      return 'toggle';
    default:
      return null;
  }
}

/** A qué segundo lleva un salto. Nunca antes del inicio ni después del final, si se sabe cuánto dura */
export function skipTarget(seconds: number, duration: number, delta: number): number {
  const from = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const end = Number.isFinite(duration) && duration > 0 ? duration : Infinity;
  return Math.min(end, Math.max(0, from + delta));
}

/** Cuánto antes del final se ofrece la siguiente clase */
export const NEXT_LESSON_LEAD_SECONDS = 30;

/**
 * Si el video va cerca del final. Los últimos segundos, o la última décima parte en un video corto. Sin duración
 * no se sabe, y solo cuenta el aviso de que terminó
 */
export function isNearEnd(seconds: number, duration: number): boolean {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(seconds)) return false;
  const lead = Math.min(NEXT_LESSON_LEAD_SECONDS, duration * 0.1);
  return seconds >= duration - lead;
}

/** Lee del destino de un aviso de teclado si es un campo editable o un botón */
export function keyContextOf(target: EventTarget | null): KeyContext {
  if (!(target instanceof HTMLElement)) return { editable: false, activates: false };
  const editable =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.closest('[contenteditable]:not([contenteditable="false"])') !== null;
  const activates = target.closest('button, a[href], summary, [role="button"]') !== null;
  return { editable, activates };
}

/** La tecla que le pide cada cosa al reproductor, de las que no dependen de dónde está el foco */
const REQUEST_KEY: Record<PlayerShortcut, string> = {
  toggle: 'k',
  back: 'ArrowLeft',
  forward: 'ArrowRight',
};

/**
 * Le pide algo al reproductor que está dentro de root desde otra parte de la clase, como los atajos con Ctrl al escribir
 * apuntes. Manda la misma tecla suelta que el reproductor ya entiende, sobre su marco, sin mover el foco de donde se
 * escribe. Así pasa por sus mismas reglas, y no hace nada con el escudo de captura puesto, en la demostración o antes de
 * que el video cargue. Devuelve si la tomó
 */
export function requestPlayer(root: ParentNode | null, action: PlayerShortcut): boolean {
  const frame = root?.querySelector('iframe');
  if (!frame) return false;
  const stroke = new KeyboardEvent('keydown', {
    key: REQUEST_KEY[action],
    bubbles: true,
    cancelable: true,
  });
  // El reproductor cancela el aviso cuando la tecla es suya
  return !frame.dispatchEvent(stroke);
}

/** Si el video está corriendo. Detenido o sin empezar, el reproductor pinta encima su botón grande de play */
export function playerIsRunning(root: ParentNode | null): boolean {
  if (!root?.querySelector('iframe')) return false;
  return root.querySelector('[data-play-cover]') === null;
}
