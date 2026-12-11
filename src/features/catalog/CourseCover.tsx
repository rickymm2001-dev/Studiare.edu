// Portada 16 a 9 de un curso. El catálogo todavía no trae imagen, así que se genera una con el color de la materia y
// su inicial grande, sin degradados. Con imageUrl (cuando el catálogo la traiga) se pinta esa imagen
import { TONE_CLASSES, type BranchTone } from '@/ui/branches';
import { cn } from '@/ui/cn';

export function CourseCover({
  subjectTitle,
  tone,
  imageUrl = null,
  className,
  children,
}: {
  subjectTitle: string;
  tone: BranchTone;
  imageUrl?: string | null;
  className?: string;
  children?: React.ReactNode;
}) {
  const classes = TONE_CLASSES[tone];
  return (
    <div
      aria-hidden
      className={cn(
        'relative flex aspect-video w-full items-end justify-between overflow-hidden',
        classes.icon,
        className,
      )}
    >
      {imageUrl ? (
        <img src={imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <span className="px-5 pb-2 font-display text-[4.5rem] leading-none font-extrabold select-none">
          {subjectTitle.trim().charAt(0).toUpperCase()}
        </span>
      )}
      <span className={cn('absolute inset-x-0 bottom-0 h-1.5', classes.bar)} />
      {children}
    </div>
  );
}
