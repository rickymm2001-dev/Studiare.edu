// Si el curso está público u oculto, en su hoja. Público es que está aprobado y cualquiera lo ve y lo compra. Oculto sale de
// la tienda y quien ya lo compró lo sigue viendo. El interruptor lo cambia
import { useId } from 'react';
import { Switch } from '@/ui/components/switch';
import { text } from '../courseAdminState';

const copy = text.prices.visibility;

export function CourseVisibility({
  visible,
  busy,
  onChange,
}: {
  visible: boolean;
  busy: boolean;
  onChange: (visible: boolean) => void;
}) {
  const id = useId();
  return (
    <span className="inline-flex min-h-touch items-center gap-2">
      <span id={id} className="text-sm font-semibold text-fg">
        {copy.public}
      </span>
      <Switch labelledBy={id} checked={visible} disabled={busy} onChange={onChange} />
    </span>
  );
}
