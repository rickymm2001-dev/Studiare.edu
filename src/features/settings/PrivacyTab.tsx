// Pestaña Privacidad de Configuración en pregrado. Los permisos opcionales a la izquierda, y a la derecha descargar los datos
// y el renglón que abre lo de borrar
import type { ReadySession } from '../shared/RequireSession';
import { DataSection } from './DataSection';
import { ConsentsCard } from './PrivacySection';
import { TabColumns } from './TabColumns';

export function PrivacyTab({ session }: { session: ReadySession }) {
  return (
    <TabColumns
      main={<ConsentsCard session={session} />}
      aside={<DataSection session={session} />}
    />
  );
}
