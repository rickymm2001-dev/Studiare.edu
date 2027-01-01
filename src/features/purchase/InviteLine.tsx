// El renglón para invitar que va al final del carrito, del pago ya hecho y de Mis compras. Se baja aparte y solo con una
// cuenta abierta. Si le toca salir y qué cifras dice lo decide InviteNudge
import { lazy, Suspense } from 'react';
import { useCloud } from '@/app/cloudState';

const InviteNudge = lazy(() =>
  import('@/features/invite/InviteNudge').then((module) => ({ default: module.InviteNudge })),
);

export function InviteLine({ className }: { className?: string }) {
  const linked = useCloud((store) => store.state.status === 'linked');
  if (!linked) return null;
  return (
    <Suspense fallback={null}>
      <InviteNudge variant="line" className={className} />
    </Suspense>
  );
}
