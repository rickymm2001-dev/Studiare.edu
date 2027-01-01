// Fechas importantes del alumno con la bandera studentDates prendida (docs/cierre/partes/calendario.md). La alumna anota
// un parcial, lo ve al recargar, su instructor lo ve con su nombre completo, y una fecha privada, de otra materia o de quien no
// tiene acceso no aparece. El servidor de las fechas es simulado y los datos son inventados
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { SCREENS } from '@/app/screens';
import { FLAGS_KEY } from '@/config/featureFlags';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { STUDENT_DATES_KEY } from '@/data/catalog/studentDatesLocal';
import { addDays, studyDayOf } from '@/engines/studyDay';
import { platformToday } from '@/features/instructor/studentDates';
import { t } from '@/i18n/es-MX';
import { boardsText } from '@/i18n/lanes/boards';
import { chosenDateLabel } from '@/i18n/lanes/panels/instructorPeople';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { isPhone } from '../support/navigation';
import { chooseSection } from './support/panelMenu';
import { installContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { expect, INSTRUCTOR, signIn, STUDENT, test as base } from './support/fixtures';
import { installStudentDatesServer, type StudentDatesServer } from './support/studentDatesServer';

const text = studentDatesText.calendar;
const panel = studentDatesText.instructor;
const CALENDAR = '/calendario';
const SUBJECT = 'Materia de prueba Uno';
const FULL_NAME = 'María Completa de Prueba';
const NO_NAME = { email: 'sin-nombre@prueba.invalid', alias: 'Alias de Prueba' };
const NO_ACCESS = { email: 'sin-acceso@prueba.invalid', alias: 'Persona Sin Acceso' };

const today = studyDayOf(new Date(), 'America/Mexico_City');
const inTen = addDays(today, 10);
const inTwelve = addDays(today, 12);

const test = base.extend<{ dates: StudentDatesServer }>({
  dates: [
    // Pide courses para instalarse después de él. Playwright atiende primero la última ruta registrada
    async ({ context, cloud, courses }, use) => {
      await installContentServer(context, courses);
      await use(
        await installStudentDatesServer(context, cloud, courses, [
          STUDENT.email,
          INSTRUCTOR.email,
          NO_ACCESS.email,
          NO_NAME.email,
        ]),
      );
    },
    { auto: true },
  ],
});

/** La bandera en el servidor y en el navegador, antes de entrar */
const enableFlag = async (
  page: Page,
  cloud: { setFeatureFlags: (flags: Record<string, boolean>) => void },
) => {
  cloud.setFeatureFlags({ studentDates: true });
  await page.addInitScript(
    ([key]) => {
      window.localStorage.setItem(key as string, JSON.stringify({ studentDates: true }));
    },
    [FLAGS_KEY],
  );
};

const addExam = async (
  page: Page,
  input: { day: string; note: string; onlyMe?: boolean; accept?: boolean },
): Promise<void> => {
  const section = page.getByRole('region', { name: text.title });
  await section.getByRole('button', { name: text.add }).click();
  await section.getByLabel(text.form.kind, { exact: true }).selectOption('partial');
  await section.getByLabel(text.form.subject, { exact: true }).selectOption({ label: SUBJECT });
  await section.getByLabel(text.form.day, { exact: true }).fill(input.day);
  await section.getByLabel(text.form.note).fill(input.note);
  // Ninguna de las dos opciones viene puesta
  await expect(section.getByText(studentDatesText.audience.undecided)).toBeVisible();
  if (input.onlyMe) {
    await section.getByRole('radio', { name: text.form.onlyMe }).click();
    await expect(section.getByText(studentDatesText.audience.onlyMe)).toBeVisible();
  } else {
    await section.getByRole('radio', { name: text.form.visible }).click();
    await expect(section.getByText(studentDatesText.audience.instructor)).toBeVisible();
    if (input.accept) await section.getByLabel(text.form.accept).check();
  }
  await section.getByRole('button', { name: text.form.save }).click();
  await expect(section.getByText(text.saved)).toBeVisible();
};

test('el parcial que anota el alumno llega a su instructor con su nombre completo, y lo privado no', async ({
  page,
  cloud,
  courses,
  dates,
}) => {
  await enableFlag(page, cloud);
  await signIn(page, cloud, courses, STUDENT);
  courses.grantAccess(STUDENT.email, { scope: 'subject', targetId: IDS.subjectOne });

  // La alumna anota un parcial y otro solo para sí
  await page.goto(CALENDAR);
  await addExam(page, { day: inTen, note: 'Temas <b>1</b> a 4', accept: true });
  await addExam(page, { day: inTwelve, note: 'Nota privada', onlyMe: true });

  // Siguen ahí al recargar, y la nota se ve como texto
  await page.reload();
  const list = page.getByRole('list', { name: text.listLabel });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByText('Temas <b>1</b> a 4')).toBeVisible();
  await expect(list.getByText(text.seenByInstructor)).toBeVisible();
  await expect(list.getByText(text.onlyMe)).toBeVisible();

  // Lo que el instructor no debe ver. Una fecha de otra materia y la de alguien sin acceso a la suya
  const otherSubject = courses.world.subjects.find((subject) => subject.id !== IDS.subjectOne);
  if (!otherSubject) throw new Error('El mundo de prueba necesita dos materias');
  courses.grantAccess(STUDENT.email, { scope: 'subject', targetId: otherSubject.id });
  cloud.createUser({ ...NO_ACCESS, role: 'student' });
  // Dos dieron su nombre completo en su cuenta, pero solo la alumna aceptó que lo vea el instructor. La otra sale con
  // su alias
  dates.fullNames = {
    [STUDENT.email]: FULL_NAME,
    [NO_ACCESS.email]: 'Nombre Que No Sale',
    [NO_NAME.email]: 'Nombre Sin Permiso',
  };
  cloud.createUser({ ...NO_NAME, role: 'student' });
  courses.grantAccess(NO_NAME.email, { scope: 'subject', targetId: IDS.subjectOne });
  const seed = { kind: 'partial' as const, day: inTen, isPrivate: false };
  dates.dates.push(
    {
      ...seed,
      id: '00000099-0000-4000-8000-000000000001',
      email: STUDENT.email,
      subjectId: otherSubject.id,
      note: 'De otra materia',
    },
    {
      ...seed,
      id: '00000099-0000-4000-8000-000000000002',
      email: NO_ACCESS.email,
      subjectId: IDS.subjectOne,
      note: 'De alguien sin acceso',
    },
    {
      ...seed,
      id: '00000099-0000-4000-8000-000000000003',
      email: NO_NAME.email,
      subjectId: IDS.subjectOne,
      note: '',
    },
  );
  dates.instructorSubjects = [IDS.subjectOne];

  // Entra el instructor en el mismo navegador, sin nada de la sesión anterior. Se espera a que reclame el dispositivo,
  // porque la llamada de la alumna ya cuenta para la espera de signIn
  const claimed = cloud.rpcCalls('claim_device').length;
  await page.evaluate(() => {
    localStorage.clear();
  });
  await signIn(page, cloud, courses, INSTRUCTOR, 'instructor');
  await expect
    .poll(() => cloud.rpcCalls('claim_device').length, { timeout: 20_000 })
    .toBeGreaterThan(claimed);

  await page.goto(panelsNav.paths.instructor);
  await chooseSection(
    page,
    boardsText.instructor.panelsLabel,
    boardsText.instructor.sections.students.title,
  );
  await page.getByRole('tab', { name: boardsText.instructor.tabs.dates }).click();
  const upcoming = page.getByRole('list', { name: panel.upcomingLabel });
  const title = studentDatesText.dayAndTitle(
    // El panel cuenta los días con el calendario y no con el día de estudio, que cambia a las cuatro de la mañana. En la
    // madrugada del 1 de enero los dos caen en años distintos, y el año solo sale cuando no es el de hoy
    studentDatesText.dayLabel(inTen, platformToday(new Date())),
    studentDatesText.dateTitle('partial', SUBJECT),
  );
  await expect(upcoming.getByText(title)).toBeVisible();
  await expect(upcoming.getByText(panel.students(2))).toBeVisible();
  await expect(upcoming.getByText(FULL_NAME)).toBeHidden();
  if (isPhone(page)) await upcoming.getByText(title).click();
  else {
    // Desde 1280 van dos columnas. El más cercano ya viene elegido y sus nombres salen a un lado, no en la lista
    await expect(upcoming.getByRole('button', { name: title })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }
  const names = isPhone(page)
    ? upcoming
    : page.getByRole('region', { name: chosenDateLabel(title) });
  await expect(names.getByText(FULL_NAME)).toBeVisible();
  await expect(names.getByText(NO_NAME.alias)).toBeVisible();
  await expect(names.getByText(STUDENT.alias)).toHaveCount(0);
  await expect(names.getByText('Temas <b>1</b> a 4')).toBeVisible();

  // Solo esos dos. Ni la privada, ni la de otra materia, ni la de quien no tiene acceso, ni el correo
  for (const hidden of [
    'Nota privada',
    'De otra materia',
    'De alguien sin acceso',
    'Nombre Que No Sale',
    'Nombre Sin Permiso',
  ]) {
    await expect(page.getByText(hidden)).toHaveCount(0);
  }
  await expect(page.getByText(NO_ACCESS.alias)).toHaveCount(0);
  expect(dates.instructorReplies.at(-1)).toHaveLength(2);
  expect(Object.keys(dates.instructorReplies.at(-1)?.[0] ?? {}).sort()).toEqual([
    'day',
    'kind',
    'note',
    'student_name',
    'subject_id',
    'subject_title',
  ]);
});

test('quien retira su aceptación deja de tener su nombre a la vista del instructor', async ({
  page,
  cloud,
  courses,
  dates,
}) => {
  await enableFlag(page, cloud);
  await signIn(page, cloud, courses, STUDENT);
  await page.goto(CALENDAR);
  await addExam(page, { day: inTen, note: 'Primera', accept: true });
  expect(Object.keys(dates.consents)).toEqual([STUDENT.email]);
  const section = page.getByRole('region', { name: text.title });
  await section.getByRole('button', { name: text.consent.withdraw }).click();
  await expect(section.getByText(text.consent.withdrawn)).toBeVisible();
  await expect(section.getByRole('button', { name: text.consent.withdraw })).toHaveCount(0);
  expect(dates.consents).toEqual({});
  // La fecha sigue ahí, y una nueva visible vuelve a pedir la aceptación
  await expect(section.getByRole('list', { name: text.listLabel })).toBeVisible();
  await addExam(page, { day: inTwelve, note: 'Segunda', accept: true });
  expect(Object.keys(dates.consents)).toEqual([STUDENT.email]);
});

test('quien no ha aceptado el aviso de privacidad vigente lo acepta antes de guardar una fecha visible', async ({
  page,
  cloud,
  courses,
  dates,
}) => {
  await enableFlag(page, cloud);
  // Una cuenta de antes, que aceptó la versión anterior del aviso
  cloud.createUser({ ...STUDENT, role: 'student', noticeVersion: '2026-12-15b' });
  await signIn(page, cloud, courses, STUDENT);
  await page.goto(CALENDAR);
  const section = page.getByRole('region', { name: text.title });
  await section.getByRole('button', { name: text.add }).click();
  await section.getByLabel(text.form.subject, { exact: true }).selectOption({ label: SUBJECT });
  await section.getByLabel(text.form.day, { exact: true }).fill(inTen);
  await section.getByRole('radio', { name: text.form.visible }).click();
  // El enlace al aviso está en el bloque y junto a la casilla, y abre la página del aviso
  const notice = section.getByRole('region', { name: text.notice.title });
  await expect(notice.getByRole('link', { name: text.notice.read })).toHaveAttribute(
    'href',
    SCREENS.privacyNotice.path,
  );
  await expect(section.getByRole('link', { name: text.form.readNotice })).toBeVisible();
  await section.getByLabel(text.form.accept).check();
  await section.getByRole('button', { name: text.form.save }).click();
  await expect(section.getByText(text.problems.notice_required)).toBeVisible();
  expect(cloud.acceptancesOf(STUDENT.email)).toEqual(['2026-12-15b']);
  expect(dates.dates).toHaveLength(0);

  await notice.getByRole('button', { name: text.notice.accept }).click();
  await expect(notice).toHaveCount(0);
  expect(cloud.acceptancesOf(STUDENT.email)).toEqual(['2026-12-15b', PRIVACY_NOTICE_VERSION]);
  // Lo escrito sigue ahí, con la casilla marcada
  await expect(section.getByLabel(text.form.accept)).toBeChecked();
  await section.getByRole('button', { name: text.form.save }).click();
  await expect(section.getByText(text.saved)).toBeVisible();
  expect(dates.dates).toHaveLength(1);
});

test('sin conexión se ven las últimas conocidas y no se puede guardar', async ({
  page,
  context,
  cloud,
  courses,
}) => {
  await enableFlag(page, cloud);
  await signIn(page, cloud, courses, STUDENT);
  await page.goto(CALENDAR);
  await addExam(page, { day: inTen, note: 'Temas 1 a 4', accept: true });
  await expect(page.getByRole('list', { name: text.listLabel })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(text.offline)).toBeVisible();
  await expect(page.getByRole('list', { name: text.listLabel })).toBeVisible();
  await expect(page.getByRole('button', { name: text.add })).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: text.add })).toBeEnabled();
});

