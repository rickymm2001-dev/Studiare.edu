// Carga futura de Progreso. El periodo se elige aquí y la proyección la calcula useFutureLoad. En pregrado lo de hoy se
// cuenta como en Calendario, con lo que de verdad falta por repasar
import { useState } from 'react';
import type { Card, Deck } from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import { useCalendarLoad } from '../calendar/useCalendarLoad';
import type { ReadySession } from '../shared/RequireSession';
import { FutureLoadCard } from './FutureLoadCard';
import type { LoadHorizon } from './futureLoad';
import { useFutureLoad } from './useFutureLoad';

interface LoadSectionProps {
  session: ReadySession;
  events: readonly AppEvent[];
  content: { decks: readonly Deck[]; cards: readonly Card[] };
}

export function FutureLoadSection({
  chart = 'bars',
  ...data
}: LoadSectionProps & { chart?: 'bars' | 'lines' }) {
  return chart === 'lines' ? <StudentLoadSection {...data} /> : <ClassicLoadSection {...data} />;
}

function StudentLoadSection({ session, events, content }: LoadSectionProps) {
  const [horizon, setHorizon] = useState<LoadHorizon>(30);
  const load = useCalendarLoad(session, events, content, horizon);
  return <FutureLoadCard load={load} horizon={horizon} onHorizon={setHorizon} chart="lines" />;
}

function ClassicLoadSection({ session, events, content }: LoadSectionProps) {
  const [horizon, setHorizon] = useState<LoadHorizon>(30);
  const load = useFutureLoad(session, events, content, horizon);
  return <FutureLoadCard load={load} horizon={horizon} onHorizon={setHorizon} />;
}
