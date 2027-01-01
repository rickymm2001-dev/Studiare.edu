// Pregrado, accesibilidad. Axe sin violaciones serias ni críticas en las pantallas principales, públicas, de la alumna y
// del admin, y el recorrido de compra completo solo con el teclado
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { t } from '@/i18n/es-MX';
import { assessmentText as flow } from '@/i18n/lanes/assessment';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { openSummary } from './support/attempt';
import { installContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { ADMIN, expect, INSTRUCTOR, setFlags, signIn, STUDENT, test } from './support/fixtures';

const purchase = t.lanes.commerce.purchase;
const result = t.lanes.commerce.result;

async function expectNoSeriousViolations(page: Page, what: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    serious.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
    `violaciones serias o críticas de axe en ${what}`,
  ).toEqual([]);
}

test.describe('axe en pantallas públicas', () => {
  for (const [path, name] of [
    ['/', 'la portada'],
    ['/privacidad', 'el aviso de privacidad'],
    ['/terminos', 'los términos'],
    ['/devoluciones', 'las devoluciones'],
    ['/ayuda', 'la ayuda'],
  ] as const) {
    test(`${name} no tiene violaciones serias`, async ({ page }) => {
      // La portada del rediseño de marca ya no usa .ld-kicker. Su antetítulo va en cielo tinta #0B6FB0 sobre
      // blanco, que pasa el contraste AA, así que la portada vuelve a revisarse con axe
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoSeriousViolations(page, name);
    });
  }
});

test.describe('axe en la portada con catálogo', () => {
  test('la portada con los cursos y sus precios ya cargados no tiene violaciones serias', async ({
    page,
    courses,
  }) => {
    expect(courses).toBeDefined();
    await page.goto('/');
    // La portada del replanteo muestra tarjetas de curso con el precio del servidor. Se espera a que carguen
    await expect(page.locator('[data-catalog-slot]').getByRole('link').first()).toBeVisible();
    await expectNoSeriousViolations(page, 'la portada con catálogo');
  });
});

test.describe('axe en pantallas de la alumna', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
  });

  const screens = [
    ['/cursos', 'el catálogo de cursos'],
    ['/cursos?materia=materia-uno', 'el catálogo con una materia elegida'],
    ['/cursos/materia-uno/bloque-a', 'la ficha del curso'],
    ['/mis-cursos', 'Mis cursos'],
    ['/invitar', 'Invitar'],
  ] as const;
  for (const [path, name] of screens) {
    test(`${name} no tiene violaciones serias`, async ({ page, courses }) => {
      courses.grantAccess(STUDENT.email, {
        scope: 'block',
        targetId: IDS.blockA,
        source: 'purchase',
      });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectNoSeriousViolations(page, name);
    });
  }

  test('la clase y el cuestionario no tienen violaciones serias', async ({ page, courses }) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
    await page.goto(`/clase/${IDS.lessonMain}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Clase principal de prueba' }),
    ).toBeVisible();
    await expectNoSeriousViolations(page, 'la clase');
    // Con la pestaña de Apuntes abierta, que carga el editor
    await page.getByRole('tab', { name: t.lanes.lesson.tabs.notes }).click();
    await expect(page.getByRole('textbox', { name: t.outlines.editor.label })).toBeVisible();
    await expectNoSeriousViolations(page, 'la clase con Apuntes abierto');
    await page.goto(`/cuestionario/${IDS.quiz}`);
    await expect(
      page.getByRole('button', { name: t.lanes.content.quiz.intro.start }),
    ).toBeVisible();
    await expectNoSeriousViolations(page, 'el inicio del cuestionario');
    await page.getByRole('button', { name: t.lanes.content.quiz.intro.start }).click();
    await expect(page.getByRole('button', { name: flow.navigation.next })).toBeVisible();
    await expectNoSeriousViolations(page, 'el cuestionario');
    await openSummary(page);
    await expectNoSeriousViolations(page, 'el resumen del cuestionario');
  });

  test('el resultado de una compra no tiene violaciones serias', async ({ page, courses }) => {
    const order = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'pending',
      method: 'oxxo',
    });
    await page.goto(`/compra/resultado?orden=${order.id}`);
    await expect(page.getByRole('heading', { name: result.pendingTitle })).toBeVisible();
    await expectNoSeriousViolations(page, 'el resultado de la compra');
  });

  test('la compra se completa solo con el teclado', async ({ page, cloud, courses }) => {
    await setFlags(page, cloud, { courseStripeHosted: true });
    await page.goto('/cursos/materia-uno/bloque-a');
    const panel = page.getByRole('region', { name: purchase.regionLabel });
    const oxxo = panel.getByRole('radio', { name: new RegExp(purchase.methods.oxxo.label) });
    const submit = panel.getByRole('button', { name: purchase.submit });
    await expect(submit).toBeVisible();
    // Tab hasta el grupo de formas de pago y flechas para elegir OXXO
    for (let presses = 0; presses < 40; presses += 1) {
      const onRadio = await page.evaluate(
        () => document.activeElement?.getAttribute('role') === 'radio',
      );
      if (onRadio) break;
      await page.keyboard.press('Tab');
    }
    for (let presses = 0; presses < 3; presses += 1) {
      if (await oxxo.isChecked()) break;
      // Como un dedo, que suelta la flecha después de que el foco ya pasó a la otra opción
      await page.keyboard.press('ArrowDown', { delay: 60 });
    }
    await expect(oxxo).toBeChecked();
    // Tab hasta el botón de pagar y Enter
    for (let presses = 0; presses < 5; presses += 1) {
      if (await submit.evaluate((node) => node === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(submit).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: result.pendingTitle })).toBeVisible();
    expect(courses.callsTo('function', 'create-course-checkout')).toHaveLength(1);
  });
});

test.describe('axe en los tableros', () => {
  const { adminPanels, adminDrawers } = panelsNav;
  for (const path of [
    panelsNav.paths.admin,
    ...[...Object.values(adminPanels), ...Object.values(adminDrawers)].map(
      (id) => `${panelsNav.paths.admin}/${id}`,
    ),
  ]) {
    test(`${path} no tiene violaciones serias`, async ({ page, cloud, courses }) => {
      await signIn(page, cloud, courses, ADMIN, 'admin');
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectNoSeriousViolations(page, path);
    });
  }
  for (const path of [
    panelsNav.paths.instructor,
    ...Object.values(panelsNav.instructorPanels).map((id) => `${panelsNav.paths.instructor}/${id}`),
    `${panelsNav.paths.instructor}/materias/${IDS.subjectOne}#clase-${IDS.lessonMain}`,
  ]) {
    test(`${path} no tiene violaciones serias`, async ({ page, context, cloud, courses }) => {
      await installContentServer(context, courses);
      await signIn(page, cloud, courses, INSTRUCTOR, 'instructor');
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectNoSeriousViolations(page, path);
    });
  }
});
