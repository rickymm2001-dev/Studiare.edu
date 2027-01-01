// Funciones y Reglas, dos pestañas de Ajustes para operar sin SQL. Funciones prende y apaga las banderas de lanzamiento, y
// Reglas cambia los ajustes de la plataforma con sus rangos. Las dos guardan por funciones acotadas de la base (migración
// 20270121000005_admin_settings_panel.sql). Mientras el servidor no las tenga, las dos se quedan en lectura y lo dicen
import type { AdminSettingsApi } from '@/data/admin/settings/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { FlagsSection } from './FlagsSection';
import { RulesSection } from './RulesSection';

export function SettingsPanel({
  part,
  api,
  writable,
  onUnavailable,
}: {
  part: 'flags' | 'rules';
  api: AdminSettingsApi;
  /** Falso cuando ya se supo que el servidor no puede guardar */
  writable: boolean;
  onUnavailable: () => void;
}) {
  const Section = part === 'flags' ? FlagsSection : RulesSection;
  return (
    <div className="flex flex-col gap-4">
      {writable ? null : (
        <p role="alert" className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">
          {adminSettingsText.readOnly}
        </p>
      )}
      <Section api={api} writable={writable} onUnavailable={onUnavailable} />
    </div>
  );
}
