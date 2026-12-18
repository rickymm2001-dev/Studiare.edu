// Candado de las herramientas (Apuntes, Repasar y Subir tus mazos), C2. En la construcción de pregrado abre con un curso activo
// (useToolsAccess, que pregunta a hasToolsAccess), y sin él muestra una vista con candado que lleva a la
// Tienda. En la construcción del ENARM no cambia nada: usa el FeatureGate de siempre con el plan, o deja pasar
// si la pantalla no lo tenía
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

function PregradoToolsGate({
  userId,
  tool,
  header,
  children,
  options,
}: {
  userId: string;
  tool: GatedTool;
  header?: ReactNode;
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
        {header}
        <ErrorState title={text.checkFailedTitle} description={text.checkFailedBody} onRetry={access.retry} />
      </>
    );
  }
  return (
    <>
      {header}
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
