// Lo elegido en «A qué aplica» de un cupón. Los tipos y las cuentas, sin pantalla
import { t } from '@/i18n/es-MX';

const copy = t.lanes.cart.admin.form;

export interface CouponTargets {
  /** wholeCourse es el producto del curso completo. Ya no se ofrece, porque lo cubre el curso, pero un cupón viejo lo puede traer */
  products: { id: string; title: string; wholeCourse?: boolean }[];
  subjects: { id: string; title: string }[];
}

export type LoadTargets = () => Promise<{ ok: true; targets: CouponTargets } | { ok: false }>;

export type CouponScope = 'all' | 'products' | 'subjects';

/** scope null es que todavía no se elige nada */
export interface TargetChoice {
  scope: CouponScope | null;
  ids: ReadonlySet<string>;
}

export const NO_CHOICE: TargetChoice = { scope: null, ids: new Set() };

export function toggleTarget(
  choice: TargetChoice,
  scope: 'products' | 'subjects',
  id: string,
): TargetChoice {
  const ids = new Set(choice.scope === scope ? choice.ids : []);
  if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  return ids.size === 0 ? NO_CHOICE : { scope, ids };
}

/** Lo elegido en una frase corta. Con uno solo, su nombre si ya llegó la lista */
export function describeChoice(choice: TargetChoice, targets: CouponTargets | null): string {
  if (choice.scope === null) return copy.targetsPlaceholder;
  if (choice.scope === 'all') return copy.scopeAll;
  const [only] = choice.ids;
  if (choice.ids.size === 1 && targets) {
    const found = targets[choice.scope].find((item) => item.id === only);
    if (found) return found.title;
  }
  return copy.targetsCount(choice.scope, choice.ids.size);
}
