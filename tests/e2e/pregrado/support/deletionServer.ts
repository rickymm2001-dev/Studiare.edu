// Servidor simulado de eliminar un curso, para las pruebas de punta a punta. Usa la misma nube simulada que Vitest
// (src/data/courses/deletion/fakeCloud.ts) sobre el mundo del servidor de cursos, y contesta solo sus funciones. Lo demás
// sigue al servidor de cursos (route.fallback). Todo es de prueba
import type { BrowserContext, Request } from '@playwright/test';
import {
  createFakeDeletionCloud,
  DELETION_RPCS,
  type FakeDeletionCloud,
} from '@/data/courses/deletion/fakeCloud';
import type { SubjectStatus } from '@/data/courses/deletion/types';
import type { FakeSupabaseServer } from '../../support/fakeSupabase';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';
import type { CourseServer } from './courseServer';
import type { CatalogStatus, WorldSubject } from './courseWorld';

export type DeletionServer = FakeDeletionCloud;

const cors = (request: Request): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  vary: 'origin',
});

/** El correo del token. El servidor de nube ya revisó que la sesión exista */
function emailOf(request: Request): string {
  const part = (request.headers().authorization ?? '').replace(/^Bearer\s+/i, '').split('.')[1];
  if (!part) return '';
  try {
    const payload = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as {
      email?: string;
    };
    return payload.email ?? '';
  } catch {
    return '';
  }
}

/** El curso del mundo, con los nombres de la nube simulada. Cambiar su estado cambia el del mundo */
const asCourse = (subject: WorldSubject) => ({
  id: subject.id,
  title: subject.title,
  owner: subject.instructorId,
  get status(): SubjectStatus {
    return subject.status;
  },
  set status(next: SubjectStatus) {
    subject.status = next as CatalogStatus;
  },
});

export async function installDeletionServer(
  context: BrowserContext,
  cloud: FakeSupabaseServer,
  courses: CourseServer,
): Promise<DeletionServer> {
  const fake = createFakeDeletionCloud({ courses: () => courses.world.subjects.map(asCourse) });
  await context.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/*`, async (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    if (request.method() !== 'POST' || !DELETION_RPCS.has(name)) {
      await route.fallback();
      return;
    }
    const user = cloud.userByEmail(emailOf(request));
    const role =
      user?.role === 'admin' || user?.role === 'owner'
        ? 'admin'
        : user?.role === 'instructor'
          ? 'instructor'
          : 'student';
    const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    const { data, error } = fake.answer({ user: user?.id ?? '', role }, name, args);
    await route.fulfill({
      status: error ? (error.code === '42501' ? 403 : 400) : 200,
      headers: { ...cors(request), 'content-type': 'application/json' },
      body: JSON.stringify(error ? { ...error, details: null } : data),
    });
  });
  return fake;
}
