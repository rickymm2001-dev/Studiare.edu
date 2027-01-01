// Acceso dentro de Configuración (A1). Enlaces a Cambiar contraseña y a Dispositivos, y a Cambiar correo solo con su
// bandera prendida (accountEmailChange) y en cuentas que entran con contraseña. Solo con la nube conectada,
// porque sin ella no hay contraseña ni dispositivos que cuidar, y solo en la construcción de pregrado.
import { KeyRound, Mail, MonitorSmartphone } from 'lucide-react';
import { useCloud } from '@/app/cloudState';
import { isPregradoBuild } from '@/config/audience';
import { isFeatureEnabled } from '@/config/featureFlags';
import { accessLaneText } from '@/i18n/lanes/access';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { SettingsRow } from '../settings/SettingsRow';

const text = accessLaneText.settings;

export function AccessSettingsCard() {
  const state = useCloud((store) => store.state);
  // El acceso con contraseña es de la construcción de pregrado. La del ENARM sigue con el código por correo
  if (!isPregradoBuild() || state.status !== 'linked') return null;
  return (
    <Card aria-labelledby="acceso-titulo">
      <CardHeader>
        <CardTitle id="acceso-titulo">{text.title}</CardTitle>
        <CardDescription>{text.description}</CardDescription>
      </CardHeader>
      <div className="-mb-2 flex flex-col">
        <SettingsRow
          icon={KeyRound}
          label={text.changePassword}
          to={accessLaneText.paths.changePassword}
        />
        {isFeatureEnabled('accountEmailChange') && state.identity.provider !== 'google' ? (
          <SettingsRow icon={Mail} label={text.changeEmail} to={accessLaneText.paths.changeEmail} />
        ) : null}
        <SettingsRow
          icon={MonitorSmartphone}
          label={text.devices}
          to={accessLaneText.paths.devices}
        />
      </div>
    </Card>
  );
}
