// Elegir un apartado en el menú de los paneles. En computadora está a la izquierda, y en el teléfono sale con su botón
import { expect, type Page } from '@playwright/test';
import { panelFrameText } from '@/i18n/lanes/panelFrame';

export async function chooseSection(page: Page, menu: string, title: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const button = page.getByRole('button', { name: panelFrameText.menu, exact: true });
  if (await button.isVisible()) await button.click();
  // El nombre lleva detrás cuánto espera, si espera algo
  await page
    .getByRole('navigation', { name: menu })
    .getByRole('link', { name: new RegExp(`^${title}( \\d+ por atender)?$`) })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
