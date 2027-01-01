// Los campos de la regalía de la plataforma, en el cajón de Pagos. Qué parte de las ventas de cada instructor se queda la
// plataforma y entre quiénes se reparte. Quedan en borrador hasta guardar
import { Plus, Trash2 } from 'lucide-react';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { EMPTY_ROW, LABEL_MAX, royaltyTotal, type RoyaltyRow } from './royaltyDraft';

const text = adminBoardText.royalty;

/** Más partes que estas ya no se leen en el tablero */
const MAX_ROWS = 6;

export function RoyaltyFields({
  rows,
  error,
  disabled,
  onChange,
}: {
  rows: readonly RoyaltyRow[];
  error: string | null;
  disabled: boolean;
  onChange: (rows: RoyaltyRow[]) => void;
}) {
  const total = royaltyTotal(rows);
  return (
    <>
      {rows.map((row, index) => (
        // El orden no cambia mientras se edita, así que la posición identifica al renglón
        <div key={index} className="flex items-end gap-2">
          <TextField
            className="min-w-0 flex-1"
            label={text.name}
            aria-label={text.nameOf(index + 1)}
            value={row.label}
            maxLength={LABEL_MAX}
            autoComplete="off"
            disabled={disabled}
            onChange={(event) => {
              onChange(
                rows.map((item, at) =>
                  at === index ? { ...item, label: event.target.value } : item,
                ),
              );
            }}
          />
          <TextField
            className="w-24"
            label={text.pct}
            aria-label={text.pctOf(index + 1)}
            value={row.pct}
            inputMode="decimal"
            autoComplete="off"
            disabled={disabled}
            onChange={(event) => {
              onChange(
                rows.map((item, at) =>
                  at === index ? { ...item, pct: event.target.value } : item,
                ),
              );
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={text.remove(row.label.trim() || String(index + 1))}
            disabled={disabled}
            onClick={() => {
              onChange(rows.filter((_, at) => at !== index));
            }}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="secondary"
          size="sm"
          disabled={disabled || rows.length >= MAX_ROWS}
          onClick={() => {
            onChange([...rows, EMPTY_ROW]);
          }}
        >
          <Plus aria-hidden />
          {text.add}
        </Button>
        <p className="m-0 text-sm font-semibold text-fg">
          {total === null ? '' : total === 0 ? text.none : text.total(total)}
        </p>
      </div>
      <p role="alert" className="m-0 text-sm text-danger empty:hidden">
        {error}
      </p>
    </>
  );
}
