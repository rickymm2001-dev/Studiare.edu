// La franja del seguimiento en la ficha de un curso. Vende los dos niveles (WhatsApp desde una clase, y WhatsApp más
// la sesión semanal en Google Meet desde el porcentaje), dice dónde está el alumno si ya compró y cuánto subiría con lo
// que lleva en el carrito. Solo sale si la materia tiene el seguimiento prendido. Lo público no trae número ni enlaces.
// Si el instructor no ha guardado el enlace de la sesión (hasLive falso) solo se ofrece el WhatsApp, sin prometer más
import { CalendarCheck, MessageCircle, Phone, Sparkles, Users } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import type { CourseSupportApi } from '@/data/catalog/courseSupport';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import {
  coveragePct,
  lessonsToLive,
  pointsToLive,
  supportTier,
  type SupportCover,
} from '@/engines/courseSupport';
import { useCartIds } from '@/features/cart/useCart';
import type { ProductIndex } from '@/features/catalog/next/CourseScreenModel';
import { useLoaded } from '@/features/store/useLoaded';
import { supportLaneText } from '@/i18n/lanes/support';
import { cn } from '@/ui/cn';
import { defaultCourseSupportApi } from './api';
import { coverFromProduct, coversFromAccess } from './model';

const text = supportLaneText.perks;

export interface SupportPerksProps {
  subject: StoreSubject;
  access: readonly AccessEntry[];
  now: Date;
  index: ProductIndex;
  api?: Pick<CourseSupportApi, 'loadPublic'>;
  className?: string;
}

export function SupportPerks({
  subject,
  access,
  now,
  index,
  api = defaultCourseSupportApi,
  className,
}: SupportPerksProps) {
  const load = useCallback(() => api.loadPublic(subject.id), [api, subject.id]);
  const { state } = useLoaded(load);
  const cartIds = useCartIds();

  const owned = useMemo(() => coversFromAccess(access, now), [access, now]);
  const ownedPct = coveragePct(subject, owned);
  const withCart = useMemo(() => {
    const extra: SupportCover[] = [];
    for (const id of cartIds) {
      const product = index.get(id.toLowerCase());
      if (product?.subject.id !== subject.id) continue;
      const cover = coverFromProduct(product);
      if (cover) extra.push(cover);
    }
    return extra.length > 0 ? [...owned, ...extra] : null;
  }, [cartIds, index, owned, subject]);
  const withCartPct = withCart ? coveragePct(subject, withCart) : null;

  if (state.status !== 'ready' || !state.value.ok || state.value.support === null) return null;
  const support = state.value.support;
  const threshold = support.liveThresholdPct;
  const tier = supportTier(ownedPct, threshold);

  let status: string | null = null;
  if (!support.hasLive) {
    if (tier !== 'none') status = text.status.whatsappOnly;
    else if (withCartPct !== null && withCartPct > 0) status = text.cart.whatsappOnly;
  } else if (tier === 'group') status = text.status.group;
  else if (withCart !== null && withCartPct !== null && withCartPct > ownedPct) {
    // Lo que falta se dice en clases, que es lo que el alumno agrega (lámina 5 del 16 de diciembre de 2026)
    status =
      supportTier(withCartPct, threshold) === 'group'
        ? text.cart.unlocks(withCartPct)
        : text.cart.whatsapp(withCartPct, lessonsToLive(subject, withCart, threshold));
  } else if (tier === 'whatsapp') status = text.status.whatsapp(pointsToLive(ownedPct, threshold));

  return (
    <section
      aria-labelledby="seguimiento-instructor"
      data-support-perks=""
      className={cn('flex flex-col gap-3 border-t border-line pt-5', className)}
    >
      {/* Lámina 3 del 16 de diciembre de 2026. Sin la línea de arriba, sin la credencial ni la presentación del
          instructor. La nota del seguimiento sube bajo el título */}
      <div className="flex min-w-0 flex-col gap-1">
        <h2
          id="seguimiento-instructor"
          aria-label={text.title}
          className="m-0 text-xl leading-tight font-extrabold tracking-tight text-heading"
        >
          {text.titleLead} <span className="text-primary-ink">{text.titleAccent}</span>
        </h2>
        <p className="m-0 text-xs text-fg-muted">{support.hasLive ? text.fine : text.fineNoLive}</p>
      </div>

      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
        <li
          data-tier="whatsapp"
          className={cn(
            'flex flex-col gap-1.5 rounded-[0.875rem] border border-line bg-surface p-4',
            tier !== 'none' && 'border-primary-ink',
          )}
        >
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-[0.75rem] bg-primary-soft text-primary-ink">
              {/* El globo con el teléfono, como el de WhatsApp, con el trazo de los demás iconos */}
              <span aria-hidden className="relative grid size-[1.2rem] place-items-center">
                <MessageCircle className="size-[1.2rem]" />
                <Phone className="absolute size-[0.55rem]" strokeWidth={2.5} />
              </span>
            </span>
            <div className="flex min-w-0 flex-col">
              <h3 className="m-0 text-base leading-tight font-medium text-heading">
                {text.tiers.whatsapp.title}
              </h3>
              <span className="text-xs font-semibold text-fg-muted">
                {text.tiers.whatsapp.badge}
              </span>
            </div>
          </div>
          <p className="m-0 text-sm leading-snug text-fg-muted">
            {text.tiers.whatsapp.body(support.replyHoursMin, support.replyHoursMax)}
          </p>
          {support.serviceHours ? (
            <p className="m-0 mt-auto text-sm font-semibold text-heading">
              {text.hours(support.serviceHours)}
            </p>
          ) : null}
        </li>
        {support.hasLive ? (
          <li
            data-tier="group"
            className={cn(
              'relative flex flex-col gap-1.5 rounded-[0.875rem] border-2 border-primary bg-surface p-4',
              tier === 'group' && 'shadow-[inset_0_3px_0_var(--color-primary)]',
            )}
          >
            <span className="absolute -top-2.5 right-4 inline-flex items-center gap-1 rounded-full border border-primary bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-fg">
              <Sparkles aria-hidden className="size-3" />
              {text.tiers.group.ribbon}
            </span>
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-[0.75rem] bg-primary-soft text-primary-ink">
                <Users aria-hidden className="size-[1.1rem]" />
              </span>
              <div className="flex min-w-0 flex-col">
                <h3 className="m-0 text-base leading-tight font-medium text-heading">
                  {text.tiers.group.title}
                </h3>
                <span className="text-xs font-semibold text-fg-muted">
                  {text.tiers.group.badge(threshold)}
                </span>
              </div>
            </div>
            <p className="m-0 text-sm leading-snug text-fg-muted">{text.tiers.group.body}</p>
            <p className="m-0 mt-auto flex flex-wrap items-center gap-x-1.5 text-sm">
              {support.liveSlot ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-heading">
                  <CalendarCheck aria-hidden className="size-4 shrink-0 text-primary-ink" />
                  {text.slot(support.liveSlot.weekday, support.liveSlot.time)}
                </span>
              ) : null}
              <span className="text-fg-muted">{text.groupSize(support.groupMax)}</span>
            </p>
          </li>
        ) : null}
      </ul>

      <p
        role="status"
        aria-live="polite"
        className="m-0 text-sm font-semibold text-primary-ink empty:hidden"
      >
        {status}
      </p>
    </section>
  );
}
