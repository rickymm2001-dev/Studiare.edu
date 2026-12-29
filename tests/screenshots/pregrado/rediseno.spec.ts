// Capturas para revisar el rediseño del 28 de diciembre de 2026. Datos inventados y nube simulada
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { t } from '@/i18n/es-MX';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { IDS } from '../../e2e/pregrado/support/courseWorld';
import { expect, setFlags, signIn, STUDENT, test } from '../../e2e/pregrado/support/fixtures';
import {
  installInstructorServer,
  TEST_INSTRUCTOR,
} from '../../e2e/pregrado/support/instructorServer';

const DIR = 'capturas-pregrado/rediseno';
async function snap(page: Page, info: TestInfo, name: string): Promise<void> {
  mkdirSync(DIR, { recursive: true });
  const device = info.project.name === 'pregrado-mobile' ? 'telefono' : 'compu';
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(DIR, `${name}-${device}.png`), fullPage: true });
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
for (const scheme of ['light', 'dark'] as const) {
  test(`vistas ${scheme}`, async ({ page, cloud, courses }, info) => {
    test.setTimeout(240_000);
    const dark = scheme === 'dark' ? '-oscuro' : '';
    await page.emulateMedia({ colorScheme: scheme });
    await setFlags(page, cloud, { courseCart: true, instructorProfiles: true, blog: true });
    await installInstructorServer(page.context());
    await signIn(page, cloud, courses, STUDENT);
    const h1 = page.getByRole('heading', { level: 1 }).first();
    await page.goto('/cursos');
    await expect(page.getByText('Materia de prueba Uno').first()).toBeVisible();
    await snap(page, info, `04-tienda${dark}`);
    await page.goto('/cursos/materia-uno/bloque-a');
    await expect(h1).toBeVisible();
    await snap(page, info, `05-curso${dark}`);
    const tabs = page.getByRole('tab');
    const count = await tabs.count();
    for (let index = 1; index < count; index += 1) {
      await tabs.nth(index).click();
      await snap(page, info, `06-curso-pestana${index}${dark}`);
    }
    await page.goto(`/instructores/${TEST_INSTRUCTOR.slug}`);
    await expect(h1).toBeVisible();
    await snap(page, info, `07-instructor${dark}`);
    await page.goto('/cursos/materia-uno/bloque-a');
    await page.getByRole('button', { name: t.lanes.cart.add.add }).first().click();
    await expect(page.getByText(courseDetailLaneText.units.inCart).first()).toBeVisible();
    await snap(page, info, `05-curso-con-carrito${dark}`);
    await page.goto('/carrito');
    await expect(page.getByRole('button', { name: t.lanes.cart.pay.submit })).toBeVisible();
    await snap(page, info, `08-carrito${dark}`);
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
    for (const [name, path] of [
      ['09-inicio', '/'],
      ['10-mis-cursos', '/mis-cursos'],
      ['11-mis-compras', '/cuenta/compras'],
      ['12-clase', `/clase/${IDS.lessonMain}`],
      ['13-estudio', '/estudio'],
      ['14-progreso', '/progreso'],
      ['15-calendario', '/calendario'],
      ['16-blog', '/blog'],
      ['17-perfil', '/configuracion'],
    ] as const) {
      await page.goto(path);
      await expect(h1).toBeVisible();
      await snap(page, info, `${name}${dark}`);
    }
    if (info.project.name !== 'pregrado-mobile') {
      await page.getByRole('button', { name: shellNavText.account.title, exact: true }).click();
      await snap(page, info, `18-menu-del-perfil${dark}`);
    }
  });
}
