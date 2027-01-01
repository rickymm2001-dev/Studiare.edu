// Lo único del aviso de Cerrar sesión que viaja en el JavaScript inicial (SEGURIDAD.md, B3). El diálogo y sus textos
// bajan al cerrar sesión con signOutStart.ts, que lo deja en useSignOutPhase
import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { screenPath } from '../screens';
import { useSignOutPhase } from '../signOut';

export function SignOutLauncher({ signedOut }: { signedOut: boolean }) {
  const { phase, Dialog, left } = useSignOutPhase();
  const navigate = useNavigate();
  // Quien cierra su sesión queda en la portada, y no en una pantalla de su cuenta con el menú del alumno
  useEffect(() => {
    if (!left || !signedOut) return;
    useSignOutPhase.setState({ left: false });
    void navigate(screenPath('home'), { replace: true });
  }, [left, signedOut, navigate]);
  return phase === 'idle' || Dialog === null ? null : <Dialog />;
}
