// La lupa que manda una búsqueda, dentro del campo y a la izquierda. Va en iconButton de TextField, para que los buscadores de
// Administración sean un solo control
import { Search } from 'lucide-react';

export function SearchSubmit({ label }: { label: string }) {
  return (
    <button
      type="submit"
      aria-label={label}
      // Se ve de 36 y se toca de 44
      className="relative flex size-9 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-colors duration-(--enarm-t-fast) after:absolute after:-inset-1 hover:bg-muted hover:text-primary-ink"
    >
      <Search aria-hidden className="size-4" />
    </button>
  );
}
