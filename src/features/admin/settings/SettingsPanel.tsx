// Funciones y reglas, un panel de Administración para operar sin SQL. Dos partes. Funciones prende y apaga las banderas
// de lanzamiento, y Reglas cambia los ajustes de la plataforma con sus rangos. Las dos guardan por funciones acotadas de
// la base (migración 20270121000005_admin_settings_panel.sql). Mientras el servidor no las tenga, el panel se queda en
// lectura y lo dice. La parte que se ve va en la dirección (?parte=reglas), para recargar, regresar o compartir el enlace
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { adminSettingsApi } from '@/data/admin/settings/api';
import type { AdminSettingsApi } from '@/data/admin/settings/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { panelsNav, TAB_PARAM } from '@/i18n/lanes/panelsNav';
import { SegmentedControl } from '@/ui/components/segmented';
import { FlagsSection } from './FlagsSection';
import { RulesSection } from './RulesSection';

const copy = adminSettingsText;
type Part = 'flags' | 'rules';
const PART_PARAM = 'parte';
const RULES_PART = 'reglas';

export function SettingsPanel({ api = adminSettingsApi }: { api?: AdminSettingsApi }) {
  const [params, setParams] = useSearchParams();
  const asked: Part = params.get(PART_PARAM) === RULES_PART ? 'rules' : 'flags';
  const [shown, setShown] = useState<Part>(asked);
  // Con otra pestaña a la vista la dirección ya no es de aquí, así que se queda en la que estaba
  const part = params.get(TAB_PARAM) === panelsNav.adminTabs.settings.features ? asked : shown;
  if (part !== shown) setShown(part);
  // Las reglas se leen hasta que alguien las abre
  const [rulesSeen, setRulesSeen] = useState(part === 'rules');
  if (part === 'rules' && !rulesSeen) setRulesSeen(true);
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
          setParams((before) => {
            const after = new URLSearchParams(before);
            if (next === 'rules') after.set(PART_PARAM, RULES_PART);
            else after.delete(PART_PARAM);
            return after;
          });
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
