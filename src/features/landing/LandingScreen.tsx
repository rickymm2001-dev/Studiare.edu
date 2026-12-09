// Portada de venta. Elige la de la audiencia de la construcción (G1, D-152). Pregrado, la de hoy, vive en
// PregradoLanding. La del ENARM se conserva en EnarmLandingScreen y se baja aparte, solo en esa construcción,
// para que no pese en la de pregrado
import { lazy, Suspense } from 'react';
import { isEnarmBuild } from '@/config/audience';
import { LoadingState } from '@/ui/states/states';
import { PregradoLanding } from './PregradoLanding';

const EnarmLanding = lazy(() =>
  import('./EnarmLandingScreen').then((module) => ({ default: module.EnarmLandingScreen })),
);

export function LandingScreen() {
  if (!isEnarmBuild()) return <PregradoLanding />;
  return (
    <Suspense fallback={<LoadingState />}>
      <EnarmLanding />
    </Suspense>
  );
}
