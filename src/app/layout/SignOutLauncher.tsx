// Lo único del aviso de Cerrar sesión que viaja en el JavaScript inicial (SEGURIDAD.md, B3). El diálogo y sus textos
// bajan al cerrar sesión con signOutStart.ts, que lo deja en useSignOutPhase
import { useSignOutPhase } from '../signOut';

export function SignOutLauncher() {
  const { phase, Dialog } = useSignOutPhase();
  return phase === 'idle' || Dialog === null ? null : <Dialog />;
}
