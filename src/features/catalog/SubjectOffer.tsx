// Franja con la oferta de Materia completa, arriba de la rejilla cuando hay una materia elegida. Muestra su precio
// y un botón que abre el panel de compra de la materia en la misma franja. Si ya es suya, Ya es tuya e Ir a Mis cursos
import { useState } from 'react';
import { coveringAccess } from '@/data/catalog/coverage';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import { MyCoursesLink } from '@/features/store/parts';
import { t } from '@/i18n/es-MX';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { BuyPanel, type PurchaseOverrides } from './BuyPanel';
import { CoursePrice } from './CourseCard';

const text = t.lanes.catalog.catalog.wholeSubject;

export function SubjectOffer({
  subject,
  access,
  now,
  returnTo,
  purchase,
}: {
  subject: StoreSubject;
  access: readonly AccessEntry[];
  now: Date;
  returnTo: string;
  purchase?: PurchaseOverrides;
}) {
  const [open, setOpen] = useState(false);
  const owned = coveringAccess(access, { subjectId: subject.id }, now);
  if (!subject.offer && !owned) return null;
  const panelId = `compra-materia-${subject.id}`;
  return (
    <section
      aria-label={text.regionLabel(subject.title)}
      className="flex flex-col gap-4 rounded-[10px] border border-line bg-panel/60 p-5 shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="m-0 text-lg font-bold text-fg">{text.title(subject.title)}</h2>
          <p className="m-0 text-sm text-fg-muted">{text.body(subject.blocks.length)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {owned ? (
            <>
              <Badge variant="success">{text.owned}</Badge>
              <MyCoursesLink className="inline-flex min-h-11 items-center text-sm" />
            </>
          ) : subject.offer ? (
            <>
              <CoursePrice priceMxn={subject.offer.priceMxn} />
              <Button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => {
                  setOpen((value) => !value);
                }}
              >
                {open ? text.close : text.buy}
              </Button>
            </>
          ) : null}
        </div>
      </div>
      {open && subject.offer && !owned ? (
        <div id={panelId} className="max-w-md">
          <BuyPanel
            returnTo={returnTo}
            productId={subject.offer.productId}
            title={text.title(subject.title)}
            priceMxn={subject.offer.priceMxn}
            {...purchase}
          />
        </div>
      ) : null}
    </section>
  );
}
