// Lo que se va a guardar, renglón por renglón, con el aviso de un monto que conviene revisar
import { changeTag, changeText, rowName, warningText } from './priceText';
import { needsReview, rowWarnings, type CourseSheet, type PriceChange } from './pricesModel';

export function ReviewChanges({
  sheet,
  changes,
  prices,
}: {
  sheet: CourseSheet;
  changes: readonly PriceChange[];
  prices: Readonly<Record<string, string>>;
}) {
  return (
    <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto text-sm">
      {changes.map((change) => {
        const warnings =
          change.amountMxn === null ? [] : needsReview(rowWarnings(sheet, change.row, prices));
        const tag = changeTag(change);
        return (
          <li key={change.row.key} className="flex flex-col">
            <span className="flex flex-wrap justify-between gap-x-3">
              <span className="font-semibold text-fg">{rowName(change.row)}</span>
              <span className="text-fg-muted">{changeText(change)}</span>
            </span>
            {tag ? <span className="text-fg-muted">{tag}</span> : null}
            {warnings.map((warning) => (
              <span key={warning.kind} className="font-semibold text-warning">
                {warningText(warning)}
              </span>
            ))}
          </li>
        );
      })}
    </ul>
  );
}
