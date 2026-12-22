// Lo que baja al tocar Cerrar sesión, el trabajo y su aviso en un solo archivo (SEGURIDAD.md, B3). Van juntos para que el
// JavaScript inicial cargue lo menos posible
import type { DataApi } from '@/data/context';
import { SignOutDialog } from './layout/SignOutDialog';
import { useSignOutPhase } from './signOut';
import { runSignOut } from './signOutFlow';

export async function startSignOut(api: DataApi): Promise<void> {
  useSignOutPhase.setState({ Dialog: SignOutDialog });
  await runSignOut(api);
}
