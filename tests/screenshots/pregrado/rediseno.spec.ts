// Capturas con las mismas banderas que hoy tiene el sitio en vivo (platform_settings, 28 de diciembre de 2026). Datos
// inventados y nube simulada
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { t } from '@/i18n/es-MX';
import { IDS } from '../../e2e/pregrado/support/courseWorld';
import { expect, setFlags, signIn, STUDENT, test } from '../../e2e/pregrado/support/fixtures';
import { installInstructorServer } from '../../e2e/pregrado/support/instructorServer';

test.use({ actionTimeout: 10_000, navigationTimeout: 20_000 });
const LIVE = {
  blog: false,
  courseCart: true,
  googleSignIn: true,
  alumniReviews: true,
  courseReviews: true,
  courseSupport: true,
  courseWallets: true,
  courseDeletion: true,
  courseWaitlist: true,
  referralRewards: true,
  courseMercadoPago: true,
  courseStripeHosted: true,
  instructorProfiles: true,
  landingInstructors: true,
};
const DIR = 'capturas-pregrado/rediseno';
async function snap(page: Page, info: TestInfo, name: string): Promise<void> {
  mkdirSync(DIR, { recursive: true });
  const device = info.project.name === 'pregrado-mobile' ? 'telefono' : 'compu';
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(DIR, `vivo-${name}-${device}.jpg`), type: 'jpeg', quality: 80, fullPage: true, timeout: 20_000 });
}
async function servers(page: Page): Promise<void> {
  await installInstructorServer(page.context());
  const reply = async (name: string, body: unknown) => {
    await page.context().route(`**/rest/v1/rpc/${name}*`, async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
        body: JSON.stringify(body),
      });
    });
  };
  const person = (name: string, rating: number, body: string) => ({
    display_name: name,
    teachers: ['noe_ceballos'],
    rating,
    body,
    created_at: '2026-12-01T10:00:00+00:00',
  });
  await reply('public_alumni_reviews', [
    person('Persona A', 5, 'Reseña de relleno, solo de prueba.'),
    person('Persona B', 4, 'Otra reseña de relleno para ver el acomodo.'),
  ]);
  await reply('public_reviews', []);
  await reply('my_review', [{ can_review: false, rating: null, body: null }]);
  await reply('my_course_support', [
    {
      subject_id: IDS.subjectOne,
      subject_slug: 'materia-uno',
      subject_title: 'Materia de prueba Uno',
      instructor_name: 'Instructora de prueba',
      instructor_credential: null,
      coverage_pct: 100,
      live_threshold_pct: 50,
      tier: 'group',
      whatsapp_e164: '+520000000000',
      reply_hours_min: 4,
      reply_hours_max: 6,
      service_hours: 'de 8 a 22 h',
      live_url: 'https://meet.google.com/aaa-bbbb-ccc',
      live_weekday: 4,
      live_time: '20:00',
      live_minutes: 60,
      group_max: 8,
      group_id: null,
      group_name: null,
      group_code: null,
      group_live_url: null,
      group_live_weekday: null,
      group_live_time: null,
      group_live_minutes: null,
      group_members: null,
      group_is_mine: false,
      has_live: true,
    },
  ]);
}
for (const [name, path] of [
  ['01-entrar', '/acceso/entrar'],
  ['02-registro', '/acceso/registro'],
] as const) {
  test(name, async ({ page, cloud, courses: _c }, info) => {
    await setFlags(page, cloud, LIVE);
    await page.goto(path);
    await expect(page.getByRole('button', { name: /Google/ })).toBeVisible();
    await snap(page, info, name);
  });
}
test('04 y 06 tienda y reseñas', async ({ page, cloud, courses }, info) => {
  await setFlags(page, cloud, LIVE);
  await servers(page);
  await signIn(page, cloud, courses, STUDENT);
  await page.goto('/cursos');
  await expect(page.getByRole('tab', { name: 'Reseñas' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Blog' })).toHaveCount(0);
  await snap(page, info, '04-tienda');
  await page.getByRole('tab', { name: 'Instructor' }).click();
  await snap(page, info, '05-instructor');
  await page.getByRole('tab', { name: 'Reseñas' }).click();
  await expect(page.getByText('Persona A')).toBeVisible();
  await snap(page, info, '06-resenas');
});
test('08 carrito', async ({ page, cloud, courses }, info) => {
  test.setTimeout(75_000);
  await setFlags(page, cloud, LIVE);
  await servers(page);
  await signIn(page, cloud, courses, STUDENT);
  await page.goto('/cursos/materia-uno');
  await page.getByRole('button', { name: /^Agregar curso completo.* al carrito/i }).first().click();
  await page.waitForTimeout(800);
  await page.goto('/carrito');
  await expect(page.getByRole('radio', { name: /Mercado Pago/ })).toBeVisible();
  await snap(page, info, '08-carrito');
  await page.getByLabel(t.lanes.cart.coupon.label).fill('PRUEBA10');
  await page.getByRole('button', { name: t.lanes.cart.coupon.apply }).click();
  await expect(page.getByText(t.lanes.cart.coupon.applied('PRUEBA10')).last()).toBeVisible();
  await snap(page, info, '08-carrito-cupon');
});
test('11 mis cursos', async ({ page, cloud, courses }, info) => {
  await setFlags(page, cloud, LIVE);
  await servers(page);
  await signIn(page, cloud, courses, STUDENT);
  courses.grantAccess(STUDENT.email, {
    scope: 'block',
    targetId: IDS.blockB,
    source: 'purchase',
    endsAt: new Date(Date.now() + 40 * 86_400_000).toISOString(),
  });
  await page.goto('/mis-cursos');
  await expect(page.getByText('Materia de prueba Uno').first()).toBeVisible();
  await snap(page, info, '11-mis-cursos');
});
test('20 clase por ancho', async ({ page, cloud, courses }, info) => {
  test.skip(info.project.name === 'pregrado-mobile');
  await setFlags(page, cloud, LIVE);
  await servers(page);
  await signIn(page, cloud, courses, STUDENT);
  courses.grantAccess(STUDENT.email, {
    scope: 'block',
    targetId: IDS.blockA,
    source: 'purchase',
    endsAt: new Date(Date.now() + 40 * 86_400_000).toISOString(),
  });
  for (const width of [1024, 1180, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/clase/${IDS.lessonMain}`);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await snap(page, info, `20-clase-${String(width)}`);
  }
});
