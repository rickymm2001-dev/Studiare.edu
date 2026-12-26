// Candado de las herramientas (Apuntes, Repasar y Subir tus mazos), C2. En la construcción de pregrado abre con un curso activo
// (useToolsAccess, que pregunta a hasToolsAccess), y sin él muestra una vista con candado que lleva a la
// Tienda. En la construcción del ENARM no cambia nada: usa el FeatureGate de siempre con el plan, o deja pasar
// si la pantalla no lo tenía.
// El criterio sin curso activo es uno solo para Repasar, Mazos, Buscar y Apuntes (REPLANTEO_ESTRUCTURA.md no lo define,
// así que vale el acuerdo de la auditoría). El alumno ve sus mazos, sus tarjetas y sus apuntes y los exporta. No crea, no
// edita, no sube y no repasa. Repasar, Subir tus mazos y los apuntes del panel de la clase se cierran enteros con
// ToolsGate. Mazos, Buscar y la pantalla de Apuntes quedan en consulta con useToolsMode y ToolsModeNotice, que lleva al
// catálogo igual que el candado
import { Check, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AUDIENCE, type Audience } from '@/config/audience';
import type { PlanLock } from '@/config/billing';
import { contentLaneText } from '@/i18n/lanes/content';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { FeatureGate } from './FeatureGate';
import { useToolsAccess, type UseToolsAccessOptions } from './useToolsAccess';
import type { ToolsModeState } from './useToolsMode';

const text = contentLaneText.toolsLock;

/** Las herramientas que abren con un curso activo. Cada una trae su vista con candado */
export type GatedTool = 'apuntes' | 'repasar' | 'importar';

/** La vista con candado de una herramienta. Dice que lo que ya tenía no se borra y lleva a la tienda */
export function ToolsLocked({ tool }: { tool: GatedTool }) {
  const copy = text[tool];
  return (
    <Card aria-labelledby={copy.id} className="flex flex-col gap-3">
      <CardHeader>
        <CardTitle id={copy.id} className="flex items-center gap-2">
          <Lock aria-hidden className="size-4 shrink-0 text-fg-muted" />
          {copy.title}
        </CardTitle>
        <CardDescription>{copy.intro}</CardDescription>
      </CardHeader>
      <ul className="flex flex-col gap-1.5 text-sm">
        {copy.points.map((point) => (
          <li key={point} className="flex items-start gap-2">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-muted" />
            <span>{point}</span>
          </li>
        ))}
      </ul>
      <Button asChild className="self-start">
        <Link to={contentLaneText.paths.store}>{text.goToStore}</Link>
      </Button>
      <p className="text-sm text-fg-muted">{copy.kept}</p>
    </Card>
  );
}

/** Las pantallas que sin curso activo quedan en consulta. Se ve y se exporta, no se crea ni se edita */
export type ReadOnlyTool = 'mazos' | 'buscar' | 'apuntes';

/** El aviso de consulta de Mazos, Buscar y Apuntes. Dice qué se puede, qué se abre con un curso y lleva al catálogo */
export function ToolsReadOnlyNotice({ tool }: { tool: ReadOnlyTool }) {
  const copy = text.readOnly[tool];
  return (
    <Card aria-labelledby={copy.id} className="flex flex-col gap-3">
      <CardHeader>
        <CardTitle id={copy.id} className="flex items-center gap-2">
          <Lock aria-hidden className="size-4 shrink-0 text-fg-muted" />
          {copy.title}
        </CardTitle>
        <CardDescription>{copy.body}</CardDescription>
      </CardHeader>
      <Button asChild className="self-start">
        <Link to={contentLaneText.paths.store}>{text.goToStore}</Link>
      </Button>
    </Card>
  );
}

/**
 * Lo que Mazos, Buscar y Apuntes dicen según su modo. En consulta, el aviso. Si no se pudo comprobar, el error con
 * reintento
 */
export function ToolsModeNotice({ tool, state }: { tool: ReadOnlyTool; state: ToolsModeState }) {
  if (state.mode === 'locked') return <ToolsReadOnlyNotice tool={tool} />;
  if (state.failed) {
    return (
      <ErrorState
        title={text.checkFailedTitle}
        description={text.checkFailedBody}
        onRetry={state.retry}
      />
    );
  }
  return null;
}

function PregradoToolsGate({
  userId,
  tool,
  header,
  closedHeader = header,
  children,
  options,
}: {
  userId: string;
  tool: GatedTool;
  header?: ReactNode;
  closedHeader?: ReactNode;
  children: ReactNode;
  options?: UseToolsAccessOptions;
}) {
  const access = useToolsAccess(userId, options);
  if (access.open === true) return <>{children}</>;
  if (access.open === undefined && !access.failed) {
    return (
      <>
        {header}
        <LoadingState label={text.checking} />
      </>
    );
  }
  if (access.open === undefined) {
    return (
      <>
        {closedHeader}
        <ErrorState
          title={text.checkFailedTitle}
          description={text.checkFailedBody}
          onRetry={access.retry}
        />
      </>
    );
  }
  return (
    <>
      {closedHeader}
      <ToolsLocked tool={tool} />
    </>
  );
}

export interface ToolsGateProps {
  userId: string;
  tool: GatedTool;
  children: ReactNode;
  /** El título de la pantalla, para las vistas de carga, aviso y candado cuando la pantalla no lo trae afuera */
  header?: ReactNode;
  /**
   * Lo que va arriba cuando la herramienta se queda cerrada, con candado o sin poder comprobar el acceso. Sirve para
   * lo que debe seguir a la mano sin curso activo, como las pestañas de Estudio y los ajustes del repaso. Mientras
   * carga se usa header, para no montar algo que un instante después monta la pantalla. Sin él vale header
   */
  closedHeader?: ReactNode;
  /** Lo de ENARM, tal como estaba. Sin él, esa construcción deja pasar */
  plan?: { feature: PlanLock; locked?: ReactNode };
  /** Cambia solo en pruebas */
  audience?: Audience;
  options?: UseToolsAccessOptions;
}

export function ToolsGate({
  userId,
  tool,
  children,
  header,
  closedHeader,
  plan,
  audience = AUDIENCE,
  options,
}: ToolsGateProps) {
  if (audience === 'pregrado') {
    return (
      <PregradoToolsGate
        userId={userId}
        tool={tool}
        {...(header !== undefined ? { header } : {})}
        {...(closedHeader !== undefined ? { closedHeader } : {})}
        {...(options !== undefined ? { options } : {})}
      >
        {children}
      </PregradoToolsGate>
    );
  }
  if (!plan) return <>{children}</>;
  return (
    <FeatureGate
      userId={userId}
      feature={plan.feature}
      {...(plan.locked !== undefined ? { locked: plan.locked } : {})}
    >
      {children}
    </FeatureGate>
  );
}
