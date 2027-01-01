// Cerrar sesión desde un botón (SEGURIDAD.md, B3). Antes de salir se suben los cambios pendientes y se borran del
// navegador los datos de estudio, para que no se queden en una computadora compartida. Si algo no está en la cuenta
// se avisa con SignOutDialog y el alumno decide. Aquí va solo lo que viaja en el JavaScript inicial. El trabajo vive
// en signOutStart.ts, que se baja al usarlo. Sin nube, o en la demostración, el perfil solo existe en el navegador,
// así que se cierra como siempre y no se borra nada.
import { use, useCallback, type ComponentType } from 'react';
import { create } from 'zustand';
import { cloudConfigured } from '@/data/cloud/client';
import { DataContext } from '@/data/context';
import { usePreferences } from './preferences';

export type SignOutPhase = 'idle' | 'working' | 'pending' | 'failed';

/** Dialog es el aviso, que llega junto con el trabajo de signOutStart.ts, y left dice que falta llevarlo a la portada */
export const useSignOutPhase = create<{
  phase: SignOutPhase;
  Dialog: ComponentType | null;
  left: boolean;
}>()(() => ({ phase: 'idle', Dialog: null, left: false }));

/** Cierra la sesión sin borrar nada del navegador */
export function leaveKeepingData(): void {
  useSignOutPhase.setState({ phase: 'idle', left: true });
  usePreferences.getState().signOut();
}

/** La acción de los botones de Cerrar sesión */
export function useSignOut(): () => void {
  const api = use(DataContext);
  return useCallback(() => {
    if (!api?.deleteAllData || !cloudConfigured()) {
      leaveKeepingData();
      return;
    }
    // Si el código no baja, por ejemplo sin red, cierra la sesión sin borrar, que es lo que no pierde nada
    import('./signOutStart').then((start) => start.startSignOut(api)).catch(leaveKeepingData);
  }, [api]);
}
