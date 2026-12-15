// Marco del panel del instructor (D1). Instructor, admin y dueño, y solo en la construcción de pregrado. La revisión
// de verdad la hace la base en cada función, esta guarda solo evita mostrar un panel que no va a responder. Adentro van
// el tablero y la página de un curso, sin pestañas
import { Outlet } from 'react-router';
import { RoleGuard } from '@/app/layout/RoleGuard';

export function InstructorArea() {
  return (
    <RoleGuard allow={['instructor', 'admin', 'owner']} area="admin">
      <Outlet />
    </RoleGuard>
  );
}
