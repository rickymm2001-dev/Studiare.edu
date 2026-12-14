// Acceso con correo y contraseña, y dispositivos (A1). Crear la cuenta y verificar el correo una sola vez,
// volver a entrar sin código, pedir el código en un equipo nuevo, dejar entrar un tercer equipo y que entrar en
// otro equipo cierre la sesión del anterior, contra el Supabase simulado (tests/e2e/support/fakeSupabase.ts).
// El servidor real lo prueba supabase/tests/access_devices_test.sql
import type { Page } from '@playwright/test';
import { t } from '@/i18n/es-MX';
import { expect, openSecondDevice, test } from '../support/cloudFixtures';
import { expectNoSeriousA11yViolations } from '../support/fixtures';

const text = t.lanes.access;
const EMAIL = 'ana@ejemplo.mx';
const PASSWORD = 'contrasena-segura-1';

/** Entra por la pantalla de entrada con correo y contraseña */
async function signInWithPassword(page: Page, email = EMAIL, password = PASSWORD): Promise<void> {
  await page.goto(text.paths.signIn);
  await page.getByLabel(text.email.label, { exact: true }).fill(email);
  await page.getByLabel(text.password.label, { exact: true }).fill(password);
  await page.getByRole('button', { name: text.signIn.submit }).click();
}

test.describe('Acceso con contraseña', () => {
  test('crea la cuenta, verifica el correo una sola vez y vuelve a entrar sin código', async ({
    page,
    cloud,
  }) => {
    await page.goto(text.paths.signUp);
    await page.getByLabel(text.email.label, { exact: true }).fill(EMAIL);
    await page.getByLabel(text.password.label, { exact: true }).fill(PASSWORD);
    await page.getByLabel(text.password.confirmLabel, { exact: true }).fill(PASSWORD);
    await page.getByLabel(text.signUp.adultAccept(18)).check();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: text.signUp.submit }).click();

    // El correo se verifica con el código que llegó
    await expect(page.getByText(text.signUp.codeTitle).first()).toBeVisible();
    await expect.poll(() => cloud.lastEmail(EMAIL)?.code).toBeTruthy();
    const code = cloud.lastEmail(EMAIL)?.code ?? '';
    await page.getByLabel(text.code.label, { exact: true }).fill(code);
    await page.getByRole('button', { name: text.code.submit, exact: true }).click();
    await expect.poll(() => cloud.deviceSessionOf(EMAIL)?.deviceId).toBeTruthy();
    await expect.poll(() => cloud.userDevicesOf(EMAIL).length).toBe(1);
    const emailsBefore = cloud.emails.length;

    // Sale y vuelve a entrar con la contraseña. No pide código ni manda otro correo
    await page.evaluate(() => {
      localStorage.clear();
    });
    await signInWithPassword(page);
    await expect.poll(() => cloud.deviceSessionOf(EMAIL)?.sessionId).toBeTruthy();
    expect(cloud.emails.length).toBe(emailsBefore);
    await expect(page.getByLabel(text.code.label, { exact: true })).toHaveCount(0);
  });

  test('una contraseña equivocada no entra', async ({ page, cloud }) => {
    cloud.createUser({ email: EMAIL, password: PASSWORD });
    await signInWithPassword(page, EMAIL, 'otra-contrasena-9');
    await expect(page.getByText(text.signIn.errors.invalid_credentials)).toBeVisible();
    expect(cloud.deviceSessionOf(EMAIL)).toBeNull();
  });

  test('un equipo nuevo pide el código del correo y un tercero entra y deja fuera al anterior', async ({
    page,
    browser,
    cloud,
    consoleErrors,
  }) => {
    cloud.createUser({ email: EMAIL, password: PASSWORD });

    // Primer equipo, entra con la contraseña
    await signInWithPassword(page);
    await expect.poll(() => cloud.userDevicesOf(EMAIL).length).toBe(1);

    // Segundo equipo, pide el código del correo antes de quedarse con la cuenta
    const second = await openSecondDevice(browser, cloud, consoleErrors);
    await signInWithPassword(second.page);
    await expect(second.page.getByText(text.newDevice.title).first()).toBeVisible();
    await expect.poll(() => cloud.lastEmail(EMAIL)?.code).toBeTruthy();
    expect(cloud.userDevicesOf(EMAIL).length).toBe(1);
    await second.page
      .getByLabel(text.code.label, { exact: true })
      .fill(cloud.lastEmail(EMAIL)?.code ?? '');
    await second.page.getByRole('button', { name: text.code.submit, exact: true }).click();
    await expect.poll(() => cloud.userDevicesOf(EMAIL).length).toBe(2);

    // Entrar en el segundo equipo cierra la sesión del primero
    await expect.poll(() => cloud.deviceSessionOf(EMAIL)?.sessionId).toBeTruthy();
    const holder = cloud.deviceSessionOf(EMAIL)?.deviceId;

    // Tercer equipo. Ya no hay tope de equipos: pide el código como cualquier equipo nuevo, entra y le quita la
    // sesión al segundo, que es el último que entró
    const third = await openSecondDevice(browser, cloud, consoleErrors);
    await signInWithPassword(third.page);
    await expect(third.page.getByText(text.newDevice.title).first()).toBeVisible();
    await expect.poll(() => cloud.lastEmail(EMAIL)?.code).toBeTruthy();
    await third.page
      .getByLabel(text.code.label, { exact: true })
      .fill(cloud.lastEmail(EMAIL)?.code ?? '');
    await third.page.getByRole('button', { name: text.code.submit, exact: true }).click();
    await expect.poll(() => cloud.userDevicesOf(EMAIL).length).toBe(3);
    await expect.poll(() => cloud.deviceSessionOf(EMAIL)?.deviceId).not.toBe(holder);
    expect(cloud.adminAlerts.some((alert) => alert.kind === 'device_cap_reached')).toBe(false);

    await third.context.close();
    await second.context.close();
  });
});
