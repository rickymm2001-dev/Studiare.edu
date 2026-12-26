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
// En pregrado, sin curso activo Apuntes queda en consulta (useToolsMode), igual que Mazos. Se ve la lista, se busca y
// se abre cada apunte para leerlo. Escribir, crear un apunte, cambiar su mazo, sacar tarjetas de sus líneas, las
// tarjetas con IA y borrar esperan a un curso activo, con el aviso que lleva al catálogo. Mientras se comprueba el
// acceso por primera vez se espera, como antes con el candado, para no abrir el editor y cerrarlo un instante después
//
// Medición de uso (B15, 1.5). Solo con el permiso, con conteos y claves, nunca el texto del alumno
//   - outline_created, en NewOutline.tsx, con la plantilla y si es modo clase
//   - outline_line_to_card, en OutlineEditor.tsx, con el tipo de tarjeta de la línea
//   - outline_search_used, en OutlinesList.tsx, con los resultados en rangos, cuando deja de teclear
//   - paywall_viewed con outlines, en OutlinesLocked.tsx, cuando se ve la vista previa de Gratis
import { Link, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { AUDIENCE, type Audience } from '@/config/audience';
import { isFeatureEnabled } from '@/config/featureFlags';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { Button } from '@/ui/components/button';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { StudyTabs } from '../review/StudyTabs';
import { ToolsGate, ToolsModeNotice } from '../shared/ToolsGate';
import type { UseToolsAccessOptions } from '../shared/useToolsAccess';
import { useToolsMode } from '../shared/useToolsMode';
import { StudyMethodsCard } from '../shared/StudyMethodsCard';
import { RequireSession, type ReadySession } from '../shared/RequireSession';
import { OutlinePage } from './OutlinePage';
import { OutlinesList } from './OutlinesList';
import { OutlinesLocked } from './OutlinesLocked';

export function OutlinesScreen({
  access,
  audience = AUDIENCE,
}: {
  /** Cómo se pregunta por el curso activo en pregrado. Cambia solo en pruebas */
  access?: UseToolsAccessOptions;
  /** Cambia solo en pruebas */
  audience?: Audience;
} = {}) {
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
          {audience === 'pregrado' ? (
            // En pregrado abre con un curso activo y sin él queda en consulta (C2, useToolsMode)
            <PregradoOutlines session={session} {...(access !== undefined ? { access } : {})} />
          ) : (
            // En ENARM sigue el plan de siempre
            <ToolsGate
              userId={session.user.id}
              tool="apuntes"
              plan={{ feature: 'outlines', locked: <OutlinesLocked /> }}
              audience={audience}
            >
              <Outlines session={session} />
            </ToolsGate>
          )}
        </>
      )}
    </RequireSession>
  );
}

function PregradoOutlines({
  session,
  access,
}: {
  session: ReadySession;
  access?: UseToolsAccessOptions;
}) {
  const tools = useToolsMode(session.user.id, access, 'pregrado');
  // La primera comprobación espera. Si falla, el aviso deja reintentar y los apuntes se leen mientras tanto
  if (tools.mode === 'unknown' && !tools.failed) {
    return <LoadingState label={contentLaneText.toolsLock.checking} />;
  }
  return (
    <>
      <ToolsModeNotice tool="apuntes" state={tools} />
      <Outlines session={session} readOnly={tools.mode !== 'open'} />
    </>
  );
}

function Outlines({ session, readOnly = false }: { session: ReadySession; readOnly?: boolean }) {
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
        readOnly={readOnly}
      />
    );
  }
  return (
    <>
      <OutlinesList
        session={session}
        outlines={data.outlines}
        decks={data.decks}
        readOnly={readOnly}
      />
      <StudyMethodsCard />
    </>
  );
}
