// Si el alumno tiene la IA en su plan, en la construcción de pregrado. La IA la abre un acceso vigente con alcance ai, que
// dan Max y Ultra (hasAiAccess sobre my_access). Es solo para mostrar el camino o el candado. Sin servidor configurado,
// como en desarrollo sin nube, se considera abierto, igual que las herramientas. Si la consulta falla se dice, y el
// camino sin IA sigue funcionando
import { useCallback, useEffect, useRef, useState } from 'react';
import { hasAiAccess } from '@/data/catalog/coverage';
import { defaultLoadToolsAccess, type LoadToolsAccess } from '../shared/useToolsAccess';

export type AiScope = 'checking' | 'open' | 'closed' | 'failed';

export function useAiScope(
  load: LoadToolsAccess = defaultLoadToolsAccess,
  now: () => Date = () => new Date(),
): { scope: AiScope; retry: () => void } {
  const [scope, setScope] = useState<AiScope>('checking');
  const latest = useRef({ load, now });
  const request = useRef(0);
  useEffect(() => {
    latest.current = { load, now };
  });

  const check = useCallback(() => {
    const id = ++request.current;
    const { load: run, now: clock } = latest.current;
    run().then(
      (result) => {
        if (id !== request.current) return;
        if (result === null) setScope('open');
        else if (result.ok) setScope(hasAiAccess(result.access, clock()) ? 'open' : 'closed');
        else setScope('failed');
      },
      () => {
        if (id === request.current) setScope('failed');
      },
    );
  }, []);

  useEffect(() => {
    check();
    return () => {
      request.current += 1;
    };
  }, [check]);

  const retry = useCallback(() => {
    setScope('checking');
    check();
  }, [check]);

  return { scope, retry };
}
