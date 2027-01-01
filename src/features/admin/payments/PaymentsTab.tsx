// Pagos, una pestaña de Ventas. De un lado lo de los instructores, con sus saldos y las regalías del mes, y del otro los
// promotores con sus comisiones. El lado que se ve va en la dirección, para que un enlace pueda abrir el de promotores. El
// que ya se abrió se queda puesto y escondido, para no perder lo que se estaba escribiendo
import { useState } from 'react';
import { useSearchParams } from 'react-router';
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
  const asked = params.get(SIDE_PARAM) === PROMOTERS;
  const [side, setSide] = useState<Side>(asked ? PROMOTERS : 'instructores');
  const [visited, setVisited] = useState<readonly Side[]>([side]);
  // Un enlace que llega con la pestaña ya abierta también cambia de lado
  const [wasAsked, setWasAsked] = useState(asked);
  if (asked !== wasAsked) {
    setWasAsked(asked);
    if (asked) setSide(PROMOTERS);
  }
  if (!visited.includes(side)) setVisited([...visited, side]);

  const choose = (next: Side) => {
    setSide(next);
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
    <div className="flex flex-col gap-4">
      <div className="flex sm:justify-end">
        <SegmentedControl<Side>
          label={text.sideLabel}
          value={side}
          onChange={choose}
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
