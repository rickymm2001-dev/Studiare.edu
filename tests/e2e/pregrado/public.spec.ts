// Pregrado sin sesión (H1). La portada, las páginas legales y el enlace de invitación. Ninguna pantalla pública
// menciona el ENARM ni el aviso de versión de demostración, que es de otra audiencia
import { t } from '@/i18n/es-MX';
import { PENDING_INVITE_KEY } from '@/data/attribution/pendingInvite';
import { LANDING_INSTRUCTORS } from '@/features/landing/instructors';
import { expect, test } from './support/fixtures';

const landing = t.lanes.landing.pregrado;

const PUBLIC_PATHS = [
  '/',
  '/privacidad',
  '/terminos',
  '/devoluciones',
  '/acceso/registro',
  '/acceso/entrar',
  '/cursos',
] as const;

test.describe('pregrado sin sesión', () => {
  test('la portada vende cursos de ciencias básicas y lleva a crear la cuenta', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(landing.title);
    await expect(page.getByText(landing.eyebrow)).toBeVisible();
    // Los datos de la compra bajo el botón (pago único, formas de pago, 12 meses y dos dispositivos)
    for (const fact of landing.facts) {
      await expect(page.getByText(fact, { exact: true }).first()).toBeVisible();
    }
    // Las cinco materias que se venden se nombran en la portada
    await expect(page.getByRole('listitem').filter({ hasText: 'Anatomía' }).first()).toBeVisible();

    await page.getByRole('link', { name: landing.cta }).first().click();
    await expect(page).toHaveURL(/\/acceso\/registro$/);
    await expect(
      page.getByRole('heading', { level: 1, name: t.lanes.access.signUp.title }),
    ).toBeVisible();
  });

  test('el botón principal de la portada lleva al catálogo con precios', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: landing.catalogCta }).first().click();
    await expect(page).toHaveURL(/\/cursos$/);
  });

  test('la portada dice quién da clase, con una tarjeta por instructor', async ({ page }) => {
    // Este build no declara producción, así que landingInstructors está prendida como en una vista previa
    await page.goto('/');
    const section = page.getByRole('region', { name: landing.instructors.title });
    await expect(section.getByRole('listitem')).toHaveCount(LANDING_INSTRUCTORS.length);
    for (const instructor of LANDING_INSTRUCTORS) {
      await expect(section.getByRole('heading', { level: 3, name: instructor.name })).toBeVisible();
    }
  });

  test('la portada enseña las capturas reales de la tienda y las imágenes cargan', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    const section = page.getByRole('region', { name: landing.screens.title });
    await section.scrollIntoViewIfNeeded();
    for (const [id, shot] of Object.entries(landing.screens.shots)) {
      const image = section.getByRole('img', { name: shot.alt });
      // En el teléfono la captura de computadora no se pinta, porque ahí no se alcanza a leer
      if (isMobile && id === 'subject-desktop') {
        await expect(image).toHaveCount(0);
        continue;
      }
      await expect(image).toBeVisible();
      // Una imagen que no llegó mide cero. Así se nota si el archivo falta en el build
      await expect
        .poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
    }
  });

  test('la portada también lleva a entrar con una cuenta que ya existe', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: landing.nav.login, exact: true }).first().click();
    await expect(page).toHaveURL(/\/acceso\/entrar$/);
  });

  test('la barra de la portada baja a Cómo funciona y a Preguntas', async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name === 'pregrado-mobile',
      'En teléfono la portada no lleva la barra de secciones',
    );
    await page.goto('/');
    for (const [label, id] of [
      [landing.nav.method, 'metodo'],
      [landing.nav.faq, 'preguntas'],
    ] as const) {
      await page
        .getByRole('navigation', { name: landing.nav.label })
        .getByRole('link', { name: label })
        .click();
      await expect(page).toHaveURL(new RegExp(`#${id}$`));
    }
  });

  for (const [path, title] of [
    ['/privacidad', t.screens.privacyNotice.title],
    ['/terminos', t.screens.terms.title],
    ['/devoluciones', t.lanes.legal.refunds.title],
  ] as const) {
    test(`la página legal ${path} se lee sin cuenta`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      // Sin cuenta no hay menú del alumno en una página legal
      await expect(page.getByRole('link', { name: 'Repasar' })).toHaveCount(0);
    });
  }

  test('el enlace de invitación guarda el token y lleva a crear la cuenta', async ({ page }) => {
    const token = '0123456789abcdef0123456789abcdef';
    await page.goto(`/i/${token}`);
    await expect(page).toHaveURL(/\/acceso\/registro$/);
    await expect(
      page.getByRole('heading', { level: 1, name: t.lanes.access.signUp.title }),
    ).toBeVisible();
    const stored = await page.evaluate((key) => localStorage.getItem(key), PENDING_INVITE_KEY);
    expect(JSON.parse(stored ?? 'null')).toMatchObject({ token });
  });

  test('un enlace de invitación mal escrito no guarda nada', async ({ page }) => {
    await page.goto('/i/no-es-un-token');
    await expect(page).toHaveURL(/\/acceso\/registro$/);
    const stored = await page.evaluate((key) => localStorage.getItem(key), PENDING_INVITE_KEY);
    expect(stored).toBeNull();
  });

  test('ninguna pantalla pública habla del ENARM ni de la versión de demostración', async ({
    page,
  }) => {
    for (const path of PUBLIC_PATHS) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      const body = page.locator('body');
      await expect(body, path).not.toContainText(/ENARM/i);
      await expect(body, path).not.toContainText(t.labels.demoVersion);
    }
  });
});
