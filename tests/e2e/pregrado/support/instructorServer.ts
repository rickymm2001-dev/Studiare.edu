// Servidor simulado del perfil público de instructor para las pruebas de punta a punta. Contesta solo las tres
// lecturas públicas (public_instructors, public_instructor y public_subject_instructor) y deja pasar todo lo demás al
// servidor de cursos (route.fallback). La persona y su texto son de relleno, con etiqueta de prueba
import type { BrowserContext, Request } from '@playwright/test';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';

export interface FakeInstructor {
  slug: string;
  display_name: string;
  tagline: string;
  bio: string;
  photo_path: string | null;
  courses: {
    subject_slug: string;
    subject_title: string;
    block_slug: string;
    block_title: string;
  }[];
}

export const TEST_INSTRUCTOR: FakeInstructor = {
  slug: 'instructora-de-prueba',
  display_name: 'Instructora de prueba',
  tagline: 'Da las clases de la Materia de prueba Uno (dato de prueba)',
  bio: 'Semblanza de relleno, solo de prueba. Aquí va lo que la instructora escribe sobre su formación y cómo da sus clases.',
  photo_path: null,
  courses: [
    {
      subject_slug: 'materia-uno',
      subject_title: 'Materia de prueba Uno',
      block_slug: 'bloque-a',
      block_title: 'Bloque de prueba A',
    },
  ],
};

const NAMES = new Set(['public_instructors', 'public_instructor', 'public_subject_instructor']);

const cors = (request: Request): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  vary: 'origin',
});

/** Se instala después del servidor de cursos. Playwright atiende primero la última ruta registrada */
export async function installInstructorServer(
  context: BrowserContext,
  instructors: FakeInstructor[] = [TEST_INSTRUCTOR],
): Promise<void> {
  const card = (one: FakeInstructor) => ({
    slug: one.slug,
    display_name: one.display_name,
    tagline: one.tagline,
    photo_path: one.photo_path,
  });
  await context.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/*`, async (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    if (!NAMES.has(name) || request.method() !== 'POST') {
      await route.fallback();
      return;
    }
    const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    let body: unknown;
    if (name === 'public_instructor') {
      body = instructors.find((one) => one.slug === args.p_slug) ?? null;
    } else {
      // La lista de la portada y el instructor de la materia llevan la misma tarjeta
      body = instructors.map(card);
    }
    await route.fulfill({
      status: 200,
      headers: { ...cors(request), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  });
}
