// Pregrado, Configuración en tres pestañas. La pestaña abierta vive en la dirección, y las anclas y los enlaces viejos
// con ?seccion= abren la que toca
import { SCREENS } from '@/app/screens';
import { settingsTabsText as text } from '@/i18n/lanes/settingsTabs';
import { expect, signIn, STUDENT, test } from './support/fixtures';

test.describe('Configuración en pestañas', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
  });

  test('abre en Perfil, cambia de pestaña y la dirección la recuerda al recargar', async ({
    page,
  }) => {
    await page.goto(SCREENS.settings.path);
    const tabs = page.getByRole('tablist', { name: text.tabsLabel });
    const tab = (name: string) => tabs.getByRole('tab', { name });
    await expect(tab(text.tabs.perfil)).toHaveAttribute('aria-selected', 'true');
    await tab(text.tabs.apariencia).click();
    await expect(tab(text.tabs.apariencia)).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText(text.appearance.sample)).toBeVisible();
    await page.reload();
    await expect(tab(text.tabs.apariencia)).toHaveAttribute('aria-selected', 'true');
  });

  for (const [address, name] of [
    ['#perfil', text.tabs.perfil],
    ['#facturas', text.tabs.perfil],
    ['#privacidad', text.tabs.privacidad],
    ['?seccion=privacy', text.tabs.privacidad],
    ['?seccion=appearance', text.tabs.apariencia],
  ] as const) {
    test(`${address} abre ${name}`, async ({ page }) => {
      await page.goto(`${SCREENS.settings.path}${address}`);
      await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
    });
  }
});
