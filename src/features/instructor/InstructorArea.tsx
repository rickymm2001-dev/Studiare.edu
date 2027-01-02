// Marco del panel del instructor (D1). Instructor, admin y dueño, y solo en la construcción de pregrado. La revisión
// de verdad la hace la base en cada función, esta guarda solo evita mostrar un panel que no va a responder. Adentro va el
// menú con sus apartados y la página de un curso. También junta el aviso de cambios sin guardar de sus formularios
import { RoleGuard } from '@/app/layout/RoleGuard';
import { InstructorBoardScreen } from './InstructorBoardScreen';
import { UnsavedChangesArea } from './unsavedChanges';

export function InstructorArea() {
  return (
    <RoleGuard allow={['instructor', 'admin', 'owner']} area="instructor">
      {/* Un solo aviso de cambios sin guardar para todo el panel */}
      <UnsavedChangesArea>
        <InstructorBoardScreen />
      </UnsavedChangesArea>
    </RoleGuard>
  );
}
