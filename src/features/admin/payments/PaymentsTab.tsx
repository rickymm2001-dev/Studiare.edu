// Pagos, una pestaña de Ventas. Las regalías del mes, que son lo de los instructores, y los promotores con sus comisiones.
// Son las dos pantallas de siempre, tal cual. Aquí solo se juntan
import { boardsText } from '@/i18n/lanes/boards';
import { CommissionsAdminScreen } from '../CommissionsAdminScreen';
import { RoyaltyReportCard } from '../royalty/RoyaltyReportCard';

const { title, hint } = boardsText.admin.panels.commissions;

export function PaymentsTab() {
  return (
    <div className="flex flex-col gap-6">
      <RoyaltyReportCard />
      <section
        aria-labelledby="pagos-promotores"
        className="flex flex-col gap-4 border-t border-line pt-5"
      >
        <div className="flex flex-col gap-1">
          <h2 id="pagos-promotores" className="m-0 text-lg font-bold text-heading">
            {title}
          </h2>
          <p className="m-0 text-sm text-fg-muted">{hint}</p>
        </div>
        <CommissionsAdminScreen />
      </section>
    </div>
  );
}
