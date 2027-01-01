// @vitest-environment jsdom
// Lo escrito en los apuntes de la clase y sus minutos, con una base real en memoria. El minuto llega a la línea cuando ya
// quedó guardada, y lo que se escribió en otro aparato mientras tanto no se pierde
import 'fake-indexeddb/auto';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { DataProvider } from '@/data/DataProvider';
import { useDataApi, type DataApi } from '@/data/context';
import { newId } from '@/data/ids';
import type { Outline } from '@/data/schemas/outlines';
import { makeUser } from '@/data/testing/fixtures';
import { ensureLessonOutline, setMoment, type LessonContext } from '@/data/usecases/lessonStudy';
import { saveOutline } from '@/data/usecases/outlines';
import { useLessonOutline } from './useLessonOutline';

const USER = makeUser();
const CTX: LessonContext = {
  lessonId: '33333333-3333-4333-8333-333333333332',
  blockId: '22222222-2222-4222-8222-222222222221',
  courseTitle: 'Curso',
  lessonTitle: 'Clase',
  subjectName: 'Materia',
};
const wrapper = ({ children }: { children: ReactNode }) => (
  <DataProvider kind="real">{children}</DataProvider>
);
const line = (text: string) => ({ id: newId(), text, children: [] });

let api: DataApi | undefined;
afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 50));
  await api?.deleteAllData?.();
  api = undefined;
});

async function open(nodes: Outline['nodes'] = []) {
  const data = renderHook(() => useDataApi(), { wrapper });
  await waitFor(() => {
    expect(data.result.current).toBeTruthy();
  });
  const real = data.result.current;
  api = real;
  await real.repos.users.put(USER);
  const { id } = await ensureLessonOutline(real, USER, CTX);
  if (nodes.length > 0) await saveOutline(real, USER, { outlineId: id, nodes });
  const stored = async () => {
    const outline = await real.repos.outlines.get(id);
    if (!outline) throw new Error('Sin apunte');
    return outline;
  };
  const outline = await stored();
  const hook = renderHook(() => useLessonOutline(outline, USER.id), { wrapper });
  await waitFor(() => {
    expect(hook.result.current).toBeTruthy();
  });
  return { api: real, id, stored, hook };
}

describe('useLessonOutline', () => {
  it('en el esquema un renglón nuevo se queda con el minuto en que se empezó, y seguir escribiendo no lo mueve', async () => {
    const { stored, hook } = await open();
    const first = line('L');
    act(() => {
      hook.result.current.change([first], { part: 1, seconds: 40 });
      hook.result.current.change([{ ...first, text: 'La nefrona' }], { part: 1, seconds: 47 });
    });
    await act(async () => {
      await hook.result.current.flush();
    });
    const saved = await stored();
    expect(saved.nodes.map((node) => node.text)).toEqual(['La nefrona']);
    expect(saved.moments?.[saved.nodes[0]?.id ?? '']).toEqual({ part: 1, seconds: 40 });
    expect(hook.result.current.status).toBe('saved');
  });

  it('en el esquema un renglón que se borra, se guarda y regresa al deshacer recupera su minuto también en lo guardado', async () => {
    const { stored, hook } = await open();
    const flush = () =>
      act(async () => {
        await hook.result.current.flush();
      });
    const detail = line('Filtra el plasma');
    const first = { ...line('La nefrona'), children: [detail] };
    const second = line('El asa');
    act(() => {
      hook.result.current.change([{ ...first, children: [] }], { part: 1, seconds: 40 });
      hook.result.current.change([first], { part: 1, seconds: 55 });
      hook.result.current.change([first, second], { part: 1, seconds: 90 });
    });
    await flush();
    act(() => {
      hook.result.current.change([second], { part: 1, seconds: 200 });
    });
    await flush();
    expect((await stored()).moments).toEqual({ [second.id]: { part: 1, seconds: 90 } });
    act(() => {
      hook.result.current.change([first, second], { part: 1, seconds: 210 });
    });
    await flush();
    const saved = await stored();
    expect(saved.moments).toEqual({
      [first.id]: { part: 1, seconds: 40 },
      [detail.id]: { part: 1, seconds: 55 },
      [second.id]: { part: 1, seconds: 90 },
    });
    expect(hook.result.current.moments).toEqual(saved.moments);
    expect(hook.result.current.status).toBe('saved');
  });

  it('en el esquema un renglón que no tenía minuto regresa sin minuto, borrado o vaciado', async () => {
    const old = line('Nota vieja');
    const other = line('Otra');
    const { stored, hook } = await open([old, other]);
    const flush = () =>
      act(async () => {
        await hook.result.current.flush();
      });
    for (const without of [[other], [{ ...old, text: '' }, other]]) {
      act(() => {
        hook.result.current.change(without, { part: 1, seconds: 200 });
      });
      await flush();
      act(() => {
        hook.result.current.change([old, other], { part: 1, seconds: 210 });
      });
      await flush();
      const saved = await stored();
      expect(saved.nodes.map((node) => node.text)).toEqual(['Nota vieja', 'Otra']);
      expect(saved.moments ?? {}).toEqual({});
      expect(hook.result.current.moments ?? {}).toEqual({});
    }
  });

  it('sin minuto del video se guarda igual, sin inventar uno', async () => {
    const { stored, hook } = await open();
    act(() => {
      hook.result.current.change([line('Sin reloj')], null);
    });
    await act(async () => {
      await hook.result.current.flush();
    });
    const saved = await stored();
    expect(saved.nodes).toHaveLength(1);
    expect(saved.moments ?? {}).toEqual({});
  });

  it('lo que se escribió en otro lado mientras tanto se queda, con su minuto', async () => {
    const mine = line('Lo mío');
    const { api: real, id, stored, hook } = await open([mine]);
    const theirs = line('Lo de otro aparato');
    await saveOutline(real, USER, { outlineId: id, nodes: [mine, theirs] });
    await setMoment(real, USER, id, theirs.id, { part: 1, seconds: 90 });
    const fresh = line('Nota nueva');
    await act(async () => {
      const { nodes, moments } = hook.result.current.read();
      hook.result.current.commit({
        nodes: [...nodes, fresh],
        moments: { ...moments, [fresh.id]: { part: 1, seconds: 120 } },
      });
      await hook.result.current.flush();
    });
    const saved = await stored();
    expect(saved.nodes.map((node) => node.text).sort()).toEqual(
      ['Lo de otro aparato', 'Lo mío', 'Nota nueva'].sort(),
    );
    const at = (text: string) =>
      saved.moments?.[saved.nodes.find((node) => node.text === text)?.id ?? ''];
    expect(at('Lo de otro aparato')).toEqual({ part: 1, seconds: 90 });
    expect(at('Nota nueva')).toEqual({ part: 1, seconds: 120 });
    expect(hook.result.current.merged).toBe(true);
  });

  it('quitar una nota también quita su minuto', async () => {
    const note = line('Se va');
    const { api: real, id, stored, hook } = await open([note]);
    await setMoment(real, USER, id, note.id, { part: 1, seconds: 15 });
    hook.unmount();
    const outline = await stored();
    const again = renderHook(() => useLessonOutline(outline, USER.id), { wrapper });
    await waitFor(() => {
      expect(again.result.current).toBeTruthy();
    });
    await act(async () => {
      again.result.current.commit({ nodes: [], moments: {} });
      await again.result.current.flush();
    });
    const saved = await stored();
    expect(saved.nodes.filter((node) => node.text !== '')).toEqual([]);
    expect(saved.moments?.[note.id]).toBeUndefined();
  });
});
