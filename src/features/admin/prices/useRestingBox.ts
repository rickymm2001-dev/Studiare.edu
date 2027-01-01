// Una casilla que en reposo se lee con formato, como 8,765.00, y al entrar deja el número limpio para cambiarlo. Cambiar el
// texto de una casilla borra su selección, y quien llega con Tab y teclea acabaría pegando su cifra a la que había. Por eso
// al entrar se selecciona todo y lo tecleado la reemplaza. Con un clic el navegador pone el cursor donde se tocó
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

export function useRestingBox(): {
  ref: RefObject<HTMLInputElement | null>;
  editing: boolean;
  onFocus: () => void;
  onBlur: () => void;
} {
  const ref = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  useLayoutEffect(() => {
    if (editing) ref.current?.select();
  }, [editing]);
  return {
    ref,
    editing,
    onFocus: () => {
      setEditing(true);
    },
    onBlur: () => {
      setEditing(false);
    },
  };
}
