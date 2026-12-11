// /tarjetas-de-archivos. Tarjetas desde los archivos del alumno, una pestaña de Estudio (docs/TARJETAS_DESDE_ARCHIVOS.md).
// Con la bandera fileCards apagada lleva a Repasar. Como Repasar, en pregrado abre con un curso activo (ToolsGate). El
// camino a mano es para todos los que tienen las herramientas, y el de la IA solo con el alcance ai (Max y Ultra)
import { Navigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import { fileCardsLaneText } from '@/i18n/lanes/fileCards';
import { StudyTabs } from '../review/StudyTabs';
import { RequireSession } from '../shared/RequireSession';
import { ToolsGate } from '../shared/ToolsGate';
import type { LoadToolsAccess } from '../shared/useToolsAccess';
import { FileCardsWorkspace, type ReadOptions } from './FileCardsWorkspace';

const text = fileCardsLaneText;

export interface FileCardsScreenProps {
  enabled?: () => boolean;
  /** my_access, para las herramientas y para la IA. Cambia solo en pruebas */
  loadAccess?: LoadToolsAccess;
  /** Cómo se lee un PDF. Cambia solo en pruebas */
  readOptions?: ReadOptions;
}

export function FileCardsScreen({
  enabled = () => isFeatureEnabled('fileCards'),
  loadAccess,
  readOptions,
}: FileCardsScreenProps) {
  if (!enabled()) return <Navigate to={screenPath('review')} replace />;
  return (
    <RequireSession screen="decks">
      {(session) => (
        <>
          <ScreenHeader title={text.title} kicker={text.kicker} description={text.description} />
          <StudyTabs />
          <ToolsGate
            userId={session.user.id}
            tool="repasar"
            {...(loadAccess ? { options: { load: loadAccess } } : {})}
          >
            <FileCardsWorkspace
              session={session}
              {...(loadAccess ? { loadAccess } : {})}
              {...(readOptions ? { readOptions } : {})}
            />
          </ToolsGate>
        </>
      )}
    </RequireSession>
  );
}
