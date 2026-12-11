// Portada 16 a 9 de un curso. El catálogo todavía no trae imagen, así que se arma una con el color suave de la
// materia, un patrón geométrico sobrio en SVG (retícula, arcos, puntos, líneas, anillos o zigzag según la materia),
// el nombre de la materia arriba y su ícono. Sin imágenes externas ni degradados. Con imageUrl, cuando el catálogo la
// traiga, se pinta esa imagen cargada de forma perezosa. Nunca pasa de 11 rem de alto (176 px)
import {
  Baby,
  BookOpen,
  Flower2,
  Scissors,
  Siren,
  Stethoscope,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useId } from 'react';
import { TONE_CLASSES, type BranchTone } from '@/ui/branches';
import { cn } from '@/ui/cn';

const TONE_ICONS: Record<BranchTone, LucideIcon> = {
  mi: Stethoscope,
  ped: Baby,
  gyo: Flower2,
  cir: Scissors,
  fam: Users,
  urg: Siren,
  neutral: BookOpen,
};

type PatternKind = 'grid' | 'arcs' | 'dots' | 'lines' | 'rings' | 'zigzag';

const TONE_PATTERNS: Record<BranchTone, PatternKind> = {
  mi: 'grid',
  ped: 'dots',
  gyo: 'rings',
  cir: 'lines',
  fam: 'arcs',
  urg: 'zigzag',
  neutral: 'grid',
};

function PatternShapes({ kind }: { kind: PatternKind }) {
  switch (kind) {
    case 'grid':
      return <path d="M28 0H0V28" />;
    case 'arcs':
      return (
        <>
          <circle cx="0" cy="0" r="22" />
          <circle cx="44" cy="44" r="22" />
        </>
      );
    case 'dots':
      return <circle cx="3" cy="3" r="1.6" fill="currentColor" stroke="none" />;
    case 'lines':
      return <path d="M-2 18L18 -2M-2 34L34 -2" />;
    case 'rings':
      return (
        <>
          <circle cx="26" cy="26" r="8" />
          <circle cx="26" cy="26" r="17" />
        </>
      );
    case 'zigzag':
      return <path d="M0 14l7-7 7 7 7-7 7 7" />;
  }
}

const TILE: Record<PatternKind, [number, number]> = {
  grid: [28, 28],
  arcs: [44, 44],
  dots: [16, 16],
  lines: [34, 34],
  rings: [52, 52],
  zigzag: [28, 22],
};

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
  const Icon = TONE_ICONS[tone];
  const kind = TONE_PATTERNS[tone];
  const [width, height] = TILE[kind];
  // useId trae dos puntos, que no sirven dentro de url(#...)
  const patternId = `portada-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <div
      aria-hidden
      data-course-cover
      className={cn(
        'relative isolate aspect-video max-h-44 w-full overflow-hidden',
        classes.icon,
        className,
      )}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <>
          <svg
            aria-hidden
            focusable="false"
            className="absolute inset-0 size-full opacity-25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
          >
            <defs>
              <pattern id={patternId} width={width} height={height} patternUnits="userSpaceOnUse">
                <PatternShapes kind={kind} />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#${patternId})`} stroke="none" />
          </svg>
          <span className="absolute top-3 left-4 max-w-[65%] truncate text-xs font-bold tracking-wide">
            {subjectTitle}
          </span>
          <span className="absolute bottom-4 left-4 grid size-12 place-items-center rounded-xl border border-line bg-surface">
            <Icon aria-hidden strokeWidth={1.75} className="size-6" />
          </span>
        </>
      )}
      <span className={cn('absolute inset-x-0 bottom-0 h-1.5', classes.bar)} />
      {children}
    </div>
  );
}
