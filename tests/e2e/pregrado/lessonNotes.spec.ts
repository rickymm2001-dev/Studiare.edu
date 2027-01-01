// Apuntes de la clase. Lo escrito se ve al volver y no se pierde cuando llega otra versión desde la nube, como la
// que dejaría un segundo dispositivo que creó el apunte de la misma clase sin haber sincronizado
import type { Page } from '@playwright/test';
import { t } from '@/i18n/es-MX';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { FAKE_SUPABASE_ANON_KEY, FAKE_SUPABASE_URL } from '../support/fakeSupabaseConfig';
import { IDS } from './support/courseWorld';
import { expect, signIn, STUDENT, test } from './support/fixtures';

interface Pushed {
  kind: string;
  id: string;
  updatedAt: string;
  deletedAt: string | null;
  data: Record<string, unknown>;
}

const MINE = 'La glucólisis ocurre en el citosol';
const THEIRS = 'El ciclo de Krebs ocurre en la mitocondria';

/** Sube un registro a la nube con la sesión de la página, como lo haría otro navegador de la cuenta */
async function pushFromElsewhere(page: Page, record: Pushed): Promise<number> {
  return page.evaluate(
    async ({ url, key, body }) => {
      const name = Object.keys(localStorage).find((item) => /^sb-.+-auth-token$/.test(item));
      const session = JSON.parse(localStorage.getItem(name ?? '') ?? '{}') as {
        access_token?: string;
      };
      const reply = await fetch(`${url}/rest/v1/rpc/sync_push_records`, {
        method: 'POST',
        headers: {
          apikey: key,
          authorization: `Bearer ${session.access_token ?? ''}`,
          'content-type': 'application/json',
        },
        body,
      });
      return reply.status;
    },
    {
      url: FAKE_SUPABASE_URL,
      key: FAKE_SUPABASE_ANON_KEY,
      body: JSON.stringify({ p_records: [record] }),
    },
  );
}

test('los apuntes se ven al volver y no se pierden cuando llegan otros de la nube', async ({
  page,
  cloud,
  courses,
}) => {
  await signIn(page, cloud, courses, STUDENT);
  // Con plan de pago el servidor simulado guarda los apuntes
  cloud.setSubscription(STUDENT.email, {
    plan: 'monthly',
    status: 'active',
    provider: 'stripe',
    currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  });
  courses.grantAccess(STUDENT.email, { scope: 'block', targetId: IDS.blockA, source: 'purchase' });

  await page.goto(`/clase/${IDS.lessonMain}`);
  // La clase abre por minuto. Lo elegido se recuerda, así que al recargar sigue en Esquema
  await page.getByRole('button', { name: lessonStudyPanelText.view.outline, exact: true }).click();
  const editor = page.getByRole('textbox', { name: t.outlines.editor.label });
  await editor.click();
  await page.keyboard.type(MINE);
  await expect(page.getByText(t.outlines.editor.saved)).toBeVisible();
  await page.reload();
  await expect(editor).toContainText(MINE);

  const pushed = (): Pushed | undefined =>
    cloud
      .rpcCalls('sync_push_records')
      .flatMap((call) => (call.body as { p_records: Pushed[] }).p_records)
      .find((record) => record.kind === 'outline' && JSON.stringify(record.data).includes(MINE));
  await expect.poll(() => pushed() !== undefined, { timeout: 30_000 }).toBe(true);
  const mine = pushed();
  if (!mine) throw new Error('El apunte no subió');

  const createdAt = '2026-01-01T00:00:00.000Z';
  const updatedAt = new Date().toISOString();
  expect(
    await pushFromElsewhere(page, {
      ...mine,
      updatedAt,
      data: {
        ...mine.data,
        createdAt,
        updatedAt,
        nodes: [{ id: `01H${'Z'.repeat(23)}`, text: THEIRS, children: [] }],
      },
    }),
  ).toBeLessThan(300);

  // La app baja lo de la nube al volver a abrir. El apunte muestra las dos versiones
  await expect(async () => {
    await page.reload();
    await expect(editor).toContainText(THEIRS, { timeout: 4000 });
    await expect(editor).toContainText(MINE, { timeout: 1000 });
  }).toPass({ timeout: 45_000 });
});
