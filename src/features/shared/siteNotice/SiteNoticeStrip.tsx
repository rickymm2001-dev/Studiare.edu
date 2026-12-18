// La franja del aviso general, solo lo que se ve. La usan la app, arriba de todas las pantallas, y la vista previa de la
// tarjeta del admin, para que lo que el admin ve antes de prender sea lo mismo que verán los demás. Los colores son los
// de las franjas que ya existían en el marco de la app, la gris de un aviso y la ámbar de una alerta
import { Megaphone, TriangleAlert } from 'lucide-react';
import type { SiteNoticeTone } from '@/data/siteNotice';
import { siteNoticeTexts } from '@/i18n/siteNotice';
import { Button } from '@/ui/components/button';

export function SiteNoticeStrip({
  text,
  tone,
  onDismiss,
  live = true,
  className = '',
}: {
  text: string;
  tone: SiteNoticeTone;
  /** Sin esto no sale el botón de cerrar, como en la vista previa */
  onDismiss?: () => void;
  /** false en la vista previa, para que no se anuncie como un aviso de verdad */
  live?: boolean;
  className?: string;
}) {
  const urgent = tone === 'urgent';
  const Icon = urgent ? TriangleAlert : Megaphone;
  return (
    <div
      {...(live ? { role: 'status' } : {})}
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3 text-sm text-fg ${urgent ? 'bg-warning-soft' : 'bg-muted'} ${className}`}
    >
      <Icon
        aria-hidden
        className={`size-5 shrink-0 ${urgent ? 'text-warning' : 'text-fg-muted'}`}
      />
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-semibold">{siteNoticeTexts.title[tone]}</p>
        <p className="break-words">{text}</p>
      </div>
      {onDismiss ? (
        <Button
          size="sm"
          variant="secondary"
          aria-label={siteNoticeTexts.dismissLabel}
          onClick={onDismiss}
        >
          {siteNoticeTexts.dismiss}
        </Button>
      ) : null}
    </div>
  );
}
