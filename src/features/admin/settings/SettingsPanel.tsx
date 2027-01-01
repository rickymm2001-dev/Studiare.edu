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
  // Las reglas se leen hasta que alguien las abre
  const [rulesSeen, setRulesSeen] = useState(false);
  // Se sabe hasta el primer intento de guardar. Desde ahí todo queda en lectura, en las dos partes
  const [writable, setWritable] = useState(true);
  const lock = () => {
    setWritable(false);
  };
  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        label={copy.sections.label}
        value={part}
        onChange={(next) => {
          setPart(next);
          if (next === 'rules') setRulesSeen(true);
        }}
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
      {/* Lo ya abierto se queda puesto, para no perder una regla a medio cambiar por ir a ver una función */}
      <div hidden={part !== 'flags'}>
        <FlagsSection api={api} writable={writable} onUnavailable={lock} />
      </div>
      {rulesSeen ? (
        <div hidden={part !== 'rules'}>
          <RulesSection api={api} writable={writable} onUnavailable={lock} />
        </div>
      ) : null}
    </div>
  );
}
