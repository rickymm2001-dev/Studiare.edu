// Los cursos que el admin ve en Seguimiento. Salen de la lista de cursos del panel (admin_list_subjects), que trae
// todos, también los que no se han publicado, para dejar listos el WhatsApp y el Meet antes de abrir la venta. El que no
// está publicado lo dice junto a su título. Si esa lectura falla, quedan los de la tienda, como antes
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { panelsLaneText } from '@/i18n/lanes/panels';

const statusNames = panelsLaneText.courseAdmin.prices.statusNames;

export interface SupportSubject {
  id: string;
  title: string;
}

export async function loadAdminSupportSubjects(
  loadStore: () => Promise<SupportSubject[] | null>,
  api: Pick<CourseAdminApi, 'listSubjects'> = courseAdminApi,
): Promise<SupportSubject[] | null> {
  const result = await api.listSubjects().catch(() => null);
  if (!result?.ok) return loadStore();
  return result.value.map((subject) => ({
    id: subject.id,
    title:
      subject.status === 'published'
        ? subject.title
        : `${subject.title} (${statusNames[subject.status]})`,
  }));
}
