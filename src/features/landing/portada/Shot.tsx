// Una captura real de Studiare dentro de la portada. Pide un solo archivo, el del modo que se ve y el del ancho que toca, y
// reserva su lugar con ancho y alto para que nada brinque. Todas son perezosas menos la del inicio, que va con priority
import { useIsDark } from './hooks';
import { shotFor, shotSrcSet, type ShotName } from './shots';

export interface ShotProps {
  name: ShotName;
  /** Cuánto mide en la página, como en el atributo sizes. Hace falta en las pantallas, no en los recortes */
  sizes?: string;
  /** Solo la captura del inicio, que se ve al entrar */
  priority?: boolean;
  /** Vacío cuando el texto de al lado ya dice lo que se ve */
  alt?: string;
  className?: string;
}

export function Shot({ name, sizes, priority = false, alt, className }: ShotProps) {
  const shot = shotFor(name, useIsDark());
  return (
    <img
      src={shot.small}
      srcSet={shotSrcSet(shot)}
      sizes={sizes}
      width={shot.width}
      height={shot.height}
      alt={alt ?? shot.alt}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      data-shot={name}
      className={className ? `po-shot ${className}` : 'po-shot'}
    />
  );
}
