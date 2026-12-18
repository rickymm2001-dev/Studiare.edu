// Pregrado, alumno migrado. El correo de migración lleva a crear la contraseña con un token en la dirección. El token sale
// de la dirección al abrir, se canjea al guardar y con la contraseña guardada lleva a Mis cursos. Un enlace vencido pide
// el correo para mandar un código nuevo. El Supabase simulado solo canjea códigos de correo, así que esta prueba atiende
// el canje del token con la sesión que el mismo simulador emite
import type { Page } from '@playwright/test';
import { t } from '@/i18n/es-MX';
import type { FakeSupabaseServer } from '../support/fakeSupabase';
import { FAKE_SUPABASE_URL } from '../support/fakeSupabaseConfig';
import { expect, STUDENT, test } from './support/fixtures';

const create = t.lanes.migration.createPassword;
const expired = t.lanes.migration.expired;
const noLink = t.lanes.migration.noLink;
const TOKEN = 'tokenDePruebaMigrado1234567890';
const NEW_PASSWORD = 'Contraseña-de-prueba-2027';

/** Atiende el canje del token de recuperación con una sesión real del simulador, o con el vencimiento */
async function serveWelcomeVerify(
  page: Page,
  cloud: FakeSupabaseServer,
  mode: 'valid' | 'expired',
): Promise<{ bodies: unknown[] }> {
  const seen: unknown[] = [];
  await page.context().route(`${FAKE_SUPABASE_URL}/auth/v1/verify**`, async (route) => {
    const body = route.request().postDataJSON() as { token_hash?: string } | null;
    if (!body?.token_hash) return route.fallback();
    seen.push(body);
    if (mode === 'expired') {
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 403,
          error_code: 'otp_expired',
          msg: 'Email link is invalid or has expired',
        }),
      });
    }
    const link = cloud.issueMagicLink(STUDENT.email);
    const params = new URLSearchParams(new URL(link).hash.slice(1));
    const user = cloud.userByEmail(STUDENT.email);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: params.get('access_token'),
        token_type: 'bearer',
        expires_in: Number(params.get('expires_in')),
        expires_at: Number(params.get('expires_at')),
        refresh_token: params.get('refresh_token'),
        user: {
          id: user?.id,
          aud: 'authenticated',
          role: 'authenticated',
          email: STUDENT.email,
          app_metadata: { provider: 'email' },
          user_metadata: {},
          created_at: new Date().toISOString(),
        },
      }),
    });
  });
  return { bodies: seen };
}

test.describe('alumno migrado', () => {
  test('el token sale de la dirección, se canjea al guardar y la contraseña lo lleva a Mis cursos', async ({
    page,
    cloud,
  }) => {
    cloud.createUser({ email: STUDENT.email, alias: STUDENT.alias, role: 'student' });
    const verify = await serveWelcomeVerify(page, cloud, 'valid');
    await page.goto(`/bienvenida/crear-contrasena?token_hash=${TOKEN}`);
    await expect(page.getByRole('heading', { level: 1, name: create.title })).toBeVisible();
    // Abrir la página no gasta el enlace y ya no deja el token a la vista
    await expect(page).not.toHaveURL(/token_hash/);
    expect(verify.bodies).toHaveLength(0);

    await page.getByLabel(create.password, { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel(create.confirm).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: create.submit }).click();

    await expect(page).toHaveURL(/\/mis-cursos$/, { timeout: 20_000 });
    expect(verify.bodies).toEqual([expect.objectContaining({ token_hash: TOKEN })]);
    expect(cloud.userByEmail(STUDENT.email)?.password).toBe(NEW_PASSWORD);
  });

  test('las dos contraseñas deben coincidir y no se canjea nada mientras no', async ({
    page,
    cloud,
  }) => {
    cloud.createUser({ email: STUDENT.email, alias: STUDENT.alias, role: 'student' });
    const verify = await serveWelcomeVerify(page, cloud, 'valid');
    await page.goto(`/bienvenida/crear-contrasena?token_hash=${TOKEN}`);
    await page.getByLabel(create.password, { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel(create.confirm).fill('otra-contraseña-distinta');
    await page.getByRole('button', { name: create.submit }).click();
    await expect(page.getByText(create.errors.mismatch)).toBeVisible();
    expect(verify.bodies).toHaveLength(0);
  });

  test('un enlace vencido pide un correo para mandar un código nuevo', async ({ page, cloud }) => {
    cloud.createUser({ email: STUDENT.email, alias: STUDENT.alias, role: 'student' });
    await serveWelcomeVerify(page, cloud, 'expired');
    await page.goto(`/bienvenida/crear-contrasena?token_hash=${TOKEN}`);
    await page.getByLabel(create.password, { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel(create.confirm).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: create.submit }).click();
    await expect(page.getByRole('heading', { level: 1, name: expired.title })).toBeVisible();
    await expect(page.getByLabel(expired.email)).toBeVisible();
  });

  test('sin token en la dirección pide el correo desde el principio', async ({ page }) => {
    await page.goto('/bienvenida/crear-contrasena');
    await expect(page.getByRole('heading', { level: 1, name: noLink.title })).toBeVisible();
  });
});
