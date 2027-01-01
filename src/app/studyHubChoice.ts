// Si Repasar y Mazos van en una sola pantalla. La ruta de Repasar se baja una sola vez, así que lo que eligió al bajarse
// vale para todo lo demás hasta recargar. Sin esto, una bandera que llega del servidor con la app abierta mandaría a
// quien va a Mazos a la pantalla de antes, que no trae sus mazos, y sin la pestaña para regresar
import { isFeatureEnabled } from '@/config/featureFlags';

let chosen: boolean | null = null;

/** Lo decide la ruta de Repasar al bajarse */
export function chooseStudyHub(): boolean {
  chosen = isFeatureEnabled('studyHub');
  return chosen;
}

/** Lo ya elegido. Si Repasar todavía no se ha abierto, lo que diga la bandera */
export const studyHubChosen = (): boolean => chosen ?? isFeatureEnabled('studyHub');
