// El seguimiento por WhatsApp y Meet en los dos paneles. El instructor ve sus cursos y el admin todos los del catálogo
import { useCallback } from 'react';
import { instructorApi } from '@/data/instructor/api';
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
  const loadSubjects = useCallback(async (): Promise<StaffSubject[] | null> => {
    const result = await defaultLoadCatalog();
    return result.ok
      ? result.catalog.subjects.map((subject) => ({ id: subject.id, title: subject.title }))
      : null;
  }, []);
  return <SupportStaffScreen loadSubjects={loadSubjects} />;
}
