// Cómo van los alumnos, las ventas y la página de citas del instructor, para leerlo sin abrir el panel
import { formatMxn } from '@/data/admin/courses/money';
import { instructorApi } from '@/data/instructor/api';
import { INSTRUCTOR_PAGE_SIZE } from '@/data/instructor/instructorApi';
import type { PanelStatus, StatusReaders } from '@/features/shared/panels/panelStatus';
import { boardsText } from '@/i18n/lanes/boards';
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

async function booking(): Promise<PanelStatus | null> {
  const url = await instructorApi.getBookingUrl();
  return url.ok ? { status: url.value === '' ? text.noBooking : text.booking } : null;
}

export const instructorStatus: StatusReaders = {
  [ids.students]: students,
  [ids.sales]: sales,
  [ids.booking]: booking,
};
