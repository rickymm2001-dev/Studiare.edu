// Capturas de página completa de cada pantalla principal de pregrado, en escritorio (1280) y teléfono (390). Usan el mismo
// ayudante de sesión, rol y nube simulados de tests/e2e/pregrado y datos inventados. Quedan en capturas-pregrado/ con un
// index.html que las muestra en orden (ver indice.ts). Uso, npm run capturas:pregrado
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import type { FakeSupabaseServer } from '../../e2e/support/fakeSupabase';
import { FLAGS_KEY } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';
import { peopleLaneText } from '@/i18n/lanes/people';
import { PENDING_INVITE_KEY } from '@/data/attribution/pendingInvite';
import { IDS } from '../../e2e/pregrado/support/courseWorld';
import { pushAlert, type CourseServer } from '../../e2e/pregrado/support/courseServer';
import { ADMIN, expect, signIn, STUDENT, test } from '../../e2e/pregrado/support/fixtures';
import { CAPTURAS_DIR } from './indice';

const purchase = t.lanes.commerce.purchase;
const result = t.lanes.commerce.result;
const my = t.lanes.content.myCourses;
const lesson = t.lanes.content.lesson;
const quiz = t.lanes.content.quiz;
const refunds = t.lanes.commerce.refunds;
const invite = t.lanes.referrals.invite;
const admin = t.lanes.panels.courseAdmin;
const people = peopleLaneText;
const home = t.lanes.homeStudent;

const DAY = 86_400_000;
const inDays = (days: number): string => new Date(Date.now() + days * DAY).toISOString();

/** Guarda la captura de página completa y su ficha para el índice */
async function shot(
  page: Page,
  info: TestInfo,
  number: number,
  slug: string,
  title: string,
): Promise<void> {
  const device = info.project.name === 'pregrado-mobile' ? 'telefono' : 'escritorio';
  const name = `${String(number).padStart(2, '0')}-${slug}-${device}`;
  mkdirSync(join(CAPTURAS_DIR, '.fichas'), { recursive: true });
  await page.screenshot({ path: join(CAPTURAS_DIR, `${name}.png`), fullPage: true });
  writeFileSync(
    join(CAPTURAS_DIR, '.fichas', `${name}.json`),
    JSON.stringify({ number, slug, title, device, file: `${name}.png` }),
  );
}

interface Args {
  page: Page;
  cloud: FakeSupabaseServer;
  courses: CourseServer;
}

const capture = (
  number: number,
  slug: string,
  title: string,
  run: (args: Args, snap: () => Promise<void>) => Promise<void>,
): void => {
  test(`${String(number).padStart(2, '0')} ${title}`, async ({ page, cloud, courses }, info) => {
    await run({ page, cloud, courses }, () => shot(page, info, number, slug, title));
  });
};

test.describe('capturas públicas', () => {
  capture(1, 'portada', 'Portada', async ({ page }, snap) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await snap();
  });
  capture(2, 'privacidad', 'Aviso de privacidad', async ({ page }, snap) => {
    await page.goto('/privacidad');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await snap();
  });
  capture(3, 'terminos', 'Términos y condiciones', async ({ page }, snap) => {
    await page.goto('/terminos');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await snap();
  });
  capture(4, 'devoluciones', 'Política de devoluciones', async ({ page }, snap) => {
    await page.goto('/devoluciones');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await snap();
  });
  capture(
    5,
    'invitacion',
    'Enlace de invitación, llega a crear la cuenta',
    async ({ page }, snap) => {
      await page.goto('/i/0123456789abcdef0123456789abcdef');
      await expect(page).toHaveURL(/\/acceso\/registro/);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(
        await page.evaluate((key) => localStorage.getItem(key), PENDING_INVITE_KEY),
      ).toBeTruthy();
      await snap();
    },
  );
});

