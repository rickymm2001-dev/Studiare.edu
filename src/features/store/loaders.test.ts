// Los cargadores de la cuenta no llaman a la base sin sesión. Las funciones my_ contestan 28000 y el navegador deja ese
// 401 en rojo en la consola de quien solo mira la tienda (c-cursos-sin-sesion-consola). Lo público se sigue pidiendo
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  cloudConfigured: () => true,
  getCloud: () => holder.cloud,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

import { useCloud } from '@/app/cloudState';
import { usePreferences } from '@/app/preferences';
import {
  cloudWithSession,
  defaultLoadAccess,
  defaultLoadBookingLinks,
  defaultLoadCourseLessons,
  defaultLoadExpiredAccess,
  defaultLoadMyPlan,
  defaultLoadMyReview,
  defaultLoadOrders,
  defaultLoadPaymentInstructions,
  defaultLoadPublicReviews,
  defaultLoadRefunds,
  defaultLoadRemovedCourses,
  defaultLoadUnitGrades,
} from './loaders';

const SUBJECT = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

type SessionReply = 'none' | 'open' | 'error' | 'throws';

/** Una nube que anota cada función que se llama y contesta vacío */
function fakeCloud(session: SessionReply) {
  const calls: string[] = [];
  const cloud = {
    auth: {
      getSession: () => {
        if (session === 'throws') return Promise.reject(new Error('sin red'));
        return Promise.resolve({
          data: { session: session === 'open' ? { access_token: 'token' } : null },
          error:
            session === 'error' ? { name: 'AuthRetryableFetchError', message: 'Failed' } : null,
        });
      },
    },
    rpc: (name: string) => {
      calls.push(name);
      return Promise.resolve({ data: [], error: null });
    },
  };
  holder.cloud = cloud;
  return { calls, cloud: cloud as unknown as SupabaseClient };
}

beforeEach(() => {
  holder.cloud = null;
  useCloud.setState({ state: { status: 'signed-out' } });
});

describe('cargadores de la cuenta sin sesión', () => {
  it('no llaman a ninguna función de la cuenta y contestan sin sesión', async () => {
    const { calls } = fakeCloud('none');
    expect(await defaultLoadAccess()).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await defaultLoadCourseLessons()).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await defaultLoadExpiredAccess()).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await defaultLoadOrders()).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await defaultLoadPaymentInstructions()).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await defaultLoadRefunds()).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await defaultLoadMyReview(SUBJECT)).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await defaultLoadBookingLinks()).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await defaultLoadMyPlan()).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await defaultLoadUnitGrades(SUBJECT)).toEqual({ ok: false, reason: 'unauthorized' });
    expect([...(await defaultLoadRemovedCourses())]).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('lo público, como las reseñas de una materia, se sigue pidiendo sin sesión', async () => {
    const { calls } = fakeCloud('none');
    await defaultLoadPublicReviews(SUBJECT);
    expect(calls).toEqual(['public_reviews']);
  });
});

describe('cargadores de la cuenta con sesión', () => {
  it('llaman a sus funciones como siempre', async () => {
    const { calls } = fakeCloud('open');
    expect(await defaultLoadAccess()).toEqual({ ok: true, access: [] });
    expect([...(await defaultLoadRemovedCourses())]).toEqual([]);
    await defaultLoadCourseLessons();
    await defaultLoadUnitGrades(SUBJECT);
    expect(calls).toContain('my_quiz_grades');
    expect(calls).toContain('my_access');
    expect(calls).toContain('my_removed_courses');
    expect(calls).toContain('my_course_lessons');
  });

  it('si la sesión no se puede leer deciden las funciones, como antes', async () => {
    for (const session of ['error', 'throws'] as const) {
      const { cloud, calls } = fakeCloud(session);
      expect(await cloudWithSession(), session).toBe(cloud);
      await defaultLoadAccess();
      expect(calls, session).toEqual(['my_access']);
    }
  });

  describe('la última respuesta buena de las clases', () => {
    /** La nube contesta lo que se le ponga en next */
    const askable = () => {
      const { cloud } = fakeCloud('open');
      const next: { reply: unknown } = { reply: { data: [], error: null } };
      Object.assign(cloud, { rpc: () => Promise.resolve(next.reply) });
      return next;
    };
    const OFFLINE = { data: null, error: { message: 'TypeError: Failed to fetch' } };
    const signIn = (sessionUserId: string | null) => {
      usePreferences.setState({ sessionUserId });
    };
    beforeEach(() => {
      signIn(null);
      signIn('ana');
    });
    afterEach(() => {
      signIn(null);
    });

    it('se presta cuando la petición falla', async () => {
      const next = askable();
      const good = await defaultLoadCourseLessons();
      expect(good).toMatchObject({ ok: true });
      next.reply = OFFLINE;
      expect(await defaultLoadCourseLessons()).toBe(good);
    });

    it('sin una buena antes, el fallo sigue siendo fallo', async () => {
      const next = askable();
      next.reply = OFFLINE;
      expect(await defaultLoadCourseLessons()).toEqual({ ok: false, reason: 'failed' });
    });

    it('no se presta si la sesión no está autorizada o el dispositivo está bloqueado, y se olvida', async () => {
      for (const code of ['28000', '42501']) {
        const next = askable();
        await defaultLoadCourseLessons();
        next.reply = { data: null, error: { code, message: 'no' } };
        expect(await defaultLoadCourseLessons(), code).toMatchObject({ ok: false });
        next.reply = OFFLINE;
        expect(await defaultLoadCourseLessons(), code).toEqual({ ok: false, reason: 'failed' });
      }
    });

    it('se borra al cerrar la sesión y nunca pasa a otra cuenta', async () => {
      const next = askable();
      await defaultLoadCourseLessons();
      signIn(null);
      signIn('ana');
      next.reply = OFFLINE;
      expect(await defaultLoadCourseLessons()).toEqual({ ok: false, reason: 'failed' });
      next.reply = { data: [], error: null };
      await defaultLoadCourseLessons();
      signIn('beto');
      next.reply = OFFLINE;
      expect(await defaultLoadCourseLessons()).toEqual({ ok: false, reason: 'failed' });
    });
  });

  it('sin nube configurada contestan sin sesión, como antes', async () => {
    holder.cloud = null;
    expect(await cloudWithSession()).toBeNull();
    expect(await defaultLoadAccess()).toEqual({ ok: false, reason: 'unauthorized' });
  });
});
