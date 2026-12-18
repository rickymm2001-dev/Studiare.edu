// Acceso dentro de Configuración (A1). Enlaces a Cambiar contraseña y a Dispositivos, y a Cambiar correo solo con su
// bandera prendida (accountEmailChange) y en cuentas que entran con contraseña. Solo con la nube conectada,
// porque sin ella no hay contraseña ni dispositivos que cuidar, y solo en la construcción de pregrado.
import { KeyRound, Mail, MonitorSmartphone } from 'lucide-react';
import { Link } from 'react-router';
import { useCloud } from '@/app/cloudState';
import { isPregradoBuild } from '@/config/audience';
import { isFeatureEnabled } from '@/config/featureFlags';
import { accessLaneText } from '@/i18n/lanes/access';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';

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
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="secondary">
          <Link to={accessLaneText.paths.changePassword}>
            <KeyRound aria-hidden />
            {text.changePassword}
          </Link>
        </Button>
        {isFeatureEnabled('accountEmailChange') && state.identity.provider !== 'google' ? (
          <Button asChild variant="secondary">
            <Link to={accessLaneText.paths.changeEmail}>
              <Mail aria-hidden />
              {text.changeEmail}
            </Link>
          </Button>
        ) : null}
        <Button asChild variant="secondary">
          <Link to={accessLaneText.paths.devices}>
            <MonitorSmartphone aria-hidden />
            {text.devices}
          </Link>
        </Button>
      </div>
    </Card>
  );
}