test.describe('capturas de la alumna', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
  });

  capture(6, 'tienda', 'Tienda', async ({ page }, snap) => {
    await page.goto('/cursos');
    await expect(
      page.getByRole('heading', { level: 1, name: t.lanes.catalog.catalog.title }),
    ).toBeVisible();
    await expect(page.getByText('Materia de prueba Uno').first()).toBeVisible();
    await snap();
  });
  capture(7, 'ficha-materia', 'Ficha de una materia', async ({ page }, snap) => {
    await page.goto('/cursos?materia=materia-uno');
    await expect(
      page.getByRole('button', { name: t.lanes.catalog.catalog.wholeSubject.buy }),
    ).toBeVisible();
    await snap();
  });
  capture(8, 'ficha-bloque', 'Ficha de un bloque', async ({ page }, snap) => {
    await page.goto('/cursos/materia-uno/bloque-a');
    await expect(page.getByRole('heading', { level: 1, name: 'Bloque de prueba A' })).toBeVisible();
    await snap();
  });
  capture(9, 'compra-oxxo', 'Compra con OXXO elegida', async ({ page }, snap) => {
    await page.goto('/cursos/materia-uno/bloque-a');
    const panel = page.getByRole('region', { name: purchase.regionLabel });
    await panel.getByRole('radio', { name: new RegExp(purchase.methods.oxxo.label) }).check();
    await snap();
  });
  capture(10, 'resultado-pagada', 'Resultado, pagada', async ({ page, courses }, snap) => {
    const order = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    await page.goto(`/compra/resultado?orden=${order.id}`);
    await expect(page.getByRole('heading', { name: result.paidTitle })).toBeVisible();
    await snap();
  });
  capture(
    11,
    'resultado-pendiente',
    'Resultado, pendiente con ficha de OXXO',
    async ({ page, courses }, snap) => {
      const order = courses.createOrder(STUDENT.email, {
        productId: IDS.productBlockA,
        status: 'pending',
        method: 'oxxo',
      });
      await page.goto(`/compra/resultado?orden=${order.id}`);
      await expect(page.getByRole('heading', { name: result.pendingTitle })).toBeVisible();
      await snap();
    },
  );
  capture(12, 'resultado-fallida', 'Resultado, pago fallido', async ({ page, courses }, snap) => {
    const order = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'failed',
      method: 'card',
    });
    await page.goto(`/compra/resultado?orden=${order.id}`);
    await expect(page.getByRole('heading', { name: result.failedTitle })).toBeVisible();
    await snap();
  });
  capture(
    13,
    'mis-cursos',
    'Mis cursos con avance y vencimiento',
    async ({ page, courses }, snap) => {
      courses.grantAccess(STUDENT.email, {
        scope: 'block',
        targetId: IDS.blockA,
        source: 'purchase',
        endsAt: inDays(40),
      });
      courses.setWatched(STUDENT.email, IDS.lessonMain, 600);
      await page.goto('/mis-cursos');
      await expect(page.getByRole('heading', { level: 1, name: my.title })).toBeVisible();
      await expect(page.getByText('Bloque de prueba A').first()).toBeVisible();
      await snap();
    },
  );
  capture(14, 'clase', 'Página de clase con video y archivo', async ({ page, courses }, snap) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
    await page.goto(`/clase/${IDS.lessonMain}`);
    const player = page.getByRole('region', { name: t.lanes.content.video.regionLabel });
    await expect(player.frameLocator('iframe').getByText('Reproductor simulado')).toBeVisible();
    await expect(page.getByRole('heading', { name: lesson.materialsTitle })).toBeVisible();
    await snap();
  });
  capture(
    14,
    'clase-apuntes',
    'Página de clase con Apuntes abierto',
    async ({ page, courses }, snap) => {
      courses.grantAccess(STUDENT.email, {
        scope: 'block',
        targetId: IDS.blockA,
        source: 'purchase',
      });
      await page.goto(`/clase/${IDS.lessonMain}`);
      const player = page.getByRole('region', { name: t.lanes.content.video.regionLabel });
      await expect(player.frameLocator('iframe').getByText('Reproductor simulado')).toBeVisible();
      await page.getByRole('tab', { name: t.lanes.lesson.tabs.notes }).click();
      await expect(page.getByRole('textbox', { name: t.outlines.editor.label })).toBeVisible();
      await snap();
    },
  );
  capture(
    15,
    'cuestionario-antes',
    'Cuestionario antes de enviar',
    async ({ page, courses }, snap) => {
      courses.grantAccess(STUDENT.email, {
        scope: 'block',
        targetId: IDS.blockA,
        source: 'purchase',
      });
      await page.goto(`/cuestionario/${IDS.quiz}`);
      await expect(page.getByRole('button', { name: quiz.submit })).toBeVisible();
      await snap();
    },
  );
  capture(
    16,
    'cuestionario-despues',
    'Cuestionario después de enviar',
    async ({ page, courses }, snap) => {
      courses.grantAccess(STUDENT.email, {
        scope: 'block',
        targetId: IDS.blockA,
        source: 'purchase',
      });
      await page.goto(`/cuestionario/${IDS.quiz}`);
      await page.getByRole('radio', { name: /Opción de prueba dos/ }).check();
      await page.getByRole('checkbox', { name: /Casilla de prueba uno/ }).check();
      await page.getByRole('checkbox', { name: /Casilla de prueba tres/ }).check();
      await page.getByRole('radio', { name: /Verdadero/ }).check();
      await page.getByRole('textbox', { name: quiz.fillLabel }).fill('Respuesta de prueba');
      await page.getByRole('button', { name: quiz.submit }).click();
      await expect(page.getByRole('heading', { name: quiz.resultTitle })).toBeVisible();
      await snap();
    },
  );
  capture(17, 'devolucion', 'Pedir una devolución', async ({ page, courses }, snap) => {
    courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    await page.goto('/mis-cursos');
    await page.getByRole('button', { name: refunds.askFor('Bloque de prueba A') }).click();
    await expect(page.getByRole('form', { name: refunds.confirmTitle })).toBeVisible();
    await snap();
  });
  capture(18, 'invitar', 'Invitar', async ({ page }, snap) => {
    await page.goto('/invitar');
    await expect(page.getByRole('heading', { level: 1, name: invite.title })).toBeVisible();
    await expect(page.getByTestId('invite-link')).toBeVisible();
    await snap();
  });
  capture(27, 'inicio-alumno', 'Inicio del alumno', async ({ page, courses }, snap) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
      endsAt: inDays(40),
    });
    courses.setWatched(STUDENT.email, IDS.lessonMain, 600);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: new RegExp(home.continue.cta) })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: home.next.title })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: home.courses.title })).toBeVisible();
    await snap();
  });
});

