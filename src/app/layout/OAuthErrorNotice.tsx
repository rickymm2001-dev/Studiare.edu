// Aviso global de que Google, Apple o el enlace del correo no dejaron entrar (B9 del plan del cambio). Supabase
// regresa a la app con el error en la dirección, CloudBridge lo traduce y aquí se explica, con el nombre del
// proveedor del que volvió la pestaña. Con un proveedor, el más común mientras el registro esté cerrado es un
// correo sin invitación. Con el correo, un enlace que
// venció o que ya se usó. El alumno lo descarta. En pregrado, tras cancelar o una falla del proveedor, un
// enlace lleva de vuelta a Entrar, porque el proveedor regresa a la portada y ahí no hay formulario.
import { CircleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { isLinkError } from '@/data/cloud/oauth';
import { t } from '@/i18n/core';
import { accessLaneText } from '@/i18n/lanes/access';
import { Button } from '@/ui/components/button';
import { useAccess } from '../accessState';

export function OAuthErrorNotice({ className = '' }: { className?: string }) {
  const error = useAccess((store) => store.oauthError);
  const provider = useAccess((store) => store.oauthProvider);
  const setError = useAccess((store) => store.setOAuthError);
  if (!error) return null;
  const text = t.accounts.oauthError;

  const dismiss = () => {
    setError(null);
    // El botón desaparece. El foco pasa al contenido para que teclado y lector de pantalla no se pierdan
    document.getElementById('contenido')?.focus();
  };

  return (
    <div
      role="alert"
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-warning-soft px-4 py-3 text-sm text-fg ${className}`}
    >
      <CircleAlert aria-hidden className="size-5 shrink-0 text-warning" />
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-semibold">
          {isLinkError(error) ? text.linkTitle : text.title(provider)}
        </p>
        <p>{isLinkError(error) ? text[error] : text[error](provider)}</p>
        {isLinkError(error) ? (
          <p className="flex flex-wrap gap-x-4">
            <Link
              to={accessLaneText.paths.signIn}
              onClick={dismiss}
              className="font-semibold underline underline-offset-2"
            >
              {text.signInLink}
            </Link>
            <Link
              to={accessLaneText.paths.forgot}
              onClick={dismiss}
              className="font-semibold underline underline-offset-2"
            >
              {text.forgotLink}
            </Link>
          </p>
        ) : null}
        {isPregradoBuild() && (error === 'cancelled' || error === 'failed') ? (
          <Link
            to={accessLaneText.paths.signIn}
            onClick={dismiss}
            className="font-semibold underline underline-offset-2"
          >
            {text.retryLink}
          </Link>
        ) : null}
      </div>
      <Button size="sm" variant="secondary" onClick={dismiss}>
        {text.dismiss}
      </Button>
    </div>
  );
}
