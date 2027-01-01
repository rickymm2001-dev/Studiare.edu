// El botón de información junto a un nombre. Abre y cierra lo que explica, que vive en quien lo usa (controls)
import { Info } from 'lucide-react';

export function InfoToggle({
  label,
  open,
  controls,
  onToggle,
}: {
  label: string;
  open: boolean;
  controls: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className="relative inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted before:absolute before:-inset-2 before:content-[''] hover:bg-muted hover:text-fg"
    >
      <Info aria-hidden className="size-4" />
    </button>
  );
}
