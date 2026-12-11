// El botón Simular un parcial bajo el título de cada curso (bloque) en Mis cursos. Solo con la bandera partialExam
import { Timer } from 'lucide-react';
import { Link } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { examLaneText } from '@/i18n/lanes/exam';
import { Button } from '@/ui/components/button';
import { examBlockPath } from './paths';

export function ExamBlockLink({
  blockId,
  enabled = () => isFeatureEnabled('partialExam'),
}: {
  blockId: string;
  enabled?: () => boolean;
}) {
  if (!enabled()) return null;
  return (
    <Button asChild variant="ghost" className="self-start">
      <Link to={examBlockPath(blockId)}>
        <Timer aria-hidden className="size-4" />
        {examLaneText.blockLink}
      </Link>
    </Button>
  );
}
