// Blog público y editor del admin, con la bandera blog prendida. El servidor del blog es simulado y todo el contenido es
// de relleno con etiqueta de prueba. Con la bandera apagada, /blog lleva a la portada
import type { Page } from '@playwright/test';
import { FLAGS_KEY } from '@/config/featureFlags';
import { blogLaneText } from '@/i18n/lanes/blog';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { installBlogServer, seedPost, type BlogServer } from './support/blogServer';
import { ADMIN, expect, signIn, STUDENT, test as base } from './support/fixtures';

const test = base.extend<{ blog: BlogServer }>({
  blog: [
    // Pide courses para instalarse después del servidor de cursos. Playwright atiende primero la última ruta
    // registrada, y así las funciones del blog llegan aquí antes que al servidor de cursos
    async ({ context, courses: _installedFirst }, use) => {
      await use(
        await installBlogServer(context, [
          seedPost(1),
          seedPost(2),
          seedPost(3, { status: 'draft', published_at: null }),
        ]),
      );
    },
    { auto: true },
  ],
});

const enableFlag = async (
  page: Page,
  cloud: { setFeatureFlags: (flags: Record<string, boolean>) => void },
) => {
  cloud.setFeatureFlags({ blog: true });
  await page.addInitScript(
    ([key]) => {
      window.localStorage.setItem(key as string, JSON.stringify({ blog: true }));
    },
    [FLAGS_KEY],
  );
};

test.describe('blog público', () => {
  test('un visitante sin sesión ve la lista y abre una entrada, sin ver borradores', async ({
    page,
    cloud,
  }) => {
    await enableFlag(page, cloud);
    await page.goto('/blog');
    await expect(
      page.getByRole('heading', { level: 1, name: blogLaneText.list.title }),
    ).toBeVisible();
    const list = page.getByRole('list', { name: blogLaneText.list.regionLabel });
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(page.getByText('Entrada de prueba 3')).toHaveCount(0);
    await list.getByRole('link', { name: /Entrada de prueba 2/ }).click();
    await expect(page).toHaveURL(/\/blog\/entrada-de-prueba-2$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Entrada de prueba 2' }),
    ).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      /\/blog\/entrada-de-prueba-2$/,
    );
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
  });

  test('el menú del visitante cabe en la pantalla con Blog y el carrito prendidos', async ({
    page,
    cloud,
  }) => {
    cloud.setFeatureFlags({ blog: true, courseCart: true });
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(
          key as string,
          JSON.stringify({ blog: true, courseCart: true }),
        );
      },
      [FLAGS_KEY],
    );
    await page.goto('/blog');
    await expect(page.getByText('Entrada de prueba 1').first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('una entrada que no existe lo dice', async ({ page, cloud }) => {
    await enableFlag(page, cloud);
    await page.goto('/blog/no-existe');
    await expect(page.getByText(blogLaneText.post.notFoundTitle)).toBeVisible();
  });

  test('con la bandera apagada /blog lleva a la portada', async ({ page }) => {
    await page.goto('/blog');
    await expect(page).not.toHaveURL(/\/blog/);
  });

  test('el alumno con sesión ve Blog en el menú y la lista', async ({
    page,
    cloud,
    courses,
  }, testInfo) => {
    await enableFlag(page, cloud);
    await signIn(page, cloud, courses, STUDENT);
    await page.goto('/blog');
    // En teléfono Blog vive dentro de Cuenta, la barra de abajo se queda en cinco lugares
    if (testInfo.project.name !== 'pregrado-mobile') {
      await expect(page.getByRole('link', { name: shellNavText.nav.blog }).first()).toBeVisible();
    }
    await expect(page.getByText('Entrada de prueba 1').first()).toBeVisible();
  });
});

test.describe('editor del blog', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await enableFlag(page, cloud);
    await signIn(page, cloud, courses, ADMIN, 'admin');
  });

  test('el admin crea un borrador, lo publica y se ve en el blog', async ({ page, blog }) => {
    await page.goto('/admin/cursos/blog');
    await page.getByRole('button', { name: blogLaneText.admin.newPost }).click();
    await page
      .getByRole('textbox', { name: blogLaneText.admin.form.title, exact: true })
      .fill('Entrada nueva de prueba');
    await expect(page.getByLabel(blogLaneText.admin.form.slug)).toHaveValue(
      'entrada-nueva-de-prueba',
    );
    await page.getByLabel(blogLaneText.admin.form.summary).fill('Resumen de relleno (prueba)');
    await page
      .getByLabel(blogLaneText.admin.form.body)
      .fill('Texto de relleno, solo de **prueba**.');
    await page.getByRole('button', { name: blogLaneText.admin.form.publish }).click();
    // Publicar lo ve cualquiera, así que pide confirmar
    await page
      .getByRole('button', { name: blogLaneText.admin.form.publishConfirm.confirm })
      .click();
    await expect(
      page.getByText(blogLaneText.admin.form.published('Entrada nueva de prueba')),
    ).toBeVisible();
    expect(blog.posts.find((post) => post.slug === 'entrada-nueva-de-prueba')?.status).toBe(
      'published',
    );
    await page.goto('/blog/entrada-nueva-de-prueba');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Entrada nueva de prueba' }),
    ).toBeVisible();
  });

  test('si el servidor no tiene el blog, el editor lo dice sin romperse', async ({
    page,
    blog,
  }) => {
    blog.setMissing(true);
    await page.goto('/admin/cursos/blog');
    await expect(page.getByText(blogLaneText.admin.failed.unavailable)).toBeVisible();
  });
});
