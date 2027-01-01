// Fechas importantes del alumno con la bandera studentDates prendida (docs/cierre/partes/calendario.md). La alumna anota
// un parcial, lo ve al recargar, su instructor lo ve con su nombre completo, y una fecha privada, de otra materia, de quien no
// tiene acceso o que no es un examen no aparece. El servidor de las fechas es simulado y los datos son inventados. Casi todas
// van con el calendario nuevo, y una con la base que todavía no tiene sus funciones
import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { SCREENS } from '@/app/screens';
import { FLAGS_KEY } from '@/config/featureFlags';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { STUDENT_DATES_KEY } from '@/data/catalog/studentDatesLocal';
import { addDays, studyDayOf } from '@/engines/studyDay';
import { platformToday } from '@/features/instructor/studentDates';
import { t } from '@/i18n/es-MX';
import { boardsText } from '@/i18n/lanes/boards';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { chosenDateLabel } from '@/i18n/lanes/panels/instructorPeople';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { isPhone } from '../support/navigation';
import { chooseSection } from './support/panelMenu';
import { installContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { expect, INSTRUCTOR, signIn, STUDENT, test as base } from './support/fixtures';
import { installStudentDatesServer, type StudentDatesServer } from './support/studentDatesServer';

const text = studentDatesText.calendar;
const next = calendarDatesText;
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

/** La fecha nueva abierta desde el botón de agregar. En la computadora es una burbuja y en el teléfono un diálogo */
const openNew = async (page: Page): Promise<Locator> => {
  await page.getByRole('button', { name: next.add, exact: true }).click();
  const form = page.getByRole('dialog', { name: text.form.newTitle });
  await expect(form).toBeVisible();
  return form;
};
/** Lo que sigue, a un lado del calendario, con las fechas que vienen */
const upNext = (page: Page) =>
  page.getByRole('region', { name: studentCalendarText.next.title }).getByRole('listitem');
/** El día elegido, con todo lo suyo */
const myDay = (page: Page) => page.getByRole('region', { name: studentCalendarText.day.title });
/**
 * Al guardar, el calendario se va al día de la fecha y ahí se lee. Lo que sigue no repite lo del día elegido, y de regreso en
 * hoy ya la trae
 */
const backToToday = async (page: Page, saved: string): Promise<void> => {
  await expect(myDay(page).getByRole('listitem').filter({ hasText: saved })).toBeVisible();
  await expect(upNext(page).filter({ hasText: saved })).toHaveCount(0);
  await page.getByRole('button', { name: t.calendar.today, exact: true }).click();
  await expect(upNext(page).filter({ hasText: saved })).toBeVisible();
};

const addExam = async (
  page: Page,
  input: { day: string; note: string; share?: boolean; accept?: boolean },
): Promise<void> => {
  const form = await openNew(page);
  await form.getByRole('radio', { name: studentDatesText.kinds.partial, exact: true }).check();
  await form.getByLabel(text.form.subject, { exact: true }).selectOption({ label: SUBJECT });
  await form.getByLabel(text.form.day, { exact: true }).fill(input.day);
  // La casilla nunca viene marcada, y mientras tanto dice que solo la verá el alumno
  const share = form.getByRole('checkbox', { name: next.form.share });
  await expect(share).not.toBeChecked();
  await expect(form.getByText(next.form.shareOff)).toBeVisible();
  // La nota está en Más opciones, que conserva lo que ya se eligió
  await form.getByRole('button', { name: next.form.more }).click();
  await expect(form.getByLabel(text.form.day, { exact: true })).toHaveValue(input.day);
  await form.getByLabel(text.form.note).fill(input.note);
  if (input.share) {
    await share.check();
    await expect(form.getByText(next.form.shareOn)).toBeVisible();
    const accept = form.getByRole('checkbox', { name: text.form.accept });
    if (input.accept) await accept.check();
    else await expect(accept).toHaveCount(0);
  }
  await form.getByRole('button', { name: text.form.save }).click();
  await expect(form).toBeHidden();
  await backToToday(page, input.note);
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
  await addExam(page, { day: inTen, note: 'Temas <b>1</b> a 4', share: true, accept: true });
  await addExam(page, { day: inTwelve, note: 'Nota privada' });

  // Siguen ahí al recargar, y la nota se ve como texto
  await page.reload();
  await expect(upNext(page)).toHaveCount(2);
  // Las fechas guardadas en el equipo salen antes que los paneles del calendario, que se bajan aparte. Agregar sale con ellos
  await expect(page.getByRole('button', { name: next.add, exact: true })).toBeVisible();
  for (const [note, shared, said] of [
    ['Temas <b>1</b> a 4', true, text.seenByInstructor],
    ['Nota privada', false, next.form.shareOff],
  ] as const) {
    // El detalle dice quién la ve
    await upNext(page).filter({ hasText: note }).getByRole('button').click();
    const detail = page.getByRole('dialog', { name: next.detail.label });
    await expect(detail.getByText(note)).toBeVisible();
    await expect(detail.getByText(said)).toBeVisible();
    await expect(detail.getByRole('checkbox', { name: next.form.share })).toBeChecked({
      checked: shared,
    });
    await page.keyboard.press('Escape');
    await expect(detail).toBeHidden();
  }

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
    // De antes del calendario nuevo. Estaba visible y no es un examen, así que ya no sale
    {
      ...seed,
      id: '00000099-0000-4000-8000-000000000004',
      email: STUDENT.email,
      kind: 'other',
      subjectId: IDS.subjectOne,
      note: 'No es un examen',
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

  // Solo esos dos. Ni la privada, ni la de otra materia, ni la de quien no tiene acceso, ni la que no es un examen
  for (const hidden of [
    'Nota privada',
    'De otra materia',
    'De alguien sin acceso',
    'No es un examen',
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
  await addExam(page, { day: inTen, note: 'Primera', share: true, accept: true });
  expect(Object.keys(dates.consents)).toEqual([STUDENT.email]);
  const consent = page.getByRole('region', { name: next.consentLabel });
  await consent.getByRole('button', { name: text.consent.withdraw }).click();
  // El aviso también se anuncia en un texto oculto que empieza con «Aviso»
  await expect(page.getByText(text.consent.withdrawn, { exact: true })).toBeVisible();
  await expect(consent).toHaveCount(0);
  expect(dates.consents).toEqual({});
  // La fecha sigue ahí, y una nueva visible vuelve a pedir la aceptación
  await expect(upNext(page)).toHaveCount(1);
  await addExam(page, { day: inTwelve, note: 'Segunda', share: true, accept: true });
  expect(Object.keys(dates.consents)).toEqual([STUDENT.email]);
  // Con la aceptación vigente la siguiente ya no la pide
  await addExam(page, { day: addDays(today, 14), note: 'Tercera', share: true });
  expect(dates.dates.filter((date) => !date.isPrivate)).toHaveLength(3);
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
  const form = await openNew(page);
  await form.getByLabel(text.form.subject, { exact: true }).selectOption({ label: SUBJECT });
  await form.getByLabel(text.form.day, { exact: true }).fill(inTen);
  await form.getByRole('checkbox', { name: next.form.share }).check();
  // El enlace al aviso está en el bloque y junto a la casilla, y abre la página del aviso
  const notice = form.getByRole('region', { name: text.notice.title });
  await expect(notice.getByRole('link', { name: text.notice.read })).toHaveAttribute(
    'href',
    SCREENS.privacyNotice.path,
  );
  await expect(form.getByRole('link', { name: text.form.readNotice })).toBeVisible();
  const accept = form.getByRole('checkbox', { name: text.form.accept });
  await accept.check();
  await form.getByRole('button', { name: next.form.save, exact: true }).click();
  await expect(form.getByText(text.problems.notice_required)).toBeVisible();
  expect(cloud.acceptancesOf(STUDENT.email)).toEqual(['2026-12-15b']);
  expect(dates.dates).toHaveLength(0);

  await notice.getByRole('button', { name: text.notice.accept }).click();
  await expect(notice).toHaveCount(0);
  expect(cloud.acceptancesOf(STUDENT.email)).toEqual(['2026-12-15b', PRIVACY_NOTICE_VERSION]);
  // Lo escrito sigue ahí, con la casilla marcada
  await expect(accept).toBeChecked();
  await form.getByRole('button', { name: next.form.save, exact: true }).click();
  await expect(form).toBeHidden();
  await backToToday(page, SUBJECT);
  await expect(upNext(page)).toHaveCount(1);
  expect(dates.dates).toMatchObject([{ kind: 'partial', day: inTen, isPrivate: false }]);
});

test('un pendiente se anota con su hora, no se comparte y se palomea en Mi día', async ({
  page,
  cloud,
  courses,
  dates,
}) => {
  await enableFlag(page, cloud);
  await signIn(page, cloud, courses, STUDENT);
  await page.goto(CALENDAR);
  const form = await openNew(page);
  await form.getByRole('button', { name: next.groups.pending }).click();
  // Solo un examen se puede compartir
  await expect(form.getByRole('checkbox', { name: next.form.share })).toHaveCount(0);
  await form.getByRole('textbox', { name: next.form.title }).fill('Entregar la práctica');
  await form.getByRole('checkbox', { name: next.allDay }).uncheck();
  await form.getByLabel(next.form.startsAt).fill('16:00');
  await form.getByRole('button', { name: next.form.save, exact: true }).click();
  await expect(form).toBeHidden();
  const done = myDay(page).getByRole('checkbox', {
    name: next.detail.markDoneFor('Entregar la práctica'),
  });
  await expect(done).not.toBeChecked();
  await done.click();
  await expect.poll(() => dates.dates[0]?.doneAt ?? null).not.toBeNull();
  await page.reload();
  await expect(done).toBeChecked();
  expect(dates.dates).toMatchObject([
    { kind: 'pending', title: 'Entregar la práctica', startsAt: '16:00', isPrivate: true },
  ]);
  // Con el calendario nuevo no se usan las lecturas de antes, que no traen los pendientes
  expect(dates.calls).toContain('my_calendar_dates');
  expect(dates.calls).not.toContain('my_student_dates');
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
  await addExam(page, { day: inTen, note: 'Temas 1 a 4', share: true, accept: true });
  await context.setOffline(true);
  await expect(page.getByText(text.offline)).toBeVisible();
  await expect(upNext(page).filter({ hasText: 'Temas 1 a 4' })).toBeVisible();
  // Sin conexión agregar no se ofrece
  const add = page.getByRole('button', { name: next.add, exact: true });
  await expect(add).toHaveCount(0);
  await context.setOffline(false);
  await expect(add).toBeVisible();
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
  await addExam(page, { day: inTen, note: 'Nota del archivo' });
  dates.dates.push({
    id: '00000099-0000-4000-8000-000000000005',
    email: STUDENT.email,
    kind: 'pending',
    subjectId: null,
    day: inTwelve,
    title: 'Pendiente del archivo',
    startsAt: '09:00',
    note: '',
    isPrivate: true,
  });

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
    data: [
      { kind: 'partial', day: inTen, note: 'Nota del archivo', isPrivate: true },
      { kind: 'pending', day: inTwelve, title: 'Pendiente del archivo', startsAt: '09:00' },
    ],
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

test('si la base todavía no tiene el calendario nuevo, queda la sección de antes', async ({
  page,
  cloud,
  courses,
  dates,
}) => {
  dates.details = false;
  await enableFlag(page, cloud);
  await signIn(page, cloud, courses, STUDENT);
  await page.goto(CALENDAR);
  const section = page.getByRole('region', { name: text.title });
  await section.getByRole('button', { name: text.add }).click();
  await section.getByLabel(text.form.kind, { exact: true }).selectOption('partial');
  await section.getByLabel(text.form.subject, { exact: true }).selectOption({ label: SUBJECT });
  await section.getByLabel(text.form.day, { exact: true }).fill(inTen);
  await section.getByLabel(text.form.note).fill('Temas 1 a 4');
  // Ninguna de las dos opciones viene puesta
  await expect(section.getByText(studentDatesText.audience.undecided)).toBeVisible();
  await section.getByRole('radio', { name: text.form.onlyMe }).click();
  await expect(section.getByText(studentDatesText.audience.onlyMe)).toBeVisible();
  await section.getByRole('radio', { name: text.form.visible }).click();
  await expect(section.getByText(studentDatesText.audience.instructor)).toBeVisible();
  await section.getByLabel(text.form.accept).check();
  await section.getByRole('button', { name: text.form.save }).click();
  await expect(section.getByText(text.saved)).toBeVisible();

  await page.reload();
  const list = page.getByRole('list', { name: text.listLabel });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list.getByText('Temas 1 a 4')).toBeVisible();
  await expect(list.getByText(text.seenByInstructor)).toBeVisible();
  expect(Object.keys(dates.consents)).toEqual([STUDENT.email]);
  expect(dates.dates).toMatchObject([{ kind: 'partial', day: inTen, isPrivate: false }]);
  // Se guardó con la función de antes, sin intentar la que no existe
  expect(dates.calls).toContain('save_student_date');
  expect(dates.calls).not.toContain('save_calendar_date');
});

test('con la bandera apagada el calendario no trae la sección', async ({
  page,
  cloud,
  courses,
  dates,
}) => {
  await signIn(page, cloud, courses, STUDENT);
  await page.goto(CALENDAR);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: text.title })).toHaveCount(0);
  await expect(page.getByRole('button', { name: next.add, exact: true })).toHaveCount(0);
  expect(dates.calls).toEqual([]);
});
