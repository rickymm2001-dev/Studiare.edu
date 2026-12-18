// Funciones y reglas, un panel de Administración para operar sin SQL. Dos partes. Funciones prende y apaga las banderas
// de lanzamiento, y Reglas cambia los ajustes de la plataforma con sus rangos. Las dos guardan por funciones acotadas de
// la base (migración 20270121000005_admin_settings_panel.sql). Mientras el servidor no las tenga, el panel se queda en
// lectura y lo dice
import { useState } from 'react';
import { adminSettingsApi } from '@/data/admin/settings/api';
import type { AdminSettingsApi } from '@/data/admin/settings/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { SegmentedControl } from '@/ui/components/segmented';
import { FlagsSection } from './FlagsSection';
import { RulesSection } from './RulesSection';

const copy = adminSettingsText;
type Part = 'flags' | 'rules';

export function SettingsPanel({ api = adminSettingsApi }: { api?: AdminSettingsApi }) {
  const [part, setPart] = useState<Part>('flags');
  // Se sabe hasta el primer intento de guardar. Desde ahí todo queda en lectura, en las dos partes
  const [writable, setWritable] = useState(true);
  const lock = () => {
    setWritable(false);
  };
  return (
    <div className="flex flex-col gap-5">
      <SegmentedControl
        label={copy.sections.label}
        value={part}
        onChange={setPart}
        options={[
          { value: 'flags', label: copy.sections.flags },
          { value: 'rules', label: copy.sections.rules },
        ]}
      />
      {writable ? null : (
        <p role="alert" className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">
          {copy.readOnly}
        </p>
      )}
      {part === 'flags' ? (
        <FlagsSection api={api} writable={writable} onUnavailable={lock} />
      ) : (
        <RulesSection api={api} writable={writable} onUnavailable={lock} />
      )}
    </div>
  );
}
