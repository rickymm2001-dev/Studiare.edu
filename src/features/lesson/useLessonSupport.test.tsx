// @vitest-environment jsdom
// El WhatsApp del instructor en la clase. Antes, mientras cargaba, si la red fallaba o si el curso no lo tenía, la
// clase decía lo mismo, que el curso no tiene WhatsApp. Aquí se prueba que el gancho distingue cada caso y que el
// panel de Mis dudas dice lo que pasa y deja reintentar
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { addDoubt, markDoubtsSent, readDoubts } from './doubts';
import { LessonDoubtsPanel } from './LessonDoubtsPanel';
import { useLessonSupport, type LessonSupportApi } from './useLessonSupport';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const text = lessonLaneText.doubts;
const SLUG = 'materia-de-prueba';

const SUPPORT: MySubjectSupport = {
  subjectId: '11111111-1111-4111-8111-111111111111',
  subjectSlug: SLUG,
  subjectTitle: 'Materia de prueba',
  instructorName: 'Dra. Prueba',
  instructorCredential: null,
  coveragePct: 100,
  liveThresholdPct: 50,
  tier: 'whatsapp',
  whatsapp: '+5215500000000',
  replyHoursMin: 2,
  replyHoursMax: 24,
  serviceHours: null,
  liveUrl: null,
  liveSlot: null,
  hasLive: true,
  groupMax: 5,
  group: null,
};

type LoadMine = LessonSupportApi['loadMine'];
const apiOf = (loadMine: LoadMine): LessonSupportApi => ({ loadMine });

describe('useLessonSupport', () => {
  it('mientras llega la respuesta dice que está cargando, y luego trae el seguimiento del curso', async () => {
    const api = apiOf(() => Promise.resolve({ ok: true, subjects: [SUPPORT] }));
    const { result } = renderHook(() => useLessonSupport(SLUG, { enabled: true, api }));
    expect(result.current.status).toBe('loading');
    expect(result.current.support).toBeNull();
    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });
    expect(result.current.support).toEqual(SUPPORT);
  });

  it('si el curso no está entre los del alumno, es que no tiene WhatsApp', async () => {
    const api = apiOf(() =>
      Promise.resolve({ ok: true, subjects: [{ ...SUPPORT, subjectSlug: 'otra-materia' }] }),
    );
    const { result } = renderHook(() => useLessonSupport(SLUG, { enabled: true, api }));
    await waitFor(() => {
      expect(result.current.status).toBe('none');
    });
    expect(result.current.support).toBeNull();
  });

  it('un fallo de red es un error, no un curso sin WhatsApp, y reintentar vuelve a preguntar', async () => {
    const loadMine = vi
      .fn<LoadMine>()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValueOnce({ ok: true, subjects: [SUPPORT] });
    const api = apiOf(loadMine);
    const { result } = renderHook(() => useLessonSupport(SLUG, { enabled: true, api }));
    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });
    result.current.retry();
    await waitFor(() => {
      expect(loadMine).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });
    result.current.retry();
    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });
    expect(loadMine).toHaveBeenCalledTimes(3);
  });

  it('sin sesión o en otro dispositivo no es un error de red', async () => {
    for (const reason of ['unauthorized', 'device'] as const) {
      const api = apiOf(() => Promise.resolve({ ok: false, reason }));
      const { result, unmount } = renderHook(() => useLessonSupport(SLUG, { enabled: true, api }));
      await waitFor(() => {
        expect(result.current.status).toBe('none');
      });
      unmount();
    }
  });

  it('apagado no pregunta nada', async () => {
    const loadMine = vi.fn<LoadMine>(() => Promise.resolve({ ok: true, subjects: [SUPPORT] }));
    const { result } = renderHook(() =>
      useLessonSupport(SLUG, { enabled: false, api: apiOf(loadMine) }),
    );
    expect(result.current.status).toBe('off');
    await Promise.resolve();
    expect(result.current.status).toBe('off');
    expect(loadMine).not.toHaveBeenCalled();
  });
});

describe('Mis dudas, el WhatsApp del instructor', () => {
  const panel = (props: Partial<Parameters<typeof LessonDoubtsPanel>[0]> = {}) =>
    render(
      <LessonDoubtsPanel
        userId="alumno-1"
        subjectSlug={SLUG}
        lessonId="clase-1"
        lessonTitle="Clase uno"
        support={null}
        {...props}
      />,
    );

  it('una duda enviada tiene cómo regresar a pendiente', () => {
    const target = { subjectSlug: SLUG, lessonId: 'clase-1', lessonTitle: 'Clase uno' };
    addDoubt('alumno-1', target, 'Duda de prueba', null);
    markDoubtsSent(
      'alumno-1',
      readDoubts('alumno-1').map((one) => one.id),
    );
    panel();
    expect(screen.getByText(text.sent)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: text.markPendingLabel('Duda de prueba') }));
    expect(screen.queryByText(text.sent)).toBeNull();
    expect(screen.getByText('Duda de prueba')).toBeVisible();
    expect(readDoubts('alumno-1')[0]?.sentAt).toBeNull();
    localStorage.clear();
  });

  it('mientras carga lo dice, sin afirmar que el curso no tiene WhatsApp', () => {
    panel({ supportStatus: 'loading' });
    expect(screen.getByRole('status')).toHaveTextContent(text.supportLoading);
    expect(screen.queryByText(text.noSupport)).toBeNull();
    expect(screen.queryByRole('button', { name: text.supportRetry })).toBeNull();
  });

  it('si no se pudo comprobar lo dice y deja reintentar', () => {
    const onRetrySupport = vi.fn();
    panel({ supportStatus: 'error', onRetrySupport });
    expect(screen.getByRole('alert')).toHaveTextContent(text.supportError);
    expect(screen.queryByText(text.noSupport)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: text.supportRetry }));
    expect(onRetrySupport).toHaveBeenCalledTimes(1);
  });

  it('si el curso no lo tiene, o no se pregunta, dice que no hay WhatsApp', () => {
    for (const supportStatus of ['none', 'off', undefined] as const) {
      const view = panel(supportStatus ? { supportStatus } : {});
      expect(screen.getByText(text.noSupport)).toBeVisible();
      expect(screen.queryByRole('button', { name: text.supportRetry })).toBeNull();
      view.unmount();
    }
  });

  it('con el seguimiento del curso ofrece escribir al instructor', () => {
    panel({ support: SUPPORT, supportStatus: 'ready' });
    expect(screen.getByRole('button', { name: text.sendNone })).toBeVisible();
    expect(screen.queryByText(text.noSupport)).toBeNull();
  });
});
