// La fila de avisos breves. Cualquier pantalla llama a showToast y Toaster los pinta. Vive aparte del componente para que
// pedir un aviso no arrastre a Radix al JavaScript inicial. No se guarda nada, al recargar se van
import { create } from 'zustand';

export interface Toast {
  id: number;
  text: string;
  /** Lo que se puede hacer desde el aviso, casi siempre Deshacer */
  action?: { label: string; onSelect: () => void };
  /** Ya se cerró y solo falta que termine de desvanecerse */
  closing?: true;
}

/** Con acción dura 10 segundos, para que dé tiempo de leer y decidir. Sin acción dura 5 */
export const TOAST_MS = { withAction: 10_000, plain: 5_000 } as const;

/** Lo que tarda en salir de la lista un aviso cerrado. Cubre su salida, que dura --enarm-t-press, con un cuadro de sobra */
export const TOAST_EXIT_MS = 120;

/** Más de tres a la vez tapan la pantalla. Se va el más viejo */
const MAX_TOASTS = 3;

export const useToasts = create<{ toasts: readonly Toast[] }>(() => ({ toasts: [] }));

let lastId = 0;

const openToasts = () => useToasts.getState().toasts.filter((item) => !item.closing);

/**
 * Saca un aviso y devuelve su id, por si hay que quitarlo antes de tiempo. Uno que solo informa toma el lugar del anterior
 * que también solo informaba, para que no se encimen. Los que traen algo que hacer, como Deshacer, se quedan
 */
export function showToast(toast: Omit<Toast, 'id' | 'closing'>): number {
  if (!toast.action) {
    for (const old of openToasts()) if (!old.action) dismissToast(old.id);
  }
  lastId += 1;
  const id = lastId;
  useToasts.setState(({ toasts }) => ({ toasts: [...toasts, { ...toast, id }] }));
  for (const old of openToasts().slice(0, -MAX_TOASTS)) dismissToast(old.id);
  return id;
}

/** Cierra un aviso. Primero se desvanece y después sale de la lista */
export function dismissToast(id: number): void {
  if (!useToasts.getState().toasts.some((toast) => toast.id === id && !toast.closing)) return;
  useToasts.setState(({ toasts }) => ({
    toasts: toasts.map((toast) => (toast.id === id ? { ...toast, closing: true } : toast)),
  }));
  setTimeout(() => {
    useToasts.setState(({ toasts }) => ({ toasts: toasts.filter((toast) => toast.id !== id) }));
  }, TOAST_EXIT_MS);
}
