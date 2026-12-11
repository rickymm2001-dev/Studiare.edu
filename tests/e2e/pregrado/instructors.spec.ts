// Pregrado, perfil público de instructor y Mis compras (docs/INSTRUCTORES_RESENAS_COMPRAS.md). Con la bandera
// instructorProfiles prendida, un visitante sin sesión abre el perfil y de ahí llega a la ficha del curso. Con la
// bandera apagada el perfil no existe. Mis compras muestra las compras de la alumna sin depender de ninguna bandera
// nueva. La persona y su texto son de relleno, con etiqueta de prueba
import type { Page } from '@playwright/test';
import { FLAGS_KEY } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { IDS } from './support/courseWorld';
import { expect, signIn, STUDENT, test as base } from './support/fixtures';
import { installInstructorServer, TEST_INSTRUCTOR } from './support/instructorServer';

const test = base.extend<{ instructors: undefined }>({
  instructors: [
    // Pide courses para instalarse después del servidor de cursos y atender antes que él
    async ({ context, courses: _installedFirst }, use) => {
      await installInstructorServer(context);
      await use(undefined);
    },
    { auto: true },
  ],
});

const text = instructorsLaneText;
const purchases = t.lanes.commerce.myPurchases;

const enableFlag = async (
  page: Page,
  cloud: { setFeatureFlags: (flags: Record<string, boolean>) => void },
) => {
  cloud.setFeatureFlags({ instructorProfiles: true });
  await page.addInitScript(
    ([key]) => {
      window.localStorage.setItem(key as string, JSON.stringify({ instructorProfiles: true }));
    },
    [FLAGS_KEY],
  );
};

test.describe('perfil público de instructor', () => {
  test('un visitante sin sesión abre el perfil y llega a la ficha del curso', async ({
    page,
    cloud,
  }) => {
    await enableFlag(page, cloud);
    await page.goto(`/instructores/${TEST_INSTRUCTOR.slug}`);
    await expect(
      page.getByRole('heading', { level: 1, name: TEST_INSTRUCTOR.display_name }),
    ).toBeVisible();
    await expect(page.getByText(TEST_INSTRUCTOR.bio)).toBeVisible();
    const courses = page.getByRole('region', { name: text.page.coursesTitle });
    await courses.getByRole('link').first().click();
    await expect(page).toHaveURL(/\/cursos\/materia-uno\/bloque-a$/);
  });

  test('un perfil que no existe lo dice', async ({ page, cloud }) => {
    await enableFlag(page, cloud);
    await page.goto('/instructores/no-existe');
    await expect(
      page.getByRole('heading', { level: 1, name: text.page.notFoundTitle }),
    ).toBeVisible();
  });

  test('con la bandera apagada el perfil no se muestra', async ({ page }) => {
    await page.goto(`/instructores/${TEST_INSTRUCTOR.slug}`);
    await expect(
      page.getByRole('heading', { level: 1, name: text.page.notFoundTitle }),
    ).toBeVisible();
    await expect(page.getByText(TEST_INSTRUCTOR.bio)).toHaveCount(0);
  });
});

test.describe('Mis compras', () => {
  test('la alumna ve su compra pagada desde el menú de cuenta', async ({
    page,
    cloud,
    courses,
  }) => {
    await signIn(page, cloud, courses, STUDENT);
    courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    await page.goto(shellNavText.paths.purchases);
    await expect(page.getByRole('heading', { level: 1, name: purchases.title })).toBeVisible();
    const list = page.getByRole('list', { name: purchases.listLabel });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list.getByRole('heading', { level: 3 })).toContainText('Bloque de prueba A');
  });

  test('sin compras invita a ver los cursos', async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
    await page.goto(shellNavText.paths.purchases);
    await expect(page.getByText(purchases.emptyTitle)).toBeVisible();
  });
});
