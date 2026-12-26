// El seguimiento por WhatsApp y Meet en los dos paneles. El instructor ve sus cursos y el admin todos, también los que
// todavía no se publican, para dejarlo listo antes de abrir la venta (loadAdminSupportSubjects)
import { useCallback } from 'react';
import { instructorApi } from '@/data/instructor/api';
import { loadAdminSupportSubjects } from '@/features/admin/supportSubjects';
import { defaultLoadCatalog } from '@/features/store/loaders';
import { SupportStaffScreen, type StaffSubject } from './SupportStaffScreen';

export function InstructorSupportPanel() {
  const loadSubjects = useCallback(async (): Promise<StaffSubject[] | null> => {
    const result = await instructorApi.listSubjects();
    return result.ok
      ? result.value.map((subject) => ({ id: subject.id, title: subject.title }))
      : null;
  }, []);
  return <SupportStaffScreen loadSubjects={loadSubjects} />;
}

export function AdminSupportPanel() {
  const loadSubjects = useCallback(
    (): Promise<StaffSubject[] | null> =>
      loadAdminSupportSubjects(async () => {
        const result = await defaultLoadCatalog();
        return result.ok
          ? result.catalog.subjects.map((subject) => ({ id: subject.id, title: subject.title }))
          : null;
      }),
    [],
  );
  return <SupportStaffScreen loadSubjects={loadSubjects} audience="admin" />;
}
