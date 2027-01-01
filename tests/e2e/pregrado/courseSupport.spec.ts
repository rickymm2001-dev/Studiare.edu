// Pregrado, seguimiento del instructor por WhatsApp y sesión semanal en Google Meet. La nube simulada contesta las
// funciones del seguimiento con datos inventados (número y enlaces de prueba). La ficha vende los dos niveles sin número,
// Mis cursos da WhatsApp, Meet, Google Calendar y el grupo, la clase da el botón verde de dudas y la invitación deja entrar
import type { Page } from '@playwright/test';
import { FLAGS_KEY } from '@/config/featureFlags';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { supportLaneText } from '@/i18n/lanes/support';
import { FAKE_SUPABASE_URL } from '../support/fakeSupabaseConfig';
import { IDS } from './support/courseWorld';
import { expect, signIn, STUDENT, test } from './support/fixtures';

const text = supportLaneText;
const SHOTS = process.env.SUPPORT_SHOTS;

const PHONE = '+520000000000';
const MEET = 'https://meet.google.com/aaa-bbbb-ccc';

const publicRow = {
  active: true,
  reply_hours_min: 4,
  reply_hours_max: 6,
  service_hours: 'de 8 a 22 h',
  live_threshold_pct: 50,
  has_live: true,
  group_max: 8,
  instructor_name: 'Instructora de prueba',
  instructor_credential: 'Médica de prueba en Medicina Interna',
  live_weekday: 4,
  live_time: '20:00',
  live_minutes: 60,
};

function mineRow(group: boolean) {
  return {
    subject_id: IDS.subjectOne,
    subject_slug: 'materia-uno',
    subject_title: 'Materia de prueba Uno',
    instructor_name: 'Instructora de prueba',
    instructor_credential: null,
    coverage_pct: 100,
    live_threshold_pct: 50,
    tier: 'group',
    whatsapp_e164: PHONE,
    reply_hours_min: 4,
    reply_hours_max: 6,
    service_hours: 'de 8 a 22 h',
    live_url: MEET,
    live_weekday: 4,
    live_time: '20:00',
    live_minutes: 60,
    group_max: 8,
    group_id: group ? '00000099-0000-4000-8000-000000000001' : null,
    group_name: group ? 'Los de prueba' : null,
    group_code: group ? 'ABCD2345' : null,
    group_live_url: group ? MEET : null,
    group_live_weekday: group ? 4 : null,
    group_live_time: group ? '20:00' : null,
    group_live_minutes: group ? 60 : null,
    group_members: group ? ['Alumna Prueba', 'Amigo de prueba'] : null,
    group_is_mine: group,
  };
}

async function routeSupport(page: Page, state: { group: boolean }) {
  const json = (body: unknown) => ({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/public_course_support*`, (route) =>
    route.fulfill(json([publicRow])),
  );
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/my_course_support*`, (route) =>
    route.fulfill(json([mineRow(state.group)])),
  );
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/create_study_group*`, (route) => {
    state.group = true;
    return route.fulfill(json('ABCD2345'));
  });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/study_group_preview*`, (route) =>
    route.fulfill(
      json([
        {
          group_name: 'Los de prueba',
          subject_id: IDS.subjectOne,
          subject_slug: 'materia-uno',
          subject_title: 'Materia de prueba Uno',
          members: 2,
          group_max: 8,
          live_threshold_pct: 50,
          my_coverage_pct: 100,
          already_member: false,
          full_group: false,
        },
      ]),
    ),
  );
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/join_study_group*`, (route) =>
    route.fulfill(json(IDS.subjectOne)),
  );
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

test.describe('seguimiento por WhatsApp y Meet', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    cloud.setFeatureFlags({ courseCart: true, courseSupport: true });
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(
          key as string,
          JSON.stringify({ courseCart: true, courseSupport: true }),
        );
      },
      [FLAGS_KEY],
    );
    await signIn(page, cloud, courses, STUDENT);
  });

  test('la ficha vende los dos niveles sin enseñar el número', async ({ page }, testInfo) => {
    await routeSupport(page, { group: false });
    await page.goto('/cursos/materia-uno');
    const region = page.getByRole('region', { name: text.perks.title });
    await expect(region).toBeVisible();
    await expect(region.getByText(text.perks.tiers.whatsapp.title)).toBeVisible();
    await expect(region.getByText(text.perks.tiers.group.title)).toBeVisible();
    await expect(region).not.toContainText(PHONE);
    await shot(page, `ficha-${testInfo.project.name}`);
  });

  test('Mis cursos da WhatsApp, Meet, Google Calendar y arma el grupo', async ({
    page,
    courses,
  }, testInfo) => {
    courses.grantAccess(STUDENT.email, { scope: 'subject', targetId: IDS.subjectOne });
    const state = { group: false };
    await routeSupport(page, state);
    await page.goto('/mis-cursos');
    const chat = page.getByRole('link', {
      name: text.mine.whatsappLabel('Instructora de prueba', 'Materia de prueba Uno'),
    });
    await expect(chat).toHaveAttribute('href', /^https:\/\/wa\.me\/520000000000\?text=/);
    await expect(
      page.getByRole('link', { name: text.mine.live.joinLabel('Materia de prueba Uno') }),
    ).toHaveAttribute('href', MEET);
    await expect(
      page.getByRole('link', { name: text.mine.live.calendarLabel('Materia de prueba Uno') }),
    ).toHaveAttribute('href', /calendar\.google\.com/);
    await shot(page, `mis-cursos-sin-grupo-${testInfo.project.name}`);
    await page.locator('summary').filter({ hasText: text.mine.group.title }).click();
    await page.getByLabel(text.mine.group.nameLabel).fill('Los de prueba');
    await page.getByRole('button', { name: text.mine.group.create }).click();
    await expect(page.getByRole('link', { name: text.mine.group.invite })).toBeVisible();
    await shot(page, `mis-cursos-con-grupo-${testInfo.project.name}`);
  });

  test('la clase tiene el botón verde para mandar las dudas por WhatsApp y la carpeta Mis dudas', async ({
    page,
    courses,
  }, testInfo) => {
    courses.grantAccess(STUDENT.email, { scope: 'subject', targetId: IDS.subjectOne });
    await routeSupport(page, { group: false });
    await page.goto(`/clase/${IDS.lessonMain}`);
    await expect(page.getByRole('button', { name: lessonLaneText.notes.sendDoubts })).toBeVisible();
    await shot(page, `clase-${testInfo.project.name}`);
    await page.getByRole('tab', { name: lessonLaneText.tabs.doubts }).click();
    const folder = page.getByRole('tabpanel', { name: lessonLaneText.tabs.doubts });
    await expect(folder.getByText(lessonLaneText.doubts.empty)).toBeVisible();
    await expect(
      folder.getByRole('button', { name: lessonLaneText.doubts.sendNone }),
    ).toBeVisible();
    await shot(page, `clase-mis-dudas-${testInfo.project.name}`);
  });

  test('la invitación deja entrar al grupo', async ({ page, courses }, testInfo) => {
    courses.grantAccess(STUDENT.email, { scope: 'subject', targetId: IDS.subjectOne });
    await routeSupport(page, { group: false });
    await page.goto('/grupo/ABCD2345');
    await expect(page.getByRole('heading', { level: 1, name: text.join.title })).toBeVisible();
    await shot(page, `invitacion-${testInfo.project.name}`);
    await page.getByRole('button', { name: text.join.joinButton }).click();
    await expect(page.getByText(text.join.joined)).toBeVisible();
  });
});
