// La ruta /cursos/:materia. Con el carrito prendido (bandera courseCart) pinta la tienda con la ficha de ese curso a la
// derecha de la lista (tienda y ficha en una sola pantalla desde el 17 de diciembre de 2026). El curso es la materia
// completa. Con la bandera apagada todo sigue como antes, la materia es un filtro del catálogo y esta dirección
// lleva a /cursos?materia=. La bandera se lee aquí, al pintar, y no en el archivo de rutas, que solo importa
// direcciones. La ficha se baja aparte, así la redirección de la bandera apagada no carga su código
import { lazy, Suspense } from 'react';
import { Navigate, useParams } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { subjectPath } from '@/features/store/paths';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { LoadingState } from '@/ui/states/states';

const CourseCatalogScreen = lazy(async () => ({
  default: (await import('./CourseCatalogScreen')).CourseCatalogScreen,
}));

export interface CourseScreenRouteProps {
  /** Si la bandera courseCart está prendida. Se inyecta en pruebas */
  enabled?: () => boolean;
}

export function CourseScreenRoute({
  enabled = () => isFeatureEnabled('courseCart'),
}: CourseScreenRouteProps) {
  const { subjectSlug = '' } = useParams();
  if (!enabled()) return <Navigate to={subjectPath(subjectSlug)} replace />;
  return (
    <Suspense fallback={<LoadingState label={courseDetailLaneText.loading} />}>
      <CourseCatalogScreen subjectSlug={subjectSlug} />
    </Suspense>
  );
}