test.describe('capturas del alumno migrado', () => {
  capture(19, 'crear-contrasena', 'Crear contraseña del alumno migrado', async ({ page }, snap) => {
    await page.goto('/bienvenida/crear-contrasena?token_hash=tokenDePrueba12345678');
    await expect(page.getByLabel(t.lanes.migration.createPassword.password).first()).toBeVisible();
    await expect(page).not.toHaveURL(/token_hash/);
    await snap();
  });
});

test.describe('capturas del panel de administración', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    const other = cloud.createUser({ email: STUDENT.email, alias: STUDENT.alias, role: 'student' });
    courses.know(STUDENT.email);
    const paid = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockB,
      status: 'pending',
      method: 'oxxo',
    });
    courses.grantAccess(STUDENT.email, { scope: 'block', targetId: IDS.blockA, source: 'manual' });
    courses.refunds.push({
      id: '00000000-0000-4000-8000-0000000000f1',
      orderId: paid.id,
      userId: other.id,
      status: 'requested',
      reason: 'Me equivoqué de bloque, es una prueba.',
      note: null,
      requestedAt: new Date().toISOString(),
    });
    pushAlert(courses, 'checkout_failed', { detalle: 'Aviso de prueba' });
    await signIn(page, cloud, courses, ADMIN, 'admin');
  });

  const sections = [
    [20, 'admin-accesos', 'accesos', admin.tabs.access],
    [21, 'admin-compras', 'compras', admin.tabs.orders],
    [22, 'admin-productos', 'productos', admin.tabs.products],
    [23, 'admin-instructores', 'instructores', admin.tabs.instructors],
    [24, 'admin-invitaciones', 'invitaciones', admin.tabs.invites],
    [25, 'admin-avisos', 'avisos', admin.tabs.alerts],
  ] as const;
  for (const [number, slug, path, label] of sections) {
    capture(number, slug, `Panel de cursos, ${label}`, async ({ page }, snap) => {
      await page.goto(`/admin/cursos/${path}`);
      await expect(page.getByRole('heading', { level: 1, name: admin.title })).toBeVisible();
      if (path === 'accesos') {
        await page.getByRole('textbox', { name: admin.access.searchLabel }).fill(STUDENT.email);
        await page.getByRole('button', { name: admin.access.searchButton }).click();
        await page.getByRole('button', { name: admin.access.choose }).first().click();
        await expect(page.getByText(admin.access.grantsTitle).first()).toBeVisible();
      }
      await page.waitForLoadState('networkidle');
      await snap();
    });
  }
  capture(26, 'admin-devoluciones', 'Devoluciones del panel', async ({ page }, snap) => {
    await page.goto('/admin/cursos/devoluciones');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await snap();
  });

  // Personas. Busca a la alumna por su correo y abre su tarjeta con el rol, el alta de promotor y la bitácora
  capture(
    27,
    'admin-personas',
    'Personas del administrador',
    async ({ page, cloud, courses }, snap) => {
      const studentId = cloud.userByEmail(STUDENT.email)?.id;
      if (!studentId) throw new Error('La cuenta de prueba no existe');
      courses.promoters.push({
        userId: studentId,
        directPct: 20,
        secondPct: 10,
        since: inDays(-3),
        revokedAt: null,
      });
      courses.personLog.push(
        {
          userId: studentId,
          at: inDays(-3),
          source: 'promoter',
          action: 'add',
          actorAlias: ADMIN.alias,
          detail: { direct_pct: 20, second_pct: 10 },
          note: 'Trae a su grupo de estudio',
        },
        {
          userId: studentId,
          at: inDays(-1),
          source: 'course',
          action: 'access_granted',
          actorAlias: ADMIN.alias,
          detail: { scope: 'tools' },
          note: null,
        },
      );
      await page.goto(people.path);
      await expect(page.getByRole('heading', { level: 1, name: people.title })).toBeVisible();
      await page.getByRole('textbox', { name: people.search.label }).fill(STUDENT.email);
      await page.getByRole('button', { name: people.search.button, exact: true }).click();
      await page.getByRole('button', { name: people.search.openLabel(STUDENT.alias) }).click();
      await expect(page.getByRole('heading', { level: 3, name: people.log.title })).toBeVisible();
      await expect(page.getByText(people.log.promoterAdd(ADMIN.alias, 20, 10))).toBeVisible();
      await page.waitForLoadState('networkidle');
      await snap();
    },
  );
});

test.describe('capturas del carrito', () => {
  capture(28, 'carrito', 'Carrito con cupón', async ({ page, cloud, courses }, snap) => {
    cloud.setFeatureFlags({ courseCart: true });
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(key as string, JSON.stringify({ courseCart: true }));
      },
      [FLAGS_KEY],
    );
    await signIn(page, cloud, courses, STUDENT);
    await page.goto('/cursos/materia-uno/bloque-a');
    await page.getByRole('button', { name: t.lanes.cart.add.add }).click();
    await page.goto('/carrito');
    await page.getByLabel(t.lanes.cart.coupon.label).fill('PRUEBA10');
    await page.getByRole('button', { name: t.lanes.cart.coupon.apply }).click();
    await expect(
      page
        .getByRole('complementary', { name: t.lanes.cart.screen.summaryLabel })
        .getByText(t.lanes.cart.coupon.applied('PRUEBA10')),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    await snap();
  });
});
