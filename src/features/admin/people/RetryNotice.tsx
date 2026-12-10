// El aviso de una falla con Reintentar, en palabras llanas. Lo lee el lector de pantalla al aparecer
import { peopleLaneText } from '@/i18n/lanes/people';
import { Button } from '@/ui/components/button';

export function RetryNotice({
  title,
  description,
  onRetry,
}: {
  title: string;
  description?: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-danger-soft p-3">
      <p className="font-semibold text-danger">{title}</p>
      {description ? <p className="text-sm text-danger">{description}</p> : null}
      <Button variant="secondary" onClick={onRetry}>
        {peopleLaneText.retry}
      </Button>
    </div>
  );
}
