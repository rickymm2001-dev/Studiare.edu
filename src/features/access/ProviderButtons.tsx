// Entrar o crear cuenta con Google o con Apple, en Entrar y en Crear cuenta de pregrado. Cada botón sale solo con su
// bandera prendida (googleSignIn, appleSignIn) y la nube configurada. Sin ninguno no pinta nada, ni el separador.
// El proveedor regresa a la app con la sesión y el puente de la nube sigue igual que con el correo, así que una
// cuenta nueva cae en Completa tu registro, que pide el alias, la edad mínima y el aviso. Por eso aquí no se pide la
// casilla de mayoría de edad. Las banderas se leen de la copia del navegador en cada pintada. El puente la refresca
// desde el servidor al abrir la app y sube flagsRevision si cambió, y esta pieza lo escucha para volver a
// pintarse, así un botón recién prendido aparece sin recargar y sin el aviso de configuración nueva. La nota de
// que con el mismo correo se entra a la misma cuenta (ProviderNote) va aparte, bajo las pestañas del marco, porque
// Supabase une las identidades que comparten un correo verificado. Con Apple se pide compartir el correo, porque
// Ocultar mi correo entrega otro. Los botones van lado a lado, bajo la raya con la letra o (lámina 32)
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

/** Los proveedores prendidos. Se vuelve a pintar cuando el puente trae banderas nuevas del servidor */
function useProviders(): OAuthProvider[] {
  useConfigUpdate((store) => store.flagsRevision);
  return enabledProviders();
}

/** La nota de que es la misma cuenta. Sin proveedores prendidos no pinta nada */
export function ProviderNote() {
  const providers = useProviders();
  if (providers.length === 0) return null;
  return (
    <>
      <span>{text.sameAccount}</span>
      {providers.includes('apple') ? (
        <>
          {'\n'}
          <span>{text.appleShareEmail}</span>
        </>
      ) : null}
    </>
  );
}

/**
 * El separador y los botones de los proveedores. onMessage escribe en el mensaje de la pantalla: null al empezar y
 * el aviso si el proveedor no se pudo abrir
 */
export function ProviderButtons({ onMessage }: { onMessage: (message: string | null) => void }) {
  const location = useLocation();
  const [opening, setOpening] = useState<OAuthProvider | null>(null);
  const providers = useProviders();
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
    <>
      <p className="ax-or" aria-hidden>
        {text.or}
      </p>
      <div className="ax-providers">
        {providers.map((provider) => {
          const Provider = provider === 'google' ? GoogleSignInButton : AppleSignInButton;
          return (
            <Provider
              key={provider}
              busy={opening === provider}
              onClick={() => void open(provider)}
            />
          );
        })}
      </div>
    </>
  );
}
