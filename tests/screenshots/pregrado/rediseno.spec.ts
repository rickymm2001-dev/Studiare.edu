// Capturas para revisar el rediseño del 28 de diciembre de 2026. Datos inventados y nube simulada. Cada vista es su
// propia prueba, para que una que falle no se lleve a las demás
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { IDS } from '../../e2e/pregrado/support/courseWorld';
import { expect, setFlags, signIn, STUDENT, test } from '../../e2e/pregrado/support/fixtures';
import {
  installInstructorServer,
  TEST_INSTRUCTOR,
} from '../../e2e/pregrado/support/instructorServer';

test.use({ actionTimeout: 10_000, navigationTimeout: 20_000 });

const DIR = 'capturas-pregrado/rediseno';
async function snap(page: Page, info: TestInfo, name: string): Promise<void> {
  mkdirSync(DIR, { recursive: true });
  const device = info.project.name === 'pregrado-mobile' ? 'telefono' : 'compu';
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(DIR, `${name}-${device}.jpg`), type: 'jpeg', quality: 80, fullPage: true, timeout: 20_000 });
}
for (const [name, path] of [
  ['01-entrar', '/acceso/entrar'],
  ['02-registro', '/acceso/registro'],
  ['03-recuperar', '/acceso/recuperar'],
] as const) {
  test(name, async ({ page, courses: _c }, info) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await snap(page, info, name);
  });
}

type View = { name: string; path: string; own?: boolean; other?: boolean; tab?: number; cart?: boolean; profile?: boolean; dark?: boolean };
const COURSE = '/cursos/materia-uno/bloque-a';
const VIEWS: View[] = [
  { name: '04-tienda', path: '/cursos', dark: true },
  { name: '05-curso', path: COURSE, dark: true },
  { name: '06-curso-pestana1', path: COURSE, tab: 1 },
  { name: '06-curso-pestana2', path: COURSE, tab: 2 },
  { name: '06-curso-pestana3', path: COURSE, tab: 3 },
  { name: '07-instructor', path: `/instructores/${TEST_INSTRUCTOR.slug}` },
  { name: '08-carrito', path: '/carrito', cart: true, dark: true },
  { name: '09-inicio', path: '/', own: true, dark: true },
  { name: '09-inicio-vacio', path: '/' },
  { name: '10-mis-cursos', path: '/mis-cursos', own: true, dark: true },
  { name: '10-mis-cursos-recomendados', path: '/mis-cursos', own: true, other: true, dark: true },
  { name: '11-mis-compras', path: '/cuenta/compras', own: true },
  { name: '12-clase', path: `/clase/${IDS.lessonMain}`, own: true, dark: true },
  { name: '13-estudio', path: '/repasar', own: true },
  { name: '14-progreso', path: '/progreso', own: true },
  { name: '15-calendario', path: '/calendario', own: true },
  { name: '16-blog', path: '/blog', own: true },
  { name: '17-perfil', path: '/configuracion', own: true },
  { name: '18-menu-del-perfil', path: '/', own: true, profile: true },
];
for (const view of VIEWS) {
  for (const scheme of view.dark ? (['light', 'dark'] as const) : (['light'] as const)) {
    test(`${view.name} ${scheme}`, async ({ page, cloud, courses }, info) => {
      test.skip(view.profile === true && info.project.name === 'pregrado-mobile');
      test.setTimeout(75_000);
      await setFlags(page, cloud, { courseCart: true, instructorProfiles: true, blog: true });
      await installInstructorServer(page.context());
      await signIn(page, cloud, courses, STUDENT);
      if (view.own) {
        courses.grantAccess(STUDENT.email, {
          scope: 'block',
          targetId: view.other ? IDS.blockB : IDS.blockA,
          source: 'purchase',
          endsAt: new Date(Date.now() + 40 * 86_400_000).toISOString(),
        });
        courses.setWatched(STUDENT.email, IDS.lessonMain, 600);
      }
      if (scheme === 'dark') {
        await page.goto('/');
        await page.getByRole('button', { name: /oscuro/i }).first().click();
        await page.waitForTimeout(500);
      }
      if (view.cart) {
        await page.goto(COURSE);
        await page.getByRole('button', { name: /^Agregar .* al carrito/i }).first().click();
        await page.waitForTimeout(800);
      }
      await page.goto(view.path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      if (view.tab !== undefined) {
        const tab = page.getByRole('tab').nth(view.tab);
        await page.waitForTimeout(800);
        if ((await tab.count()) === 0) return;
        await tab.click();
      }
      if (view.profile) {
        await page.getByRole('button', { name: shellNavText.account.title, exact: true }).click();
      }
      await snap(page, info, `${view.name}${scheme === 'dark' ? '-oscuro' : ''}`);
    });
  }
}

for (const own of [false, true]) {
  test(`06-resenas ${String(own)}`, async ({ page, cloud, courses }, info) => {
    test.setTimeout(75_000);
    await setFlags(page, cloud, { courseCart: true, instructorProfiles: true, courseReviews: true });
    await installInstructorServer(page.context());
    const row = (rating: number, name: string, body: string) => ({
      rating,
      body,
      created_at: '2026-12-01T10:00:00+00:00',
      updated_at: '2026-12-01T10:00:00+00:00',
      display_name: name,
      average_rating: 4.5,
      review_count: 2,
    });
    const answer = (body: unknown) => ({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: JSON.stringify(body),
    });
    await page.context().route('**/rest/v1/rpc/public_reviews', async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fallback();
      return route.fulfill(answer([row(5, 'Persona A', 'Reseña de relleno, solo de prueba.'), row(4, 'Persona B', 'Otra reseña de relleno para ver el acomodo.')]));
    });
    await page.context().route('**/rest/v1/rpc/my_review', async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fallback();
      return route.fulfill(answer([{ can_review: own, rating: null, body: null }]));
    });
    await signIn(page, cloud, courses, STUDENT);
    if (own) courses.grantAccess(STUDENT.email, { scope: 'block', targetId: IDS.blockA, source: 'purchase' });
    await page.goto(COURSE);
    await page.getByRole('tab', { name: 'Reseñas' }).click();
    await snap(page, info, own ? '06-resenas-con-acceso' : '06-resenas');
  });
}
