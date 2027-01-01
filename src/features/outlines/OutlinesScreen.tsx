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
// Desde el rediseño de interiores (31 de diciembre de 2026) pregrado tiene su propia lista en hojas (OutlineShelf), su propio
// acomodo del apunte abierto (OutlineWorkspace) y la guía en ?guia (OutlineGuide). El ENARM sigue con OutlinesList y
// OutlinePage
//
// Medición de uso (B15, 1.5). Solo con el permiso, con conteos y claves, nunca el texto del alumno
//   - outline_created, en NewOutline.tsx, NewOutlineDrawer.tsx y OutlineShelf.tsx (Apunte de hoy), con la plantilla y si es
//     modo clase
//   - outline_line_to_card, en OutlineEditor.tsx, con el tipo de tarjeta de la línea
//   - outline_search_used, en useOutlineSearch.ts, con los resultados en rangos, cuando deja de teclear
//   - paywall_viewed con outlines, en OutlinesLocked.tsx, cuando se ve la vista previa de Gratis
import { ArrowLeft } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { AUDIENCE, type Audience } from '@/config/audience';
import { isFeatureEnabled } from '@/config/featureFlags';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { outlinesGuideText } from '@/i18n/lanes/outlinesGuide';
import { Button } from '@/ui/components/button';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { StudyTabs } from '../review/StudyTabs';
import { ToolsGate, ToolsModeNotice } from '../shared/ToolsGate';
import type { UseToolsAccessOptions } from '../shared/useToolsAccess';
import { useToolsMode } from '../shared/useToolsMode';
import { StudyMethodsCard } from '../shared/StudyMethodsCard';
import { RequireSession, type ReadySession } from '../shared/RequireSession';
import { outlineHref } from './outlineNav';
import { OutlinePage } from './OutlinePage';
import { OutlinesList } from './OutlinesList';
import { OutlinesLocked } from './OutlinesLocked';
import { OutlineShelf } from './OutlineShelf';
import { OutlineWorkspace } from './OutlineWorkspace';

const OutlineGuide = lazy(() =>
  import('./OutlineGuide').then((module) => ({ default: module.OutlineGuide })),
);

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
          {audience === 'pregrado' ? (
            <PregradoScreen session={session} {...(access !== undefined ? { access } : {})} />
          ) : (
            <>
              <ScreenHeader
                title={t.screens.outlines.title}
                description={t.screens.outlines.description}
              />
              {isFeatureEnabled('courseArea') ? <StudyTabs /> : null}
              {/* En ENARM sigue el plan de siempre */}
              <ToolsGate
                userId={session.user.id}
                tool="apuntes"
                plan={{ feature: 'outlines', locked: <OutlinesLocked /> }}
                audience={audience}
              >
                <Outlines session={session} audience={audience} />
              </ToolsGate>
            </>
          )}
        </>
      )}
    </RequireSession>
  );
}

/** La guía o los apuntes. La guía no lee nada del alumno, así que no espera a saber si tiene un curso activo */
function PregradoScreen({
  session,
  access,
}: {
  session: ReadySession;
  access?: UseToolsAccessOptions;
}) {
  const [params] = useSearchParams();
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  const guide = params.has('guia');
  // La guía abierta desde un apunte regresa a ese apunte
  const from = params.get('desde');
  const back = guide ? (
    <Button asChild variant="ghost" size="sm" className="max-sm:-ml-4">
      <Link to={from ? outlineHref(from) : screenPath('outlines')}>
        <ArrowLeft aria-hidden />
        {from ? outlinesGuideText.backToOutline : outlinesGuideText.back}
      </Link>
    </Button>
  ) : null;
  return (
    <>
      <ScreenHeader
        title={guide ? outlinesGuideText.title : t.screens.outlines.title}
        // La lista no lleva explicación, para que las hojas empiecen más arriba. Sin apuntes la da el aviso de la lista
        {...(guide ? { description: outlinesGuideText.description } : {})}
      />
      {/* Junto a las pestañas van el regreso de la guía, o el buscador y los botones de la lista, que los pone OutlineShelf */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {isFeatureEnabled('courseArea') ? <StudyTabs /> : null}
        {back}
        <div ref={setBarSlot} className="contents" />
      </div>
      {guide ? (
        <Suspense fallback={<LoadingState />}>
          <OutlineGuide userId={session.user.id} />
        </Suspense>
      ) : (
        // Abre con un curso activo y sin él queda en consulta (C2, useToolsMode)
        <PregradoOutlines
          session={session}
          barSlot={barSlot}
          {...(access !== undefined ? { access } : {})}
        />
      )}
    </>
  );
}

function PregradoOutlines({
  session,
  access,
  barSlot,
}: {
  session: ReadySession;
  barSlot: HTMLElement | null;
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
      <Outlines
        session={session}
        audience="pregrado"
        readOnly={tools.mode !== 'open'}
        barSlot={barSlot}
      />
    </>
  );
}

function Outlines({
  session,
  audience,
  readOnly = false,
  barSlot = null,
}: {
  session: ReadySession;
  audience: Audience;
  barSlot?: HTMLElement | null;
  readOnly?: boolean;
}) {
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
  const Page = audience === 'pregrado' ? OutlineWorkspace : OutlinePage;
  if (opened) {
    return (
      <Page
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
  if (audience === 'pregrado') {
    return (
      <OutlineShelf
        session={session}
        outlines={data.outlines}
        decks={data.decks}
        readOnly={readOnly}
        barSlot={barSlot}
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
