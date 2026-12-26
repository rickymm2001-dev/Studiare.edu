// Cómo van los alumnos, las ventas, la página de citas y el perfil público del instructor, para leerlo sin abrir el panel
import { isFeatureEnabled } from '@/config/featureFlags';
import { formatMxn } from '@/data/admin/courses/money';
import { instructorApi } from '@/data/instructor/api';
import { INSTRUCTOR_PAGE_SIZE } from '@/data/instructor/instructorApi';
import { defaultProfilePanelApi } from '@/features/instructors/loaders';
import type { PanelStatus, StatusReaders } from '@/features/shared/panels/panelStatus';
import { boardsText } from '@/i18n/lanes/boards';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { panelsNav } from '@/i18n/lanes/panelsNav';

const text = boardsText.instructor.status;
const ids = panelsNav.instructorPanels;

async function students(): Promise<PanelStatus | null> {
  const list = await instructorApi.listStudents({ subjectId: null, page: 0 });
  if (!list.ok) return null;
  const rows = list.value;
  // Un alumno sale una vez por curso. Con varios cursos se cuentan los accesos, para no contar a alguien dos veces
  const courses = new Set(rows.map((row) => row.subjectId)).size;
  const many = rows.length === INSTRUCTOR_PAGE_SIZE;
  return { status: text.students(rows.length, courses, many) };
}

async function sales(): Promise<PanelStatus | null> {
  // Un solo mes es el que corre
  const months = await instructorApi.salesByMonth(1);
  if (!months.ok) return null;
  const month = months.value[0];
  return {
    status: month ? text.sales(month.orders, formatMxn(month.totalMxn)) : text.noSales,
  };
}

/** Sin courseBooking el alumno no ve el enlace, así que no se dice que ya lo ve ni se pide nada a la nube */
async function booking(): Promise<PanelStatus | null> {
  if (!isFeatureEnabled('courseBooking')) return null;
  const url = await instructorApi.getBookingUrl();
  return url.ok ? { status: url.value === '' ? text.noBooking : text.booking } : null;
}

/** Lo que le pidieron va primero y se nota. Después, cómo va su página */
async function profile(): Promise<PanelStatus | null> {
  if (!isFeatureEnabled('instructorProfiles')) return null;
  const mine = await defaultProfilePanelApi.load();
  if (!mine.ok) return null;
  const line = instructorsLaneText.board;
  const { bio, photo } = mine.requests;
  if (bio || photo) {
    return {
      status: bio && photo ? line.requestedBoth : bio ? line.requestedBio : line.requestedPhoto,
      alert: true,
    };
  }
  if (!mine.profile) return { status: line.none };
  const { bioState, photoState, photoPath, published } = mine.profile;
  if (bioState === 'review' || (photoState === 'review' && photoPath !== null)) {
    return { status: line.review };
  }
  return { status: published ? line.published : line.unpublished };
}

export const instructorStatus: StatusReaders = {
  [ids.students]: students,
  [ids.sales]: sales,
  [ids.booking]: booking,
  [ids.profile]: profile,
};
