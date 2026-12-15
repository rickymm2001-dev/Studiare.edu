// El pie de una tabla de administración. Cuántos registros se ven y los números de página, como en las láminas de Ricardo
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
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm">
      <label className="flex items-center gap-2 pl-2">
        {copy.size}
        <select
          value={size}
          disabled={disabled}
          onChange={(event) => {
            onSize(Number(event.target.value));
          }}
          className="min-h-touch rounded-sm border border-line bg-surface px-2 focus-visible:outline-2 focus-visible:outline-focus sm:min-h-7"
        >
          {PAGE_SIZES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      {pages > 1 ? (
        <nav aria-label={copy.label} className="flex items-center gap-3">
          <span aria-hidden className="hidden sm:inline">
            {copy.label}
          </span>
          <ul className="m-0 flex list-none items-center p-0">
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
                      'min-h-touch min-w-10 border border-line px-2 tabular-nums hover:bg-primary-soft disabled:opacity-60 sm:min-h-7',
                      item === page && 'bg-panel font-bold',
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
