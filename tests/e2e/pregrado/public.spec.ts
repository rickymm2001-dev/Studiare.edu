// Pregrado sin sesión (H1). La portada, las páginas legales y el enlace de invitación. Ninguna pantalla pública
// menciona el ENARM ni el aviso de versión de demostración, que es de otra audiencia
import { t } from '@/i18n/es-MX';
import { PENDING_INVITE_KEY } from '@/data/attribution/pendingInvite';
import { expect, signIn, STUDENT, test } from './support/fixtures';

const landing = t.lanes.landing.pregrado;

const PUBLIC_PATHS = [
  '/',
  '/privacidad',
  '/terminos',
  '/devoluciones',
  '/ayuda',
  '/acceso/registro',
  '/acceso/entrar',
  '/cursos',
] as const;

test('con la sesión abierta la portada se ve en /portada, y Entrar regresa a Inicio', async ({
  page,
  cloud,
  courses,
}) => {
  await signIn(page, cloud, courses, STUDENT);
  await page.goto('/portada');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    landing.hero.titleLines.join(' '),
  );
  // Sin el marco de la app, igual que la ve quien no ha entrado
  await expect(page.getByRole('navigation', { name: t.nav.label })).toHaveCount(0);
  await page.getByRole('link', { name: landing.nav.login }).first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Alumna');
});

test.describe('pregrado sin sesión', () => {
  test('la portada vende cursos de ciencias básicas y lleva a crear la cuenta', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      landing.hero.titleLines.join(' '),
    );
    await expect(page.getByText(landing.hero.lead, { exact: true })).toBeVisible();
    // Lo básico de la compra, sin precios
    const purchase = page.getByRole('list', { name: landing.benefits.label });
    for (const benefit of [landing.benefits.level, landing.benefits.payment]) {
      await expect(purchase.getByRole('heading', { name: benefit.title })).toBeVisible();
    }
    // Las materias salen del catálogo. Sin él, la sección dice qué pasó y siempre lleva a la tienda
    const subjects = page.getByRole('region', { name: landing.subjects.title });
    await expect(subjects.getByRole('link', { name: landing.catalogCta })).toBeVisible();

    // En el teléfono la barra guarda sus enlaces en el menú, así que se toca el primero que se ve
    await page.getByRole('link', { name: landing.cta }).filter({ visible: true }).first().click();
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

  test('la portada ya no trae la sección de quiénes somos', async ({ page }) => {
    // Ricardo la tachó en la lámina 14 de su rediseño (14 de diciembre de 2026). El perfil de cada instructor sigue
    // en su propia página
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: landing.instructors.title })).toHaveCount(0);
  });

  test('la portada enseña el visor de la clase y todas las capturas cargan', async ({ page }) => {
    await page.goto('/');
    const hero = page.getByRole('region', { name: landing.hero.titleLines.join(' ') });
    const viewer = hero.getByRole('img').first();
    // Una imagen que no llegó mide cero. Así se nota si el archivo falta en el build
    await expect
      .poll(() => viewer.evaluate((node) => (node as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    // Las demás son perezosas y llegan al acercarse. Las de una pestaña cerrada no se ven y no cuentan
    for (const image of await page.locator('img[data-shot]').filter({ visible: true }).all()) {
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
    }
    // Son pantallas reales con datos de ejemplo, y lo dice a la vista
    await expect(hero.getByText(landing.hero.note)).toBeVisible();
  });

  test('la portada también lleva a entrar con una cuenta que ya existe', async ({ page }) => {
    await page.goto('/');
    await page
      .getByRole('link', { name: landing.nav.login, exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\/acceso\/entrar$/);
  });

  test('la barra de la portada baja a cada sección', async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name === 'pregrado-mobile',
      'En teléfono la portada no lleva la barra de secciones',
    );
    await page.goto('/');
    for (const [label, id] of [
      [landing.nav.tour, 'producto'],
      [landing.nav.subjects, 'materias'],
      [landing.nav.tools, 'funciones'],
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
