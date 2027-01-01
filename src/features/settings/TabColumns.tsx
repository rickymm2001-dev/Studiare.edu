// Las dos columnas de cada pestaña de Configuración. Lo principal a la izquierda y lo que se consulta menos a la derecha. En
// el teléfono y la tableta van una debajo de otra. Aquí se fija la jerarquía de las tarjetas de las tres pestañas, el título
// en 16 px y lo que lleva adentro en 13 px, para que una etiqueta no salga más grande que el título que la junta
import type { ReactNode } from 'react';

export function TabColumns({ main, aside }: { main: ReactNode; aside: ReactNode }) {
  return (
    <div className="grid items-start gap-4 text-base lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24.5rem] [&_h2]:text-xl">
      <div className="flex min-w-0 flex-col gap-4">{main}</div>
      <div className="flex min-w-0 flex-col gap-4">{aside}</div>
    </div>
  );
}
