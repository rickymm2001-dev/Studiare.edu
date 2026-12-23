// Lo que el marco del Panel del instructor ya leyó y usa Inicio. Cómo va cada apartado y cuáles hay
import { createContext } from 'react';
import type { PanelSection } from '@/features/shared/panels/panelSections';
import type { PanelStatus } from '@/features/shared/panels/panelStatus';
import { instructorHomeReaders, type InstructorHomeReaders } from './homeData';

export const InstructorHomeContext = createContext<{
  lines: Readonly<Record<string, PanelStatus | null>>;
  sections: readonly PanelSection[];
  readers: InstructorHomeReaders;
}>({ lines: {}, sections: [], readers: instructorHomeReaders });
