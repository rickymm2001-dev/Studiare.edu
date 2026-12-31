// El icono de una materia sobre su tinte. Cuadro para renglones y encabezados, y portada (5 a 3) para tarjetas de curso. Es
// adorno, el nombre de la materia siempre va escrito a un lado. Sin trama ni degradado, solo el tinte plano
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES, type SubjectTone } from '@/ui/tones';

const SIZES = {
  sm: 'size-8 rounded-[0.625rem] [&_svg]:size-4',
  md: 'size-10 rounded-md [&_svg]:size-5',
  lg: 'size-12 rounded-[0.875rem] [&_svg]:size-6',
  cover: 'aspect-[5/3] w-20 rounded-md [&_svg]:size-6',
} as const;

export function SubjectTile({
  tone,
  icon: Icon,
  size = 'md',
  className,
}: {
  tone: SubjectTone;
  icon: LucideIcon;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid shrink-0 place-items-center',
        SUBJECT_TONE_CLASSES[tone].tile,
        SIZES[size],
        className,
      )}
    >
      <Icon strokeWidth={1.75} />
    </span>
  );
}
