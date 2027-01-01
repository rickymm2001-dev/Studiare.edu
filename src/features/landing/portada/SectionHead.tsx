// El encabezado de una sección de la portada. Título y bajada, sin antetítulo. Con align start va a la izquierda, para las
// secciones de dos columnas
import type { ReactNode } from 'react';

export function SectionHead({
  id,
  title,
  intro,
  align = 'center',
  level = 2,
  children,
}: {
  /** El id del título, para el aria-labelledby de la sección */
  id: string;
  title: ReactNode;
  intro?: ReactNode;
  align?: 'center' | 'start';
  /** 3 para las partes de Funciones, que cuelgan de su título */
  level?: 2 | 3;
  children?: ReactNode;
}) {
  const Title = level === 2 ? 'h2' : 'h3';
  return (
    <div className={align === 'start' ? 'po-head po-head--start' : 'po-head'}>
      <Title id={id} className={level === 2 ? 'po-title' : 'po-title po-title--sm'}>
        {title}
      </Title>
      {intro ? <p className="po-lead">{intro}</p> : null}
      {children}
    </div>
  );
}
