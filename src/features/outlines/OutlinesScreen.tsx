// Apuntes (D-092, D-085 fila 2). Tiene su propio lugar en el menú y ya no es pestaña de Repasar
// (comentario 12, B3). Sin parámetros muestra la lista de apuntes y con ?apunte=ID abre ese apunte en
// el editor. Así hay una sola pantalla en el registro y los enlaces entre apuntes son direcciones
// normales. ?linea=ID deja el cursor en esa línea, por ejemplo al abrir un resultado de la búsqueda,
// y ?modo=clase abre el editor solo, para escribir rápido en clase (B6 del plan del cambio).
//
// En el plan Gratis la pantalla conserva su título y muestra su vista previa con candado y el botón
// de los candados de Gratis, que dice Prueba 7 días gratis cuando B10 prende la bandera freeTrial y
// Ver planes mientras tanto (respuesta 20).
//
// Medición de uso (B15, 1.5). Solo con el permiso, con conteos y claves, nunca el texto del alumno
//   - outline_created, en NewOutline.tsx, con la plantilla y si es modo clase
//   - outline_line_to_card, en OutlineEditor.tsx, con el tipo de tarjeta de la línea
//   - outline_search_used, en OutlinesList.tsx, con los resultados en rangos, cuando deja de teclear
//   - paywall_viewed con outlines, en OutlinesLocked.tsx, cuando se ve la vista previa de Gratis
import { Link, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { StudyTabs } from '../review/StudyTabs';
import { ToolsGate } from '../shared/ToolsGate';
import { StudyMethodsCard } from '../shared/StudyMethodsCard';
import { RequireSession, type ReadySession } from '../shared/RequireSession';
import { OutlinePage } from './OutlinePage';
import { OutlinesList } from './OutlinesList';
import { OutlinesLocked } from './OutlinesLocked';

export function OutlinesScreen() {
  return (
    <RequireSession screen="outlines">
      {(session) => (
        <>
          <ScreenHeader
            title={t.screens.outlines.title}
            description={t.screens.outlines.description}
          />
          {/* Apuntes es una pestaña de Estudio, solo en pregrado */}
          {isFeatureEnabled('courseArea') ? <StudyTabs /> : null}
          {/* En ENARM sigue el plan de siempre. En pregrado abre con un curso activo (C2, useToolsAccess) */}
          <ToolsGate
            userId={session.user.id}
            tool="apuntes"
            plan={{ feature: 'outlines', locked: <OutlinesLocked /> }}
          >
            <Outlines session={session} />
          </ToolsGate>
        </>
      )}
    </RequireSession>
  );
}

function Outlines({ session }: { session: ReadySession }) {
  const api = useDataApi();
  const [params] = useSearchParams();
  const openId = params.get('apunte');
  const data = useLiveData(async () => {
    const [outlines, decks] = await Promise.all([
      api.repos.outlines.list(),
      api.repos.decks.list(),
    ]);
    return { outlines: outlines.filter((outline) => outline.ownerId === session.user.id), decks };
  }, [api.repos, session.user.id]);

  const opened =
    openId && data ? data.outlines.find((outline) => outline.id === openId) : undefined;

  if (data === undefined) return <LoadingState label={t.outlines.loading} />;
  if (openId && !opened) {
    return (
      <EmptyState
        title={t.outlines.notFound}
        action={
          <Button asChild variant="secondary">
            <Link to={screenPath('outlines')}>{t.outlines.backToList}</Link>
          </Button>
        }
      />
    );
  }
  if (opened) {
    return (
      <OutlinePage
        // Cada apunte arma su propio editor y su propio guardado
        key={opened.id}
        session={session}
        outline={opened}
        outlines={data.outlines}
        decks={data.decks}
        initialLine={params.get('linea')}
      />
    );
  }
  return (
    <>
      <OutlinesList session={session} outlines={data.outlines} decks={data.decks} />
      <StudyMethodsCard />
    </>
  );
}
