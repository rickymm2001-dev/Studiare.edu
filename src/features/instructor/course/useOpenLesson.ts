// La clase abierta de un curso, según la dirección. Va después de #, para poder guardarla y volver a ella
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

const LESSON_HASH = /^#clase-(.+)$/;

export type OpenLesson = ReturnType<typeof useOpenLesson>;

export function useOpenLesson() {
  const location = useLocation();
  const { hash, search } = location;
  const state: unknown = location.state;
  const navigate = useNavigate();
  const open = LESSON_HASH.exec(hash)?.[1] ?? null;
  // Las que ya se abrieron se quedan puestas, para no cortar un video que sube
  const [visited, setVisited] = useState<readonly string[]>(open ? [open] : []);
  if (open && !visited.includes(open)) setVisited([...visited, open]);
  const toggle = (id: string) => {
    // El state guarda de qué panel se llegó (courseOrigin). Abrir una clase no lo pierde
    void navigate(
      { hash: open === id ? '' : `#clase-${id}`, search },
      { replace: true, preventScrollReset: true, state },
    );
  };
  return { open, visited, toggle };
}
