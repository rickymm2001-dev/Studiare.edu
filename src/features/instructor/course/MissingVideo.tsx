// La marca de una clase a la que le falta su video. Va punteada para que no se confunda con su estado
import { Badge } from '@/ui/components/badge';
import { text } from '../instructorState';

export function MissingVideo() {
  return (
    <Badge className="border-dashed border-warning bg-transparent text-warning">
      {text.subject.missingVideo}
    </Badge>
  );
}
