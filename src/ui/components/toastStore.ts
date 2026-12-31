// La fila de avisos breves. Cualquier pantalla llama a showToast y Toaster los pinta. Vive aparte del componente para que
// pedir un aviso no arrastre a Radix al JavaScript inicial. No se guarda nada, al recargar se van
import { create } from 'zustand';

export interface Toast {
  id: number;
  text: string;
  /** Lo que se puede hacer desde el aviso, casi siempre Deshacer */
  action?: { label: string; onSelect: () => void };
}

/** Con acción dura 10 segundos, para que dé tiempo de leer y decidir. Sin acción dura 5 */
export const TOAST_MS = { withAction: 10_000, plain: 5_000 } as const;

/** Más de tres a la vez tapan la pantalla. Se va el más viejo */
const MAX_TOASTS = 3;

export const useToasts = create<{ toasts: readonly Toast[] }>(() => ({ toasts: [] }));

let lastId = 0;

/** Saca un aviso y devuelve su id, por si hay que quitarlo antes de tiempo */
export function showToast(toast: Omit<Toast, 'id'>): number {
  lastId += 1;
  const id = lastId;
  useToasts.setState(({ toasts }) => ({
    toasts: [...toasts, { ...toast, id }].slice(-MAX_TOASTS),
  }));
  return id;
}

export function dismissToast(id: number): void {
  useToasts.setState(({ toasts }) => ({ toasts: toasts.filter((toast) => toast.id !== id) }));
}
