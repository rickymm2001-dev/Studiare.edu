// Aviso de que el servidor trae una configuración nueva (Fase G, G3). Los motores leen sus umbrales
// al abrir la app, así que la configuración nueva se aplica al recargar. CloudBridge enciende el
// aviso cuando el servidor y este navegador no coinciden, y el marco lo muestra. flagsRevision sube
// cada vez que la copia de banderas del navegador cambia, para las piezas que se vuelven a pintar
// solas con la bandera nueva, sin pedir recarga (los botones de Google y Apple del acceso, D-154).
import { create } from 'zustand';

export const useConfigUpdate = create<{
  pending: boolean;
  flagsRevision: number;
  set: (pending: boolean) => void;
  bumpFlags: () => void;
}>()((set) => ({
  pending: false,
  flagsRevision: 0,
  set: (pending) => {
    set({ pending });
  },
  bumpFlags: () => {
    set((state) => ({ flagsRevision: state.flagsRevision + 1 }));
  },
}));