test('Descargar mis datos trae las fechas y Borrar mis datos las quita', async ({
  page,
  cloud,
  courses,
  dates,
}) => {
  await enableFlag(page, cloud);
  await signIn(page, cloud, courses, STUDENT);
  await page.goto(CALENDAR);
  await addExam(page, { day: inTen, note: 'Nota del archivo', onlyMe: true });
  await expect(page.getByRole('list', { name: text.listLabel })).toBeVisible();

  await page.goto(`${SCREENS.settings.path}#privacidad`);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: t.settings.export, exact: true }).click(),
  ]);
  const file = JSON.parse(await readFile(await download.path(), 'utf8')) as {
    courseCloud: { studentDates: unknown };
  };
  expect(file.courseCloud.studentDates).toMatchObject({
    status: 'included',
    data: [{ kind: 'partial', day: inTen, note: 'Nota del archivo', isPrivate: true }],
  });

  await page.getByRole('button', { name: settingsTabsText.privacy.erase, exact: true }).click();
  // El principio del aviso de pregrado, escrito aquí. El trabajo e2e del CI define la audiencia del ENARM para
  // el proceso que corre las pruebas, y ahí t.settings.deleteCloudNote trae el otro texto
  await expect(
    page.getByText('también se borra tu copia allá, con tu bitácora, tus tarjetas'),
  ).toBeVisible();
  await page.getByRole('button', { name: t.settings.delete, exact: true }).click();
  await page.getByRole('button', { name: t.settings.deleteConfirm, exact: true }).click();
  await expect.poll(() => cloud.rpcCalls('delete_my_data').length).toBe(1);
  expect(dates.dates).toHaveLength(0);
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), STUDENT_DATES_KEY))
    .toBeNull();
});

test('con la bandera apagada el calendario no trae la sección', async ({
  page,
  cloud,
  courses,
}) => {
  await signIn(page, cloud, courses, STUDENT);
  await page.goto(CALENDAR);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: text.title })).toHaveCount(0);
  expect(cloud.rpcCalls('my_student_dates')).toHaveLength(0);
});
