// Pregrado, eliminar un curso. El instructor lo solicita desde su página, y el administrador lo elimina escribiendo su
// nombre, deja de verse en la tienda y lo restaura. Todo contra la nube simulada
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { installContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { ADMIN, expect, INSTRUCTOR, signIn, STUDENT, test } from './support/fixtures';

const { admin, hints, instructor, student, reasonLabel } = courseDeletionText;
const { prices } = panelsLaneText.courseAdmin;
const TITLE = 'Materia de prueba Uno';

test('el instructor solicita eliminar su curso y puede cancelar', async ({
  page,
  context,
  cloud,
  courses,
}) => {
  await installContentServer(context, courses);
  await signIn(page, cloud, courses, INSTRUCTOR, 'instructor');
  const course = courses.world.subjects.find((row) => row.id === IDS.subjectOne);
  if (!course) throw new Error('Falta el curso de prueba');
  course.instructorId = cloud.userByEmail(INSTRUCTOR.email)?.id ?? null;
  await page.goto(panelsLaneText.instructor.subjectPath(IDS.subjectOne));
  // Está en el menú del curso. Sin motivo el botón no se apaga, dice qué falta y no manda nada
  await page
    .getByRole('button', { name: panelsLaneText.instructor.subjects.menuFor(TITLE) })
    .click();
  await page.getByRole('menuitem', { name: instructor.button }).click();
  const send = page.getByRole('button', { name: instructor.confirm });
  await send.click();
  await expect(page.getByText(hints.reason_required ?? '')).toBeVisible();
  expect(course.status).toBe('published');
  await page.getByRole('textbox', { name: reasonLabel }).fill('Se junta con otro curso');
  await send.click();
  await expect(page.getByText(instructor.sent)).toBeVisible();
  expect(course.status).toBe('published');
  await page.goto(panelsNav.paths.instructorCourses);
  await expect(page.getByText(instructor.badgePending)).toBeVisible();
  await page.goto(panelsLaneText.instructor.subjectPath(IDS.subjectOne));
  await page.getByRole('button', { name: instructor.withdraw }).click();
  await expect(page.getByText(instructor.withdrawn)).toBeVisible();
});

test('el administrador elimina un curso, sale de la tienda y lo restaura', async ({
  page,
  context,
  cloud,
  courses,
  adminServers,
}) => {
  expect(adminServers).toBeDefined();
  await installContentServer(context, courses);
  await signIn(page, cloud, courses, ADMIN, 'admin');
  // La tienda lista las unidades. Al eliminar la materia también salen las suyas
  const inStore = page.getByRole('link', { name: 'Bloque de prueba A' });
  const other = page.getByRole('link', { name: 'Bloque de prueba C' });
  await page.goto(panelsNav.paths.adminCourses);
  await page.getByRole('button', { name: prices.courseMenu(TITLE) }).click();
  await page.getByRole('menuitem', { name: admin.button }).click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('textbox', { name: reasonLabel }).fill('Ya no se da');
  const confirm = dialog.getByRole('button', { name: admin.confirm });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox', { name: admin.typeName(TITLE) }).fill(TITLE);
  await confirm.click();
  await expect(page.getByText(admin.done(TITLE))).toBeVisible();
  await page.goto(shellNavText.paths.catalog);
  await expect(other.first()).toBeVisible();
  await expect(inStore).toHaveCount(0);

  await page.goto(panelsNav.paths.adminCourses);
  await page.getByRole('button', { name: prices.removedOpen(1) }).click();
  await page.getByRole('button', { name: admin.restoreFor(TITLE) }).click();
  await page.getByRole('button', { name: admin.restoreConfirm }).click();
  await expect(page.getByText(admin.restored(TITLE))).toBeVisible();
  await page.goto(shellNavText.paths.catalog);
  await expect(inStore.first()).toBeVisible();
});

test('quien ya tiene acceso lo conserva, con la marca de que no está a la venta', async ({
  page,
  cloud,
  courses,
  deletion,
}) => {
  await signIn(page, cloud, courses, STUDENT);
  courses.grantAccess(STUDENT.email, { scope: 'subject', targetId: IDS.subjectOne });
  deletion.answer({ user: 'admin-de-prueba', role: 'admin' }, 'admin_remove_course', {
    p_subject: IDS.subjectOne,
    p_reason: 'Ya no se da',
  });
  await page.goto('/mis-cursos');
  const card = page.getByRole('region', { name: TITLE });
  await expect(card.getByText(student.badge)).toBeVisible();
});
