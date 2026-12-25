// Abrir una sección desde el menú en el teléfono y en computadora (B3 del plan del cambio, D-150). En
// computadora las primeras secciones van en línea en la barra pizarra y las demás se abren desde Más.
// En pregrado, con sesión, esa barra es el menú lateral (SideNav.tsx).
// En el teléfono lo que no cabe en el dock se abre desde Más (4.28). En pregrado Más es Cuenta, un menú
// desplegable en computadora y la hoja de abajo en el teléfono.
import type { Page } from '@playwright/test';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { expect } from './fixtures';

/** Debajo de este ancho se ve el dock de abajo y no la barra en línea ni el menú lateral. Es el lg de Tailwind */
export const isPhone = (page: Page): boolean => (page.viewportSize()?.width ?? 0) < 1024;

/** El menú que se ve en este ancho. Llevan el mismo nombre, así que se toman por su id */
export const mainNav = (page: Page) =>
  page.locator(isPhone(page) ? '#menu-principal' : '#menu-superior, #menu-lateral');

/** Toca una sección del menú. Si no está a la vista, la busca en Cuenta (pregrado) o en Más */
export async function openFromMenu(page: Page, label: string): Promise<void> {
  const nav = mainNav(page);
  await expect(nav).toBeVisible();
  const direct = nav.getByRole('link', { name: label, exact: true });
  if (await direct.isVisible()) {
    await direct.click();
    return;
  }
  const account = page.getByRole('button', { name: shellNavText.account.title, exact: true });
  if (await account.isVisible()) {
    await account.click();
    if (isPhone(page)) {
      const accountSheet = page.getByRole('dialog', { name: shellNavText.account.title });
      await accountSheet.getByRole('link', { name: label, exact: true }).click();
      await expect(accountSheet).toBeHidden();
    } else {
      await page
        .getByRole('navigation', { name: shellNavText.account.title })
        .getByRole('link', { name: label, exact: true })
        .click();
    }
    return;
  }
  await nav.getByRole('button', { name: t.navItems.more }).click();
  const sheet = page.getByRole('dialog', { name: t.nav.more });
  await sheet.getByRole('link', { name: label, exact: true }).click();
  await expect(sheet).toBeHidden();
}
