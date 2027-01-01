// Cómo se ve cada rol en Personas. El mismo tono pinta el chip y las iniciales, y el icono lo distingue sin depender del color
import { BadgePercent, GraduationCap, Presentation, ShieldCheck, UserRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface RoleLook {
  tone: string;
  icon: LucideIcon;
}

const UNKNOWN: RoleLook = { tone: 'bg-tone-6-soft text-tone-6-ink', icon: UserRound };

const LOOKS: Readonly<Record<string, RoleLook>> = {
  student: { tone: 'bg-tone-3-soft text-tone-3-ink', icon: GraduationCap },
  instructor: { tone: 'bg-tone-5-soft text-tone-5-ink', icon: Presentation },
  admin: { tone: 'bg-tone-1-soft text-tone-1-ink', icon: ShieldCheck },
  owner: { tone: 'bg-tone-1-soft text-tone-1-ink', icon: ShieldCheck },
};

export const PROMOTER_LOOK: RoleLook = {
  tone: 'bg-tone-4-soft text-tone-4-ink',
  icon: BadgePercent,
};

export const roleLook = (role: string): RoleLook => LOOKS[role] ?? UNKNOWN;
