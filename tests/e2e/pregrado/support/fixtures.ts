// Fixtures de las pruebas de pregrado. Extienden las de nube con el Supabase simulado apuntando al build de pregrado
// (los enlaces del correo vuelven a este build y no al de la nube del ENARM) y con el servidor de cursos simulado
// encima. Cada prueba tiene los suyos, con su estado en memoria, así que son independientes entre sí
import type { Page } from '@playwright/test';
import { FLAGS_KEY } from '@/config/featureFlags';
import { installFakeSupabase, type FakeSupabaseServer } from '../../support/fakeSupabase';
import { expect, openEmailLink, test as base } from '../../support/cloudFixtures';
import { installApprovalServer, type ApprovalServer } from './approvalServer';
import { PREGRADO_PREVIEW_URL } from './config';
import { installCourseServer, type CourseServer } from './courseServer';
import { installDeletionServer, type DeletionServer } from './deletionServer';
import { installMoneyServer, type MoneyServer } from './moneyServer';
import { installPeopleServer, type PeopleServer } from './peopleServer';

/** Lo que leen los paneles del administrador, encima del servidor de cursos */
export interface AdminServers {
  approval: ApprovalServer;
  people: PeopleServer;
  money: MoneyServer;
}

export const test = base.extend<{
  cloud: FakeSupabaseServer;
  courses: CourseServer;
  /** Eliminar un curso. Va siempre, porque Mis cursos y los paneles lo piden con la bandera prendida */
  deletion: DeletionServer;
  /** Solo se instala en la prueba que lo pide. Las cuentas propias de la prueba se agregan con people.know */
  adminServers: AdminServers;
}>({
  cloud: async ({ context }, use) => {
    await use(await installFakeSupabase(context, { appUrl: PREGRADO_PREVIEW_URL }));
  },
  courses: async ({ context, cloud }, use) => {
    await use(await installCourseServer(context, cloud));
  },
  deletion: [
    async ({ context, cloud, courses }, use) => {
      await use(await installDeletionServer(context, cloud, courses));
    },
    { auto: true },
  ],
  adminServers: async ({ context, cloud, courses }, use) => {
    const people = await installPeopleServer(context, cloud);
    // Se empieza sin nada por atender. La prueba que revisa una semblanza la pone en revisión
    for (const file of people.files.values()) file.bio_state = 'approved';
    await use({
      approval: await installApprovalServer(context, cloud, courses),
      people,
      money: await installMoneyServer(context),
    });
  },
});

export { expect, openEmailLink };

export interface TestAccount {
  email: string;
  alias: string;
}

/** Cuentas inventadas, en un dominio que no existe */
export const STUDENT: TestAccount = { email: 'alumna@prueba.invalid', alias: 'Alumna Prueba' };
export const ADMIN: TestAccount = { email: 'admin@prueba.invalid', alias: 'Admin Prueba' };
export const INSTRUCTOR: TestAccount = {
  email: 'instructor@prueba.invalid',
  alias: 'Instructor Prueba',
};

/** Crea la cuenta y abre el enlace del correo, como quien lo abre en este mismo navegador */
export async function signIn(
  page: Page,
  cloud: FakeSupabaseServer,
  courses: CourseServer,
  account: TestAccount,
  role: 'student' | 'instructor' | 'admin' = 'student',
): Promise<void> {
  cloud.createUser({ email: account.email, alias: account.alias, role });
  courses.know(account.email);
  await openEmailLink(page, cloud.issueMagicLink(account.email));
  await expect(page.getByRole('link', { name: 'Mis cursos' }).first()).toBeVisible({
    timeout: 20_000,
  });
  // La app reclama el dispositivo apenas entra. Recargar antes de que termine deja una sesión a medias, como quien cierra
  // la pestaña en medio del inicio de sesión, y la pantalla siguiente dice que la sesión terminó
  await expect
    .poll(() => cloud.rpcCalls('claim_device').length, { timeout: 20_000 })
    .toBeGreaterThan(0);
}

/**
 * Prende banderas como lo hace Ricardo, en platform_settings del servidor, y además en la copia local desde antes de
 * abrir, para que la app no tenga que avisar de una configuración nueva
 */
export async function setFlags(
  page: Page,
  cloud: FakeSupabaseServer,
  flags: Record<string, boolean>,
): Promise<void> {
  cloud.setFeatureFlags(flags);
  await page.addInitScript(
    ([key, value]) => {
      window.localStorage.setItem(key as string, value as string);
    },
    [FLAGS_KEY, JSON.stringify(flags)],
  );
}
