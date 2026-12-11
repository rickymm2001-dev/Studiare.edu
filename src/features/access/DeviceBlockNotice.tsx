// Aviso global de por qué no se abrió la cuenta en un equipo nuevo (A1). device_verify, es un equipo nuevo y falta
// el código del correo. Ya no hay tope de equipos, así que es el único motivo. CloudBridge deja el motivo en el
// estado de la nube. Va junto a los avisos de otro dispositivo y de límite, en el marco de la app. No se
// muestra en las pantallas de acceso, que ya explican lo mismo.
import { ShieldAlert } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { useCloud } from '@/app/cloudState';
import { accessLaneText } from '@/i18n/lanes/access';
import { Button } from '@/ui/components/button';

export function DeviceBlockNotice({ className = '' }: { className?: string }) {
  const state = useCloud((store) => store.state);
  const setCloud = useCloud((store) => store.set);
  const { pathname } = useLocation();
  if (state.status !== 'signed-out') return null;
  if (state.reason !== 'device_verify') return null;
  if (pathname.includes('/acceso/')) return null;
  const text = accessLaneText.notice;
  return (
    <div
      role="alert"
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-warning-soft px-4 py-3 text-sm text-fg ${className}`}
    >
      <ShieldAlert aria-hidden className="size-5 shrink-0 text-warning" />
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-semibold">{text.verifyTitle}</p>
        <p>{text.verifyBody}</p>
      </div>
      <Button asChild size="sm">
        <Link to={accessLaneText.paths.signIn}>{text.action}</Link>
      </Button>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          setCloud({ status: 'signed-out' });
        }}
      >
        {text.dismiss}
      </Button>
    </div>
  );
}
