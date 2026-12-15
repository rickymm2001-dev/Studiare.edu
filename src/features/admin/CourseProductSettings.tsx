// Ajustes de lo que se vende (D2), detrás del botón Meses y visibilidad de Cursos y precios. Meses de acceso, si se ve en la
// tienda y la historia de precios. El precio se cambia en la tabla del curso, no aquí. Un precio nunca se edita, se
// agrega uno nuevo y el anterior queda en la historia. Ninguna cifra vive en este código
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminProduct } from '@/data/admin/courses/courseAdminApi';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { CheckboxField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { FailureNotice } from './CourseAdminShared';
import { failureOf, failureText, text, useCourseAdminLoad } from './courseAdminState';
import { showDay } from './courseAdminDates';

const copy = text.products;

const parseMonths = (value: string): number | null => {
  if (!/^\d{1,2}$/.test(value.trim())) return null;
  const n = Number(value);
  return n >= 1 && n <= 36 ? n : null;
};

export type SetNote = (note: { kind: 'ok' | 'error'; text: string }) => void;

export function ProductSettings({
  api,
  product,
  name,
  setNote,
  onChanged,
  onClose,
}: {
  api: CourseAdminApi;
  product: AdminProduct;
  name: string;
  setNote: SetNote;
  onChanged: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const box = useRef<HTMLElement>(null);
  // Se abre debajo de la tabla. Se lleva a la vista y toma el foco para que no pase inadvertido
  useEffect(() => {
    const section = box.current;
    if (!section) return;
    if (typeof section.scrollIntoView === 'function') section.scrollIntoView({ block: 'nearest' });
    section.focus();
  }, []);
  const history = useCourseAdminLoad(
    () => api.listPriceHistory(product.productId),
    product.productId,
  );
  const [months, setMonths] = useState(product.accessMonths ? String(product.accessMonths) : '');
  const [visible, setVisible] = useState(product.visible);
  const [monthsError, setMonthsError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    const accessMonths = parseMonths(months);
    if (accessMonths === null) {
      setMonthsError(copy.monthsInvalid);
      return;
    }
    setMonthsError(null);
    setSaving(true);
    const result = await api.updateProduct({ productId: product.productId, accessMonths, visible });
    setSaving(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: copy.settingsSaved });
    onChanged();
  };

  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-[1.3rem] border border-line bg-surface p-5"
    >
      <h3 id={titleId} className="text-lg font-extrabold text-heading">
        {text.prices.settingsFor(name)}
      </h3>
      <form onSubmit={(event) => void save(event)} className="flex flex-col gap-3">
        <TextField
          className="max-w-xs"
          label={copy.monthsLabel}
          hint={copy.settingsNote}
          inputMode="numeric"
          value={months}
          error={monthsError}
          onChange={(event) => {
            setMonths(event.target.value);
          }}
        />
        <CheckboxField
          label={copy.visibleLabel}
          hint={copy.visibleHint}
          checked={visible}
          onChange={(event) => {
            setVisible(event.target.checked);
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="secondary" disabled={saving}>
            {saving ? copy.settingsSaving : copy.settingsButton}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            {text.prices.closeSettings}
          </Button>
        </div>
      </form>
      <section aria-label={copy.historyTitle} className="flex flex-col gap-2">
        <h4 className="text-base font-bold">{copy.historyTitle}</h4>
        {history.state.status === 'loading' ? <LoadingState /> : null}
        {history.state.status === 'failed' ? (
          <FailureNotice failure={history.state.failure} onRetry={history.reload} />
        ) : null}
        {history.state.status === 'ready' && history.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.historyEmpty}</p>
        ) : null}
        {history.state.status === 'ready' && history.state.value.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {history.state.value.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-2">
                <span>
                  {copy.historyRow(
                    t.billing.price(entry.amountMxn),
                    copy.billings[entry.billing].toLowerCase(),
                    showDay(entry.validFrom),
                  )}
                </span>
                {entry.isCurrent ? (
                  <span className="font-semibold text-success">{copy.historyCurrent}</span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </section>
  );
}
