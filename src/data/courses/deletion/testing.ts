// La capa de datos de verdad sobre la nube simulada, con la sesión que se le dé. Solo para pruebas
import { createCourseDeletionApi, type DeletionCloud } from './deletionApi';
import type { FakeDeletionCloud, FakeSession } from './fakeCloud';

export const cloudAs = (fake: FakeDeletionCloud, session: FakeSession): DeletionCloud =>
  ({
    rpc: (fn: string, args?: Record<string, unknown>) =>
      Promise.resolve(fake.answer(session, fn, args)),
  }) as unknown as DeletionCloud;

export const apiAs = (fake: FakeDeletionCloud, session: FakeSession) =>
  createCourseDeletionApi(() => Promise.resolve(cloudAs(fake, session)));
