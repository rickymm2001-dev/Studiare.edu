// Los ajustes del repaso, con las ayudas de carga diaria cuando hay tarjetas. Es el mismo panel de Repasar, bajado al abrirlo
import type { ReadySession } from '../../../shared/RequireSession';
import { DailyLoadPanel } from '../../DailyLoadPanel';
import type { ReviewSettingsFocus } from '../../settings/panelParam';
import { ReviewSettingsDialog } from '../../settings/ReviewSettingsDialog';
import type { StudyHub } from '../useStudyHub';

export function HubSettings({
  session,
  focus,
  onClose,
  hub,
}: {
  session: ReadySession;
  focus: ReviewSettingsFocus | null;
  onClose: () => void;
  hub: StudyHub;
}) {
  return (
    <ReviewSettingsDialog
      session={session}
      focus={focus}
      onClose={onClose}
      dailyLoad={<DailyLoadPanel session={session} cards={hub.arriving} events={hub.events} />}
    />
  );
}
