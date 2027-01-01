// Solo para pruebas. Abre el menú de un curso, una unidad o una clase y elige algo, como lo hace quien usa la página. Espera a
// que el menú se vaya y abra lo suyo (afterMenu)
import { act, screen, waitFor } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

export async function chooseFrom(
  user: UserEvent,
  menu: string,
  /** Una opción con dos renglones se busca por cómo empieza */
  item: string | RegExp,
): Promise<void> {
  await user.click(await screen.findByRole('button', { name: menu }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
  await waitFor(() => {
    if (document.querySelector('[role="menu"]')) throw new Error('El menú sigue abierto');
  });
  await act(() => new Promise((done) => window.setTimeout(done, 40)));
}
