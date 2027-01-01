// Pagos, una pestaña de Ventas. De un lado lo de los instructores, con sus saldos y las regalías del mes, y del otro los
// promotores con sus comisiones. El lado que se ve va en la dirección, para que un enlace pueda abrir el de promotores. El
// que ya se abrió se queda puesto y escondido, para no perder lo que se estaba escribiendo
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { panelsNav, TAB_PARAM } from '@/i18n/lanes/panelsNav';
import { SegmentedControl } from '@/ui/components/segmented';
import { CommissionsAdminScreen } from '../CommissionsAdminScreen';
import { text as adminText } from '../courseAdminState';
import { RoyaltyReportCard } from '../royalty/RoyaltyReportCard';

const text = adminText.payments;

/** En la dirección, ?de=promotores. Los instructores van primero y sin nada */
const SIDE_PARAM = 'de';
const PROMOTERS = 'promotores';
type Side = 'instructores' | typeof PROMOTERS;

export function PaymentsTab() {
  const [params, setParams] = useSearchParams();
  const asked: Side = params.get(SIDE_PARAM) === PROMOTERS ? PROMOTERS : 'instructores';
  const [shown, setShown] = useState<Side>(asked);
  // El lado lo dice la dirección. Con otra pestaña a la vista la dirección ya no es de aquí, así que se queda en el que estaba
  const side = params.get(TAB_PARAM) === panelsNav.adminTabs.sales.payments ? asked : shown;
  if (side !== shown) setShown(side);
  const [visited, setVisited] = useState<readonly Side[]>([side]);
  if (!visited.includes(side)) setVisited([...visited, side]);

  const choose = (next: Side) => {
    setParams(
      (now) => {
        const after = new URLSearchParams(now);
        if (next === PROMOTERS) after.set(SIDE_PARAM, PROMOTERS);
        else after.delete(SIDE_PARAM);
        return after;
      },
      { replace: true, preventScrollReset: true },
    );
  };

  return (
    <div className="flex flex-col gap-4 sm:relative sm:block">
      {/* En la línea del primer título, que le deja su lugar (besideSwitch) */}
      <div className="flex sm:absolute sm:top-0 sm:right-0 sm:z-1">
        <SegmentedControl<Side>
          label={text.sideLabel}
          value={side}
          onChange={choose}
          itemClassName="pointer-coarse:min-h-touch"
          options={[
            { value: 'instructores', label: text.instructors },
            { value: PROMOTERS, label: text.promoters },
          ]}
        />
      </div>
      {visited.includes('instructores') ? (
        <div hidden={side !== 'instructores'}>
          <RoyaltyReportCard />
        </div>
      ) : null}
      {visited.includes(PROMOTERS) ? (
        <div hidden={side !== PROMOTERS}>
          <CommissionsAdminScreen />
        </div>
      ) : null}
    </div>
  );
}
