// Esquema en la clase esconde las marcas y las dibuja, pero el texto del apunte es el mismo. Aquí se comprueba en un
// navegador de verdad, porque borrar y pegar sobre letras que no se ven depende de él. Abrir un apunte no lo cambia, y
// escribir, borrar a través de una marca, deshacer, rehacer y pegar dejan justo lo que se escribió
import type { Locator, Page } from '@playwright/test';
import { AUTOSAVE_DELAY_MS } from '@/features/outlines/useOutlineAutosave';
import { t } from '@/i18n/es-MX';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { IDS } from './support/courseWorld';
import { expect, signIn, STUDENT, test } from './support/fixtures';

interface StoredNode {
  text: string;
  children: StoredNode[];
}

interface StoredOutline {
  updatedAt: string;
  nodes: StoredNode[];
}

const ARROW = 'Hexocinasa >> gasta ATP';
const HOLE = 'La {{c1::PFK-1}} es la limitante';
const PLAIN = 'Ocurre en el citosol';

/** Los apuntes tal como los guarda el navegador */
async function storedOutlines(page: Page): Promise<StoredOutline[]> {
  return page.evaluate(
    () =>
      new Promise<never>((resolve, reject) => {
        const open = indexedDB.open('enarm_real');
        open.onerror = () => {
          reject(new Error('No se pudo abrir la base'));
        };
        open.onsuccess = () => {
          const all = open.result
            .transaction('outlines', 'readonly')
            .objectStore('outlines')
            .getAll();
          all.onerror = () => {
            reject(new Error('No se pudieron leer los apuntes'));
          };
          all.onsuccess = () => {
            open.result.close();
            resolve(all.result as never);
          };
        };
      }),
  );
}

const flat = (nodes: readonly StoredNode[]): string[] =>
  nodes.flatMap((node) => [node.text, ...flat(node.children)]);

const storedLines = async (page: Page) =>
  flat((await storedOutlines(page)).flatMap((outline) => outline.nodes));

async function press(page: Page, key: string, times: number) {
  for (let count = 0; count < times; count += 1) await page.keyboard.press(key);
}

/** Repite una tecla hasta que la línea empiece con ese texto. Cuántas veces depende de la prisa con que se escribió */
async function pressUntil(page: Page, key: string, line: Locator, text: string) {
  for (let count = 0; count < 60; count += 1) {
    if ((await line.textContent())?.startsWith(text)) return;
    await page.keyboard.press(key);
  }
  await expect(line).toContainText(text);
}

/**
 * Chrome avisa que el cursor se movió hasta el siguiente cuadro. Una tecla oprimida antes, que solo un robot alcanza a
 * oprimir, todavía cuenta en el lugar de antes
 */
async function caretSettled(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

/** Toca justo la etiqueta que va al final de la línea, como quien quiere seguir escribiendo ahí */
async function touchLabel(page: Page, line: Locator) {
  const box = await line.locator('.outline-badge').boundingBox();
  if (!box) throw new Error('La línea no tiene etiqueta');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await caretSettled(page);
}

test('las marcas escondidas no cambian el apunte al abrirlo, escribir, borrar, deshacer ni pegar', async ({
  page,
  cloud,
  courses,
}) => {
  await signIn(page, cloud, courses, STUDENT);
  courses.grantAccess(STUDENT.email, { scope: 'block', targetId: IDS.blockA, source: 'purchase' });
  await page.goto(`/clase/${IDS.lessonMain}`);
  await page.getByRole('button', { name: lessonStudyPanelText.view.outline, exact: true }).click();
  const editor = page.getByRole('textbox', { name: t.outlines.editor.label });

  await editor.click();
  await page.keyboard.type(ARROW);
  await page.keyboard.press('Enter');
  await page.keyboard.type(HOLE);
  await page.keyboard.press('Enter');
  await page.keyboard.type(PLAIN);
  await expect.poll(() => storedLines(page)).toEqual([ARROW, HOLE, PLAIN]);

  // Abrirlo otra vez y pasear el cursor por todas las marcas no guarda nada
  const before = await storedOutlines(page);
  await page.reload();
  await expect(editor.locator('.outline-arrow')).toHaveCount(1);
  await expect(editor.locator('.outline-hole')).toHaveText('PFK-1');
  await editor.locator('p').first().click();
  await page.keyboard.press('Home');
  await press(page, 'ArrowRight', ARROW.length + HOLE.length + 2);
  // Más de lo que tarda en guardarse solo, porque un cambio hecho al abrir se guardaría hasta entonces
  await page.waitForTimeout(AUTOSAVE_DELAY_MS * 2);
  expect(await storedOutlines(page)).toEqual(before);

  // Tocar la etiqueta deja el cursor al final de su línea. Borrar hacia atrás pasa por la respuesta y por la marca, letra
  // por letra, y no cambia ninguna otra línea
  await touchLabel(page, editor.locator('p').first());
  await press(page, 'Backspace', ' gasta ATP'.length);
  await expect.poll(() => storedLines(page)).toEqual(['Hexocinasa >>', HOLE, PLAIN]);
  await press(page, 'Backspace', 1);
  await expect(editor.locator('.outline-arrow')).toHaveCount(0);
  await page.keyboard.type('> fosforila');
  await expect.poll(async () => (await storedLines(page))[0]).toBe('Hexocinasa >> fosforila');
  await expect(editor.locator('.outline-arrow')).toHaveCount(1);

  // Deshacer regresa al apunte de antes, y rehacer al que se acaba de escribir
  const first = editor.locator('p').first();
  await pressUntil(page, 'ControlOrMeta+z', first, ARROW);
  await expect.poll(() => storedLines(page)).toEqual([ARROW, HOLE, PLAIN]);
  await pressUntil(page, 'ControlOrMeta+Shift+z', first, 'Hexocinasa >> fosforila');

  // Borrar hacia delante desde el inicio del hueco se lleva primero sus llaves
  await editor.locator('.outline-hole').click();
  await page.keyboard.press('Home');
  await press(page, 'ArrowRight', 'La '.length);
  await caretSettled(page);
  await press(page, 'Delete', '{{c1::'.length);
  await expect.poll(async () => (await storedLines(page))[1]).toBe('La PFK-1}} es la limitante');

  // Lo pegado entra como texto, con una línea por renglón y su marca ya dibujada
  await editor.locator('p').nth(2).click();
  await page.keyboard.press('End');
  await caretSettled(page);
  await page.keyboard.press('Enter');
  await editor.evaluate((element) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'Piruvato :: Lactato\nSin marca');
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  });
  await expect
    .poll(() => storedLines(page))
    .toEqual([
      'Hexocinasa >> fosforila',
      'La PFK-1}} es la limitante',
      PLAIN,
      'Piruvato :: Lactato',
      'Sin marca',
    ]);
  await expect(editor.locator('.outline-arrow--both')).toHaveCount(1);
});
