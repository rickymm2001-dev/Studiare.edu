// El enlace de recuperación del correo (A1). Con el token bueno lleva a «Contraseña nueva», guarda y termina en
// el inicio. Con un token inventado sobre una sesión abierta NO abre el formulario de contraseña, porque el
// permiso está atado al token que el SDK validó. Contra el Supabase simulado (tests/e2e/support/fakeSupabase.ts)
import type { Page } from '@playwright/test';
import { t } from '@/i18n/es-MX';
import { expect, expectHome, openEmailLink, test } from '../support/cloudFixtures';

const text = t.lanes.access;
const EMAIL = 'ana@ejemplo.mx';
const PASSWORD = 'contrasena-segura-1';
const NEW_PASSWORD = 'contrasena-nueva-2';

async function signInWithPassword(page: Page): Promise<void> {
  await page.goto(text.paths.signIn);
  await page.getByLabel(text.email.label, { exact: true }).fill(EMAIL);
  await page.getByLabel(text.password.label, { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: text.signIn.submit }).click();
}

test.describe('Enlace de recuperación del correo', () => {
  test('con el token bueno lleva a la contraseña nueva, guarda y termina en el inicio', async ({
    page,
    cloud,
  }) => {
    cloud.createUser({ email: EMAIL, password: PASSWORD });
    const link = cloud.issueMagicLink(EMAIL).replace('type=magiclink', 'type=recovery');
    await openEmailLink(page, link);

    await expect(page.getByLabel(text.forgot.newPassword, { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await page.getByLabel(text.forgot.newPassword, { exact: true }).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: text.forgot.submit }).click();
    await expectHome(page);
    // No regresa a Olvidé mi contraseña
    await page.waitForTimeout(1500);
    await expectHome(page);
  });

  test('un token inventado sobre una sesión abierta no abre el formulario de contraseña', async ({
    page,
    cloud,
  }) => {
    cloud.createUser({ email: EMAIL, password: PASSWORD });
    await signInWithPassword(page);
    await expect.poll(() => cloud.deviceSessionOf(EMAIL)?.sessionId).toBeTruthy();
    await expectHome(page);

    await openEmailLink(page, `${page.url().split('#')[0]}#access_token=falso&type=recovery`);
    await expect(page.getByText(text.forgot.linkExpired)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByLabel(text.forgot.newPassword, { exact: true })).toHaveCount(0);
    await expect(page.getByLabel(text.email.label, { exact: true })).toBeVisible();
  });
});
