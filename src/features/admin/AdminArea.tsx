// Área de admin (pantallas 23 a 25). Se carga solo cuando se abre (14.4). Solo admin. En pregrado lleva el marco con el
// menú a la izquierda, y en el ENARM cada pantalla va suelta como siempre
import { Outlet } from 'react-router';
import { RoleGuard } from '@/app/layout/RoleGuard';
import { isPregradoBuild } from '@/config/audience';
import { AdminBoardScreen } from './AdminBoardScreen';

export function AdminArea() {
  return (
    <RoleGuard allow={['admin', 'owner']} area="admin">
      {isPregradoBuild() ? <AdminBoardScreen /> : <Outlet />}
    </RoleGuard>
  );
}
