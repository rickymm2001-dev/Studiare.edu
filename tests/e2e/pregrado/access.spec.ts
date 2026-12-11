// Pregrado, entrar y crear cuenta con Google y con Apple. Los botones salen solo con su bandera, que se prende en el
// servidor (platform_settings.feature_flags) y llega al navegador por la copia que refresca el puente de la nube. Una
// cuenta nueva que vuelve del proveedor pasa por Completa tu registro y después entra a la app. Cancelar en el
// proveedor avisa con su nombre. Google y Apple son los simulados de fakeSupabase, con cuentas inventadas
import type { Page } from '@playwright/test';
import { t } from '@/i18n/es-MX';
import type { FakeSupabaseServer } from '../support/fakeSupabase';
import { expectNoSeriousA11yViolations } from '../support/fixtures';
import { expect, test } from './support/fixtures';

const access = t.lanes.access;
const signup = t.accounts.signup;
const oauthError = t.accounts.oauthError;

/** Los botones de los dos proveedores, con su texto de reposo */
const providerButtons = (page: Page) =>
  page.getByRole('button', { name: new RegExp(`^(${signup.google}|${signup.apple})$`) });

/** Completa tu registro con lo mínimo y espera la app por dentro */
async function completeSignup(page: Page, cloud: FakeSupabaseServer, email: string) {
  await expect(
    page.getByRole('heading', { level: 1, name: t.accounts.completeSignup.title }),
  ).toBeVisible({ timeout: 20_000 });
  // Nada sube antes de guardar
  expect(cloud.acceptancesOf(email)).toEqual([]);
  await page.getByLabel(t.onboarding.alias, { exact: true }).fill('Alumna OAuth');
  await page.getByLabel(signup.adultAccept(18)).check();
  await page.getByLabel(t.onboarding.privacyAccept).check();
  await page.getByRole('button', { name: t.accounts.completeSignup.save }).click();
  await expect(page.getByRole('link', { name: 'Mis cursos' }).first()).toBeVisible({
    timeout: 20_000,
  });
  await expect.poll(() => cloud.accountOf(email)?.adult_confirmed_at).toBeTruthy();
  await expect.poll(() => cloud.userByEmail(email)?.alias).toBe('Alumna OAuth');
  expect(cloud.acceptancesOf(email)).toHaveLength(1);
  // Un solo dispositivo activo, como al entrar con la contraseña, y sin pedir código
  await expect.poll(() => cloud.deviceSessionOf(email)?.deviceId).toBeTruthy();
}

test.describe('Entrar con Google y con Apple', () => {
  test('sin banderas no hay botones de proveedor en Entrar ni en Crear cuenta', async ({
    page,
  }) => {
    await page.goto(access.paths.signIn);
    await expect(page.getByRole('heading', { level: 1, name: access.signIn.title })).toBeVisible();
    await expect(page.getByRole('button', { name: access.signIn.submit })).toBeVisible();
    await expect(providerButtons(page)).toHaveCount(0);
    await page.goto(access.paths.signUp);
    await expect(page.getByRole('heading', { level: 1, name: access.signUp.title })).toBeVisible();
    await expect(page.getByRole('button', { name: access.signUp.submit })).toBeVisible();
    await expect(providerButtons(page)).toHaveCount(0);
  });

  test('con googleSignIn, una cuenta nueva entra desde Entrar, completa su registro y llega a la app', async ({
    page,
    cloud,
  }) => {
    const EMAIL = 'nueva.google@prueba.invalid';
    cloud.setFeatureFlags({ googleSignIn: true });
    cloud.googleAccount = EMAIL;
    await page.goto(access.paths.signIn);
    // La bandera llega del servidor en la primera visita, sin recargar. Apple sigue apagado
    const google = page.getByRole('button', { name: signup.google });
    await expect(google).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: signup.apple })).toHaveCount(0);
    // Una bandera de estos botones se aplica sola. No sale el aviso de recargar encima del formulario
    await expect(page.getByText(t.configUpdate.title)).toHaveCount(0);
    await expect(page.getByText(access.providers.sameAccount)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await google.click();
    await completeSignup(page, cloud, EMAIL);
    expect(cloud.userByEmail(EMAIL)?.provider).toBe('google');
  });

  test('con appleSignIn, una cuenta nueva se crea desde Crear cuenta sin la casilla de edad', async ({
    page,
    cloud,
  }) => {
    const EMAIL = 'abc123@privaterelay.appleid.com';
    cloud.setFeatureFlags({ appleSignIn: true });
    cloud.appleAccount = EMAIL;
    await page.goto(access.paths.signUp);
    const apple = page.getByRole('button', { name: signup.apple });
    await expect(apple).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: signup.google })).toHaveCount(0);
    // El aviso legal sigue a la vista junto a los botones
    await expect(page.getByRole('link', { name: /Aviso de privacidad/ })).toBeVisible();
    // Con Apple se pide compartir el correo, para que sea la misma cuenta
    await expect(page.getByText(new RegExp(access.providers.appleShareEmail))).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await apple.click();
    await completeSignup(page, cloud, EMAIL);
    expect(cloud.userByEmail(EMAIL)?.provider).toBe('apple');
  });

  test('cancelar en el proveedor avisa con su nombre y no crea ninguna cuenta', async ({
    page,
    cloud,
  }) => {
    cloud.setFeatureFlags({ googleSignIn: true, appleSignIn: true });
    cloud.appleAccount = null;
    cloud.googleAccount = null;

    await page.goto(access.paths.signIn);
    await page.getByRole('button', { name: signup.apple }).click({ timeout: 20_000 });
    const appleNotice = page.getByRole('alert').filter({ hasText: oauthError.title('apple') });
    await expect(appleNotice).toContainText(oauthError.cancelled('apple'));
    await expect(appleNotice).not.toContainText('Google');
    // La dirección ya no trae el error, así recargar no lo repite
    expect(page.url()).not.toContain('error');
    await expectNoSeriousA11yViolations(page);
    // El proveedor regresa a la portada. El aviso lleva de vuelta a Entrar y se quita
    await appleNotice.getByRole('link', { name: oauthError.retryLink }).click();
    await expect(page.getByRole('heading', { level: 1, name: access.signIn.title })).toBeVisible();
    await expect(appleNotice).toBeHidden();

    await page.goto(access.paths.signUp);
    await page.getByRole('button', { name: signup.google }).click({ timeout: 20_000 });
    await expect(
      page.getByRole('alert').filter({ hasText: oauthError.title('google') }),
    ).toContainText(oauthError.cancelled('google'));
    await expect(page.getByText(oauthError.title('apple'))).toHaveCount(0);
  });
});
