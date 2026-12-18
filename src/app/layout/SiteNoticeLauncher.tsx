// Lo único del aviso general que viaja en el JavaScript inicial. La franja, sus textos y su lectura bajan aparte con
// lazy, después de pintar la pantalla. Si su archivo no llega, como sin red antes de que el service worker lo guarde,
// no se ve, pero la app sigue
import { lazy, Suspense } from 'react';

const LazySiteNotice = lazy(() =>
  import('@/features/shared/siteNotice/SiteNotice').then(
    (module) => ({ default: module.SiteNotice }),
    () => ({ default: () => null }),
  ),
);

export function SiteNoticeLauncher({ className = '' }: { className?: string }) {
  return (
    <Suspense fallback={null}>
      <LazySiteNotice className={className} />
    </Suspense>
  );
}
