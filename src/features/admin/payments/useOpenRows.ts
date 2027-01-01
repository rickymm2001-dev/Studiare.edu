import { useState } from 'react';

/** Qué renglones de una tabla están abiertos */
export function useOpenRows() {
  const [open, setOpen] = useState<readonly string[]>([]);
  return {
    isOpen: (id: string) => open.includes(id),
    toggle: (id: string) => {
      setOpen((now) => (now.includes(id) ? now.filter((item) => item !== id) : [...now, id]));
    },
  };
}
