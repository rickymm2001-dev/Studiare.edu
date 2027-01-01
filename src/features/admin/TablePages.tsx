// El pie de una tabla de administración. Cuáles se ven, cuántos por página y los números de página
import { peopleLaneText } from '@/i18n/lanes/people';
import { cn } from '@/ui/cn';
import { PAGE_SIZES, pageList } from './pageList';

const copy = peopleLaneText.pages;

export function TablePages({
  page,
  size,
  total,
  disabled = false,
  onPage,
  onSize,
}: {
  page: number;
  size: number;
  total: number;
  disabled?: boolean;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
      {total > 0 ? (
        <span className="tabular-nums">
          {copy.range(page * size + 1, Math.min((page + 1) * size, total), total)}
        </span>
      ) : null}
      <label className="flex items-center gap-2">
        {copy.size}
        <select
          value={size}
          disabled={disabled}
          onChange={(event) => {
            onSize(Number(event.target.value));
          }}
          className="min-h-touch rounded-full border border-line bg-surface px-3 focus-visible:outline-2 focus-visible:outline-focus sm:min-h-8"
        >
          {PAGE_SIZES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      {pages > 1 ? (
        <nav aria-label={copy.label}>
          <ul className="m-0 flex list-none flex-wrap items-center gap-1 p-0">
            {pageList(page, pages).map((item, index) => (
              <li key={item ?? `hueco-${String(index)}`}>
                {item === null ? (
                  <span aria-hidden className="px-2">
                    …
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={copy.go(item + 1)}
                    aria-current={item === page ? 'page' : undefined}
                    onClick={() => {
                      onPage(item);
                    }}
                    className={cn(
                      'min-h-touch min-w-10 min-[22rem]:min-w-touch cursor-pointer rounded-full px-2 tabular-nums hover:bg-muted disabled:opacity-60 sm:min-h-8 sm:min-w-8',
                      item === page && 'bg-primary-soft font-bold text-heading',
                    )}
                  >
                    {item + 1}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}
