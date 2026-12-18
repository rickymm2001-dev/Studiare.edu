// @vitest-environment jsdom
// El contexto de la clase de un cuestionario. Viene en el estado de la ruta, y si no, se arma con la vitrina. Sin
// contexto las fallas no se vuelven tarjetas, que era lo que pasaba al contestar desde Mis calificaciones
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import type { LoadCatalog } from '@/features/store/loaders';
import { CATALOG, IDS } from '../store/testFixtures';
import {
  lessonContextFromCatalog,
  lessonContextFromState,
  lessonContextState,
  useQuizLessonContext,
} from './lessonContext';

afterEach(cleanup);

/** Lo mismo que arma la página de la clase para la Clase dos */
const FROM_LESSON: LessonContext = {
  lessonId: IDS.lesson2,
  blockId: IDS.block1,
  courseTitle: 'Bloque uno',
  lessonTitle: 'Clase dos',
  subjectName: 'Materia de prueba',
};

const catalogOk: LoadCatalog = () => Promise.resolve({ ok: true, catalog: CATALOG });

describe('lessonContextFromState', () => {
  it('lee el contexto de la misma clase y no el de otra', () => {
    const state = lessonContextState(FROM_LESSON);
    expect(lessonContextFromState(state, IDS.lesson2)).toEqual(FROM_LESSON);
    expect(lessonContextFromState(state, IDS.lesson3)).toBeNull();
    expect(lessonContextFromState(state, null)).toBeNull();
    expect(lessonContextFromState({ lessonContext: { lessonId: IDS.lesson2 } }, IDS.lesson2)).toBe(
      null,
    );
  });
});

describe('lessonContextFromCatalog', () => {
  it('arma el mismo contexto que la página de la clase', () => {
    expect(lessonContextFromCatalog(CATALOG, IDS.lesson2)).toEqual(FROM_LESSON);
  });

  it('una clase que la vitrina no trae no tiene contexto', () => {
    expect(lessonContextFromCatalog(CATALOG, 'no-existe')).toBeNull();
    expect(lessonContextFromCatalog({ subjects: [] }, IDS.lesson2)).toBeNull();
  });
});

describe('useQuizLessonContext', () => {
  it('con el contexto en el estado lo usa y no pide la vitrina', () => {
    const load = vi.fn(catalogOk);
    const { result } = renderHook(() =>
      useQuizLessonContext(lessonContextState(FROM_LESSON), IDS.lesson2, load),
    );
    expect(result.current).toEqual(FROM_LESSON);
    expect(load).not.toHaveBeenCalled();
  });

  it('sin estado, con la clase en la dirección, lo arma con la vitrina', async () => {
    const load = vi.fn(catalogOk);
    const { result } = renderHook(() => useQuizLessonContext(null, IDS.lesson2, load));
    expect(result.current).toBeNull();
    await waitFor(() => {
      expect(result.current).toEqual(FROM_LESSON);
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('con el estado de otra clase también lo busca, y no usa el que no es', async () => {
    const other = { ...FROM_LESSON, lessonId: IDS.lesson3, lessonTitle: 'Clase tres' };
    const { result } = renderHook(() =>
      useQuizLessonContext(lessonContextState(other), IDS.lesson2, catalogOk),
    );
    await waitFor(() => {
      expect(result.current).toEqual(FROM_LESSON);
    });
  });

  it('sin clase en la dirección no pide nada ni hay contexto', () => {
    const load = vi.fn(catalogOk);
    const { result } = renderHook(() => useQuizLessonContext(null, null, load));
    expect(result.current).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('si la vitrina falla, lanza o no trae la clase, se queda sin contexto y no truena', async () => {
    const failed = vi.fn<LoadCatalog>(() => Promise.resolve({ ok: false, reason: 'failed' }));
    const first = renderHook(() => useQuizLessonContext(null, IDS.lesson2, failed));
    await waitFor(() => {
      expect(failed).toHaveBeenCalled();
    });
    expect(first.result.current).toBeNull();

    const thrown = vi.fn<LoadCatalog>(() => Promise.reject(new Error('sin red')));
    const second = renderHook(() => useQuizLessonContext(null, IDS.lesson2, thrown));
    await waitFor(() => {
      expect(thrown).toHaveBeenCalled();
    });
    expect(second.result.current).toBeNull();

    const third = renderHook(() => useQuizLessonContext(null, 'no-existe', catalogOk));
    await Promise.resolve();
    expect(third.result.current).toBeNull();
  });

  it('al cambiar de clase no arrastra el contexto de la anterior', async () => {
    const first: string = IDS.lesson2;
    const { result, rerender } = renderHook(
      ({ lessonId }: { lessonId: string }) => useQuizLessonContext(null, lessonId, catalogOk),
      { initialProps: { lessonId: first } },
    );
    await waitFor(() => {
      expect(result.current?.lessonId).toBe(IDS.lesson2);
    });
    rerender({ lessonId: IDS.lesson3 });
    expect(result.current).toBeNull();
    await waitFor(() => {
      expect(result.current?.lessonTitle).toBe('Clase tres');
    });
  });
});
