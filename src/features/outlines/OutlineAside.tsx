// La columna de un apunte en pregrado. Primero las tarjetas que salen de él, luego su esquema para saltar a una sección, los
// minutos de la clase de donde salió y sus enlaces con otros apuntes. Cada pieza es su propia caja o su plegable, sin
// cajas dentro de cajas. Los minutos van plegados porque cada uno ya está junto a su línea. Solo para leer quedan el esquema, los minutos y los enlaces
import { BookOpen } from 'lucide-react';
import { Link } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { Outline } from '@/data/schemas/outlines';
import type { CardPlan, OutlineNode, PlanIssue } from '@/engines/outline';
import { t } from '@/i18n/es-MX';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';
import { outlinesViewText } from '@/i18n/lanes/outlinesView';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import type { ReadySession } from '../shared/RequireSession';
import { CardPreview } from './CardPreview';
import { OutlineAiCards } from './OutlineAiCards';
import { LessonMoments } from './OutlineLessonLinks';
import { OutlineLinks } from './OutlineLinks';
import { guideHref } from './outlineNav';
import { OutlineStructure } from './OutlineStructure';
import type { useOutlineDocument } from './useOutlineDocument';

export function OutlineAside({
  session,
  outline,
  nodes,
  plan,
  links,
  deckName,
  busy,
  readOnly,
  onJump,
  onCreateLink,
}: {
  session: ReadySession;
  outline: Outline;
  /** Las líneas como están en el editor, aunque falte guardarlas */
  nodes: readonly OutlineNode[];
  plan: { plans: readonly CardPlan[]; issues: readonly PlanIssue[] };
  links: ReturnType<typeof useOutlineDocument>['links'];
  deckName: string;
  busy: boolean;
  readOnly: boolean;
  onJump: (nodeId: string) => void;
  onCreateLink: (title: string) => void;
}) {
  const moments = Object.keys(outline.moments ?? {}).length;
  const linked = links.targets.length + links.missing.length;
  // Un apunte que menciona a este en varias líneas cuenta una vez, igual que en su lista
  const mentions = new Set(links.backlinks.map((entry) => entry.outlineId)).size;
  // Sin los planes a la venta la sección de IA no pinta nada, y su caja tampoco
  const withAi = !isPregradoBuild() || isFeatureEnabled('coursePlans');
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {readOnly ? null : (
        <Card className="p-4">
          <CardPreview plans={plan.plans} issues={plan.issues} plain />
        </Card>
      )}
      <OutlineStructure nodes={nodes} onJump={onJump} defaultOpen compact />
      {outline.lesson && moments > 0 ? (
        <Disclosure
          title={<span className="text-base">{lessonStudyLaneText.outlines.momentsTitle}</span>}
          className="[&>summary]:px-4"
          bodyClassName="px-4"
          summary={outlinesViewText.page.moments(moments)}
        >
          <LessonMoments outline={outline} nodes={nodes} />
        </Disclosure>
      ) : null}
      <Disclosure
        title={<span className="text-base">{t.outlines.links.title}</span>}
        className="[&>summary]:px-4"
        bodyClassName="px-4"
        summary={outlinesViewText.page.links(linked, mentions)}
        defaultOpen={linked + mentions > 0}
      >
        <OutlineLinks
          titled={false}
          targets={links.targets}
          missing={links.missing}
          backlinks={links.backlinks}
          busy={busy}
          {...(readOnly ? {} : { onCreate: onCreateLink })}
        />
      </Disclosure>
      {readOnly || !withAi ? null : (
        <Card className="p-4">
          <OutlineAiCards
            session={session}
            outline={outline}
            nodes={nodes}
            deckName={deckName}
            onJump={onJump}
          />
        </Card>
      )}
      <Button asChild variant="link" className="self-start px-1">
        <Link to={guideHref('', outline.id)}>
          <BookOpen aria-hidden />
          {outlinesViewText.guide}
        </Link>
      </Button>
    </div>
  );
}
