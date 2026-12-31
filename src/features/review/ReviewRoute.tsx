// La entrada de /repasar. Con la bandera studyHub muestra Repasar y Mazos en una sola pantalla, y sin ella la de siempre. Solo
// baja la que se va a ver
import { lazy, Suspense } from 'react';
import { isFeatureEnabled } from '@/config/featureFlags';
import { LoadingState } from '@/ui/states/states';

const ReviewScreen = lazy(async () => ({
  default: (await import('./ReviewScreen')).ReviewScreen,
}));
const StudyHubScreen = lazy(async () => ({
  default: (await import('./hub/StudyHubScreen')).StudyHubScreen,
}));

export function ReviewRoute() {
  return (
    <Suspense fallback={<LoadingState />}>
      {isFeatureEnabled('studyHub') ? <StudyHubScreen /> : <ReviewScreen />}
    </Suspense>
  );
}
