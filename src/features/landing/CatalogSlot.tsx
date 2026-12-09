// El lugar del catálogo en la portada de venta de pregrado (G1). Hoy muestra un aviso de Próximamente
// y los tres niveles de compra, sin ningún dato de producto ni precio. El bloque de tienda (C2) reemplaza
// el contenido de CatalogSlot por el catálogo real, con precios que salen de product_prices. No inventa
// materias, clases ni cifras que parezcan reales
import { CalendarClock } from 'lucide-react';
import { Link } from 'react-router';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { Badge } from '@/ui/components/badge';

const text = landingLaneText.pregrado;

export function CatalogSlot() {
  const catalog = text.catalog;
  return (
    <div id="catalogo-contenido" data-catalog-slot="">
      <ul className="ld-levels m-0 list-none p-0">
        {catalog.levels.map(([name, description]) => (
          <li key={name} className="ld-level">
            <h3>{name}</h3>
            <p>{description}</p>
          </li>
        ))}
      </ul>
      <div className="ld-catalog-empty" role="status">
        <Badge variant="info" className="self-start">
          <CalendarClock aria-hidden className="size-3.5" />
          {catalog.placeholderBadge}
        </Badge>
        <h3>{catalog.placeholderTitle}</h3>
        <p>{catalog.placeholderText}</p>
        <Link to={accessLaneText.paths.signUp} className="ld-btn ld-btn--navy self-start">
          {text.cta}
        </Link>
      </div>
    </div>
  );
}
