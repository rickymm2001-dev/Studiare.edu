// Marco del panel del instructor (D1). Instructor, admin y dueño, y solo en la construcción de pregrado. La revisión
// de verdad la hace la base en cada función, esta guarda solo evita mostrar un panel que no va a responder. Adentro van
// el tablero y la página de un curso, sin pestañas. También junta el aviso de cambios sin guardar de sus formularios
import { Outlet } from 'react-router';
import { RoleGuard } from '@/app/layout/RoleGuard';
import { UnsavedChangesArea } from './unsavedChanges';

export function InstructorArea() {
  return (
    <RoleGuard allow={['instructor', 'admin', 'owner']} area="admin">
      {/* Un solo aviso de cambios sin guardar para todo el panel */}
      <UnsavedChangesArea>
        <Outlet />
      </UnsavedChangesArea>
    </RoleGuard>
  );
}
