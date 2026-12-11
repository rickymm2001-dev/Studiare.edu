// Entrar o crear cuenta con Google o con Apple, en Entrar y en Crear cuenta de pregrado. Cada botón sale solo con su
// bandera prendida (googleSignIn, appleSignIn) y la nube configurada. Sin ninguno no pinta nada, ni el separador.
// El proveedor regresa a la app con la sesión y el puente de la nube sigue igual que con el correo, así que una
// cuenta nueva cae en Completa tu registro, que pide el alias, la edad mínima y el aviso. Por eso aquí no se pide la
// casilla de mayoría de edad. Las banderas se leen de la copia del navegador en cada pintada. El puente la refresca
// desde el servidor al abrir la app y sube flagsRevision si cambió, y esta pieza lo escucha para volver a
// pintarse, así un botón recién prendido aparece sin recargar y sin el aviso de configuración nueva. Debajo de los
// botones se dice que con el mismo correo se entra a la misma cuenta, porque Supabase une las identidades que
// comparten un correo verificado. Con Apple se pide compartir el correo, porque Ocultar mi correo entrega otro.
import { useState } from 'react';
import { useLocation } from 'react-router';
import { useConfigUpdate } from '@/app/configUpdate';
import { isFeatureEnabled } from '@/config/featureFlags';
import { cloudConfigured, loadCloud } from '@/data/cloud/client';
import { signInWithProvider, type OAuthProvider } from '@/data/cloud/oauth';
import { originPath, rememberReturnPath, returnPathFromState } from '@/data/cloud/returnPath';
import { accessLaneText } from '@/i18n/lanes/access';
import { AppleSignInButton } from '../shared/AppleSignInButton';
import { GoogleSignInButton } from '../shared/GoogleSignInButton';
import { redirectUrl } from './accessHelpers';

const text = accessLaneText.providers;

/** Los proveedores que se muestran, en orden. Vacío sin la nube o sin ninguna bandera prendida */
function enabledProviders(): OAuthProvider[] {
  if (!cloudConfigured()) return [];
  const providers: OAuthProvider[] = [];
  if (isFeatureEnabled('googleSignIn')) providers.push('google');
  if (isFeatureEnabled('appleSignIn')) providers.push('apple');
  return providers;
}

/**
 * El separador y los botones de los proveedores. onMessage escribe en el mensaje de la pantalla: null al empezar y
 * el aviso si el proveedor no se pudo abrir
 */
export function ProviderButtons({ onMessage }: { onMessage: (message: string | null) => void }) {
  // Solo para volver a pintar cuando el puente trae banderas nuevas del servidor
  useConfigUpdate((store) => store.flagsRevision);
  const location = useLocation();
  const [opening, setOpening] = useState<OAuthProvider | null>(null);
  const providers = enabledProviders();
  if (providers.length === 0) return null;

  const open = async (provider: OAuthProvider) => {
    setOpening(provider);
    onMessage(null);
    const cloud = await loadCloud();
    // El proveedor regresa a la raíz de la app. La pantalla de origen se guarda ya, para volver ahí al terminar
    rememberReturnPath(returnPathFromState(location.state) ?? originPath());
    // Si abre, el navegador ya va al proveedor y la pantalla se queda como está
    const ok = cloud ? (await signInWithProvider(cloud, provider, redirectUrl())).ok : false;
    if (!ok) {
      onMessage(text.failed[provider]);
      setOpening(null);
    }
  };

  return (
    <div className="mt-5 flex flex-col gap-3">
      <p className="m-0 flex items-center gap-3 text-sm text-fg-muted" aria-hidden>
        <span className="h-px flex-1 bg-line" />
        {text.or}
        <span className="h-px flex-1 bg-line" />
      </p>
      {providers.map((provider) => {
        const Provider = provider === 'google' ? GoogleSignInButton : AppleSignInButton;
        return (
          <Provider
            key={provider}
            className="w-full"
            busy={opening === provider}
            onClick={() => void open(provider)}
          />
        );
      })}
      <p className="m-0 text-sm text-fg-muted">
        {text.sameAccount}
        {providers.includes('apple') ? ` ${text.appleShareEmail}` : ''}
      </p>
    </div>
  );
}
