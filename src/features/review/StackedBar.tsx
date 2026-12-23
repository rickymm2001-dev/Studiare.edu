// Barra partida en tramos según cuántas hay de cada tipo. Es apoyo visual, las cifras van escritas a un lado
import { cn } from '@/ui/cn';

export function StackedBar({
  parts,
  className,
}: {
  parts: readonly { key: string; value: number; fill: string }[];
  className?: string;
}) {
  return (
    <div aria-hidden className={cn('flex h-3 w-full gap-1', className)}>
      {parts
        .filter((part) => part.value > 0)
        .map((part) => (
          <span
            key={part.key}
            className={cn('min-w-3 rounded-full transition-[flex-grow] duration-300', part.fill)}
            style={{ flexGrow: part.value, flexBasis: 0 }}
          />
        ))}
    </div>
  );
}
