// La lupa que manda una búsqueda, dentro del campo y a la izquierda. Va en iconButton de TextField, para que los buscadores de
// Administración sean un solo control
import { Search } from 'lucide-react';

export function SearchSubmit({ label }: { label: string }) {
  return (
    <button
      type="submit"
      aria-label={label}
      className="flex size-9 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-colors duration-(--enarm-t-fast) hover:bg-muted hover:text-primary-ink"
    >
      <Search aria-hidden className="size-4" />
    </button>
  );
}
