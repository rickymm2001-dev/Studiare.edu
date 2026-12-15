// Fixtures de las pruebas de pregrado. Extienden las de nube con el Supabase simulado apuntando al build de pregrado
// (los enlaces del correo vuelven a este build y no al de la nube del ENARM) y con el servidor de cursos simulado
// encima. Cada prueba tiene los suyos, con su estado en memoria, así que son independientes entre sí
import type { Page } from '@playwright/test';
import { installFakeSupabase, type FakeSupabaseServer } from '../../support/fakeSupabase';
import { expect, openEmailLink, test as base } from '../../support/cloudFixtures';
import { PREGRADO_PREVIEW_URL } from './config';
import { installCourseServer, type CourseServer } from './courseServer';

export const test = base.extend<{ cloud: FakeSupabaseServer; courses: CourseServer }>({
  cloud: async ({ context }, use) => {
    await use(await installFakeSupabase(context, { appUrl: PREGRADO_PREVIEW_URL }));
  },
  courses: async ({ context, cloud }, use) => {
    await use(await installCourseServer(context, cloud));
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
