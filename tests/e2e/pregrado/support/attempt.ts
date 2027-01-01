// El intento de un cuestionario o de un simulador, una pregunta por página, con su resumen y su confirmación antes de
// enviar. Lo usan las pruebas de la alumna y las capturas
import type { Page } from '@playwright/test';
import { assessmentText as flow } from '@/i18n/lanes/assessment';
import { expect } from './fixtures';

const nextButton = (page: Page) => page.getByRole('button', { name: flow.navigation.next });
const summaryTitle = (page: Page) => page.getByRole('heading', { name: flow.summary.title });

/** Pasa a la pregunta que sigue */
export async function nextQuestion(page: Page): Promise<void> {
  await nextButton(page).click();
}

/** Recorre lo que falte y abre el resumen del intento. Si ya está abierto no hace nada */
export async function openSummary(page: Page): Promise<void> {
  const finish = page
    .getByRole('button', { name: flow.navigation.finish })
    .filter({ visible: true })
    .first();
  await expect(nextButton(page).or(finish).or(summaryTitle(page)).first()).toBeVisible();
  if (await summaryTitle(page).isVisible()) return;
  while (await nextButton(page).isVisible()) await nextQuestion(page);
  await finish.click();
  await expect(summaryTitle(page)).toBeVisible();
}

/** Abre el resumen, envía y confirma. Con unanswered comprueba además cuántas dice que faltan */
export async function submitAttempt(page: Page, unanswered?: number): Promise<void> {
  await openSummary(page);
  await page.getByRole('button', { name: flow.summary.submit }).click();
  const confirm = page.getByRole('alertdialog');
  if (unanswered !== undefined) {
    await expect(confirm).toContainText(flow.confirm.body(unanswered));
  }
  await confirm.getByRole('button', { name: flow.summary.submit }).click();
}
