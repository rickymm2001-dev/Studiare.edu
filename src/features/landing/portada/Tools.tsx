// Funciones. Un solo encabezado y cuatro partes, las seis tarjetas, la tira de compra y acceso, los momentos de estudio y el
// carrusel de más herramientas
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { landingLaneText } from '@/i18n/lanes/landing';
import { Benefits } from './Benefits';
import { MoreTools } from './MoreTools';
import { SectionHead } from './SectionHead';
import { SECTION_IDS } from './sections';
import { StudyMoments } from './StudyMoments';
import { ToolCards } from './ToolCards';

const text = landingLaneText.pregrado.tools;

export function Tools({
  catalog,
  upcoming,
}: {
  /** Null mientras carga o si no cargó */
  catalog: StoreCatalog | null;
  upcoming: readonly UpcomingCourse[];
}) {
  return (
    <section
      id={SECTION_IDS.tools}
      aria-labelledby="funciones-titulo"
      className="po-section po-section--tight"
    >
      <div className="po-container">
        <SectionHead id="funciones-titulo" title={text.title} intro={text.intro} />
        <ToolCards />
        <Benefits catalog={catalog} upcoming={upcoming} />
        <StudyMoments />
        <MoreTools />
      </div>
    </section>
  );
}
