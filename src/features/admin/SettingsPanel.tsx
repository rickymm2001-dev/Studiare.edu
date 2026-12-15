// Ajustes, un panel de Administración. Quién puede crear cuenta y los correos automáticos con su prueba de alertas
import { sendBrowserTestAlert } from '@/app/sentrySink';
import { EngagementSettings } from './EngagementSettings';
import { InvitationsCard } from './InvitationsCard';

export function SettingsPanel() {
  return (
    <div className="flex flex-col gap-5">
      <InvitationsCard />
      <EngagementSettings sendBrowserTest={sendBrowserTestAlert} />
    </div>
  );
}
