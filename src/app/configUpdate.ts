// Aviso de que el servidor trae una configuración nueva (Fase G, G3). Los motores leen sus umbrales
// al abrir la app, así que la configuración nueva se aplica al recargar. CloudBridge enciende el
// aviso cuando el servidor y este navegador no coinciden, y el marco lo muestra. flagsRevision sube
// cada vez que la copia de banderas del navegador cambia, para las piezas que se vuelven a pintar
// solas con la bandera nueva, sin pedir recarga (los botones de Google y Apple del acceso, D-154).
// screensRevision sube cuando la primera copia de banderas llega a un navegador que no tenía ninguna. Quien llega por
// primera vez no ha visto nada de antes, así que el marco vuelve a montar la pantalla abierta con las banderas del
// servidor, sin aviso y sin recargar. Si esa pantalla es de entrada o la persona ya empezó a usarla, espera a que cambie
// de pantalla, para no borrar lo que ya escribió.
import { create } from 'zustand';

export const useConfigUpdate = create<{
  pending: boolean;
  flagsRevision: number;
  screensRevision: number;
  set: (pending: boolean) => void;
  bumpFlags: () => void;
  refreshScreens: () => void;
}>()((set) => ({
  pending: false,
  flagsRevision: 0,
  screensRevision: 0,
  set: (pending) => {
    set({ pending });
  },
  bumpFlags: () => {
    set((state) => ({ flagsRevision: state.flagsRevision + 1 }));
  },
  refreshScreens: () => {
    set((state) => ({ screensRevision: state.screensRevision + 1 }));
  },
}));
