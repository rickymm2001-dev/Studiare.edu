// Las dos columnas de cada pestaña de Configuración. Lo principal a la izquierda y lo que se consulta menos a la derecha. En
// el teléfono y la tableta van una debajo de otra
import type { ReactNode } from 'react';

export function TabColumns({ main, aside }: { main: ReactNode; aside: ReactNode }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24.5rem]">
      <div className="flex min-w-0 flex-col gap-4">{main}</div>
      <div className="flex min-w-0 flex-col gap-4">{aside}</div>
    </div>
  );
}
