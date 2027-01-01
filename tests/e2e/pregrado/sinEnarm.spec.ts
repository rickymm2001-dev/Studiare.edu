// Nada de la página de pregrado habla del ENARM (pedido de Ricardo del 14 de diciembre de 2026). Recorre la construcción
// real como visitante, alumna con todo abierto, instructor y administrador, abre cada panel y cada apartado plegado, y
// falla si alguna palabra del ENARM se ve o se lee con un lector de pantalla. La página de registro anticipado queda
// fuera, porque Ricardo pidió que pregunte por la residencia. Todas las cuentas son inventadas
import type { Page } from '@playwright/test';
import { TAP_GUARD_MS } from '@/features/review/session/useTapGuard';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { installContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { ADMIN, expect, INSTRUCTOR, signIn, STUDENT, test } from './support/fixtures';

const BANNED = /enarm|residen|especialidad|sustentante|cifrhs|ramas? troncal|plan maestro/i;
/**
 * Lo que solo existía para el ENARM, aunque no lo nombre. Grupos, duelos, puntos y niveles. Progreso cuenta en
 * pregrado los días seguidos de estudio, pero no les dice racha
 */
const ENARM_ONLY =
  /\bparty\b|\bduelos?\b|\bXP\b|\bracha\b|preguntas al día|sigue un mazo|sigues ningún mazo|fin de la prueba gratis|pase por vencer|, al médico/i;
const COURSE = `/instructor/materias/${IDS.subjectOne}`;

const PATHS = {
  visitor: [
    '/',
    '/cursos',
    '/cursos/materia-uno',
    '/acceso/entrar',
    '/acceso/registro',
    '/acceso/recuperar',
    '/privacidad',
    '/terminos',
    '/devoluciones',
    '/ayuda',
    '/no-existe',
  ],
  student: [
    '/',
    '/cursos',
    '/mis-cursos',
    '/repasar',
    '/mazos',
    '/mazos/explorar',
    '/apuntes',
    `/clase/${IDS.lessonMain}`,
    `/cuestionario/${IDS.quiz}`,
    '/simulador',
    '/progreso',
    '/calendario',
    '/configuracion',
    '/cuenta/compras',
    '/invitar',
    '/ayuda',
    // Direcciones del ENARM que alguien pudo guardar. Llevan a otra pantalla o dicen que no existen
    '/simular',
    '/simular/examen',
    '/party',
    '/tutor',
    '/suscripcion',
    '/encuesta',
    '/medico/banco',
  ],
  instructor: [
    '/instructor',
    ...Object.values(panelsNav.instructorPanels).map((id) => `/instructor/${id}`),
    COURSE,
    '/configuracion',
  ],
  admin: [
    '/admin',
    ...[...Object.values(panelsNav.adminPanels), ...Object.values(panelsNav.adminDrawers)].map(
      (id) => `/admin/${id}`,
    ),
    // Las pestañas que no salen de esa lista
    panelsNav.paths.adminApprovals,
    panelsNav.paths.adminOrders,
    `${panelsNav.paths.adminSales}?ver=devoluciones`,
    panelsNav.paths.adminInvoices,
    panelsNav.paths.adminPromoters,
    `${panelsNav.paths.adminSettings}?tab=${panelsNav.adminTabs.settings.rules}`,
    COURSE,
    '/admin/banco',
    '/admin/calibracion',
    '/admin/costos',
    '/admin/mazos',
    '/admin/configuracion',
  ],
} as const;

/** Lo que se ve y lo que lee un lector de pantalla, esté abierto o no */
const wordsOf = (page: Page) =>
  page.evaluate(() => {
    const parts = [document.title];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const tag = walker.currentNode.parentElement?.tagName;
      if (tag !== 'SCRIPT' && tag !== 'STYLE') parts.push(walker.currentNode.nodeValue ?? '');
    }
    for (const element of document.body.querySelectorAll('*')) {
      for (const name of ['aria-label', 'title', 'placeholder', 'alt']) {
        parts.push(element.getAttribute(name) ?? '');
      }
    }
    return parts.map((part) => part.trim()).filter((part) => part !== '');
  });

