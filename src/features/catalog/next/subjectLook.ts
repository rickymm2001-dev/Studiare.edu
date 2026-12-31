// Cómo se ve cada materia en la tienda y en el perfil del instructor, su tono y su icono. El tono sale de
// src/ui/tones.ts, que es el mismo en toda la app. Una materia nueva toma el libro hasta que se le ponga su icono aquí
import {
  Activity,
  BookOpen,
  Brain,
  FlaskConical,
  HeartPulse,
  Microscope,
  SearchCheck,
  type LucideIcon,
} from 'lucide-react';
import { subjectTone, type SubjectTone } from '@/ui/tones';

export interface SubjectLook {
  tone: SubjectTone;
  icon: LucideIcon;
}

/** Por cómo empieza el slug. Lo más largo va primero, porque anatomia-ii también empieza con anatomia */
const ICONS: readonly (readonly [string, LucideIcon])[] = [
  ['anatomia-ii', Brain],
  ['anatomia-2', Brain],
  ['anatomia', HeartPulse],
  ['bioquimica', FlaskConical],
  ['biologia', Microscope],
  ['fisiologia', Activity],
  ['investigacion', SearchCheck],
];

export function subjectLook(slug: string): SubjectLook {
  return {
    tone: subjectTone(slug),
    icon: ICONS.find(([prefix]) => slug.startsWith(prefix))?.[1] ?? BookOpen,
  };
}