/** Abre lo plegado, una vez cada cosa. Los paneles traen su contenido hasta que se abren */
async function openAll(page: Page): Promise<void> {
  for (let round = 0; round < 40; round += 1) {
    const opened = await page.evaluate(() => {
      const next = document.querySelector<HTMLElement>(
        'main [aria-expanded="false"]:not([data-abierto]), main summary:not([data-abierto])',
      );
      next?.setAttribute('data-abierto', '');
      next?.click();
      return next !== null;
    });
    if (!opened) return;
    await page.waitForTimeout(120);
  }
}

async function walk(page: Page, paths: readonly string[]): Promise<void> {
  for (const path of paths) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 20_000 });
    const found = new Set(await wordsOf(page));
    await openAll(page);
    for (const part of await wordsOf(page)) found.add(part);
    expectClean(found, path);
  }
}

function expectClean(found: Iterable<string>, where: string): void {
  expect(
    [...found].filter((part) => BANNED.test(part) || ENARM_ONLY.test(part)),
    where,
  ).toEqual([]);
}

/**
 * Un mazo propio con una tarjeta, escrito como lo hace la alumna. Crear el mazo abre el editor de tarjeta en su propia
 * pantalla, que también se revisa. El texto es inventado
 */
async function writeCard(page: Page): Promise<void> {
  const text = reviewStudyText.editor;
  await page.goto('/mazos');
  await page.getByLabel(t.decks.nameLabel).fill('Mazo de prueba');
  await page.getByRole('button', { name: t.decks.createButton }).click();
  await expect(page).toHaveURL(/\/repasar\/tarjeta\?mazo=/);
  await expect(page.getByRole('heading', { level: 1, name: text.newTitle })).toBeVisible();
  await page.getByLabel(text.question, { exact: true }).fill('Pregunta de prueba');
  await page.getByLabel(text.answer, { exact: true }).fill('Respuesta de prueba');
  expectClean(await wordsOf(page), 'el editor de tarjeta');
  // Guarda y sale a Repasar
  await page.getByRole('button', { name: text.save, exact: true }).click();
  await expect(page).toHaveURL(/\/repasar$/);
}

test.describe('nada de la página habla del ENARM', () => {
  test.setTimeout(240_000);

  test('visitante', async ({ page, courses }) => {
    courses.know(STUDENT.email);
    await walk(page, PATHS.visitor);
  });

  test('alumna con todo abierto', async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
    for (const scope of ['tools', 'all_courses', 'ai'] as const) {
      courses.grantAccess(STUDENT.email, { scope });
    }
    await walk(page, PATHS.student);
  });

  test('alumna con tarjetas, en su repaso', async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
    for (const scope of ['tools', 'all_courses', 'ai'] as const) {
      courses.grantAccess(STUDENT.email, { scope });
    }
    await writeCard(page);
    await walk(page, [
      '/mazos',
      '/mazos/explorar',
      '/repasar?ajustes',
      '/repasar',
      '/progreso',
      '/calendario',
      '/',
    ]);
    // La sesión completa, con la respuesta, la calificación y el final
    await page.goto('/repasar');
    await page.getByRole('button', { name: t.reviewSetup.start(1) }).click();
    await page.getByRole('button', { name: t.review.show }).click();
    expectClean(await wordsOf(page), 'la respuesta');
    // Un toque pegado al de Mostrar respuesta no califica, así que espera lo que tarda alguien en leerla
    await page.waitForTimeout(TAP_GUARD_MS);
    await page.getByRole('button', { name: new RegExp(`^${t.review.ratings.easy}`) }).click();
    await expect(page.getByText(t.review.doneTitle)).toBeVisible();
    expectClean(await wordsOf(page), 'el final del repaso');
  });

  test('instructor', async ({ page, context, cloud, courses }) => {
    await installContentServer(context, courses);
    await signIn(page, cloud, courses, INSTRUCTOR, 'instructor');
    await walk(page, PATHS.instructor);
  });

  test('administración', async ({ page, context, cloud, courses, adminServers }) => {
    await installContentServer(context, courses);
    await signIn(page, cloud, courses, ADMIN, 'admin');
    await walk(page, PATHS.admin);
    // Los paneles sí leyeron del servidor, así que lo revisado no son pantallas de error
    expect(adminServers.money.calls.length).toBeGreaterThan(0);
  });
});
