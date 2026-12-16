// La franja del seguimiento en la ficha de un curso. Vende los dos niveles (WhatsApp desde una clase, y WhatsApp más
// la sesión semanal en Google Meet desde el porcentaje), dice dónde está el alumno si ya compró y cuánto subiría con lo
// que lleva en el carrito. Solo sale si la materia tiene el seguimiento prendido. Lo público no trae número ni enlaces
import { CalendarCheck, MessageCircle, Sparkles, Stethoscope, Users } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import type { CourseSupportApi } from '@/data/catalog/courseSupport';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import { coveragePct, pointsToLive, supportTier, type SupportCover } from '@/engines/courseSupport';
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
    return extra.length > 0 ? coveragePct(subject, [...owned, ...extra]) : null;
  }, [cartIds, index, owned, subject]);

  if (state.status !== 'ready' || !state.value.ok || state.value.support === null) return null;
  const support = state.value.support;
  const threshold = support.liveThresholdPct;
  const tier = supportTier(ownedPct, threshold);

  let status: string | null = null;
  if (tier === 'group') status = text.status.group;
  else if (withCart !== null && withCart > ownedPct) {
    status =
      supportTier(withCart, threshold) === 'group'
        ? text.cart.unlocks(withCart)
        : text.cart.whatsapp(withCart, pointsToLive(withCart, threshold));
  } else if (tier === 'whatsapp') status = text.status.whatsapp(pointsToLive(ownedPct, threshold));

  return (
    <section
      aria-labelledby="seguimiento-instructor"
      data-support-perks=""
      className={cn(
        'flex flex-col gap-4 rounded-[14px] border border-line bg-cream p-5 shadow-card lg:p-6',
        className,
      )}
    >
      <div className="flex flex-col gap-1.5">
        <p className="m-0 text-xs font-bold tracking-[0.08em] text-primary-ink uppercase">
          {text.kicker}
        </p>
        <h2
          id="seguimiento-instructor"
          className="m-0 text-xl leading-tight font-extrabold tracking-[-0.3px] text-heading"
        >
          {text.title}
        </h2>
        <p className="m-0 max-w-prose text-sm text-fg">{text.intro(support.instructorName)}</p>
        {support.instructorCredential ? (
          <p className="m-0 inline-flex items-center gap-1.5 self-start rounded-full bg-surface px-3 py-1 text-sm font-semibold text-heading">
            <Stethoscope aria-hidden className="size-4 shrink-0 text-primary-ink" />
            {text.credential(support.instructorCredential)}
          </p>
        ) : null}
      </div>

      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
        <li
          data-tier="whatsapp"
          className={cn(
            'flex flex-col gap-2 rounded-xl border border-line bg-surface p-4',
            tier !== 'none' && 'ring-2 ring-success',
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex size-9 items-center justify-center rounded-full bg-success-soft text-success">
              <MessageCircle aria-hidden className="size-5" />
            </span>
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-fg">
              {text.tiers.whatsapp.badge}
            </span>
          </div>
          <h3 className="m-0 text-base font-extrabold text-heading">{text.tiers.whatsapp.title}</h3>
          <p className="m-0 text-sm text-fg">
            {text.tiers.whatsapp.body(support.replyHoursMin, support.replyHoursMax)}
          </p>
          {support.serviceHours ? (
            <p className="m-0 mt-auto text-xs text-fg-muted">{text.hours(support.serviceHours)}</p>
          ) : null}
        </li>
        <li
          data-tier="group"
          className={cn(
            'relative flex flex-col gap-2 rounded-xl bg-primary p-4 text-primary-fg shadow-navy',
            tier === 'group' && 'ring-2 ring-star',
          )}
        >
          <span className="absolute -top-2.5 right-4 inline-flex items-center gap-1 rounded-full bg-star px-2.5 py-0.5 text-xs font-bold text-black">
            <Sparkles aria-hidden className="size-3.5" />
            {text.tiers.group.ribbon}
          </span>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex size-9 items-center justify-center rounded-full bg-white/15 text-star">
              <Users aria-hidden className="size-5" />
            </span>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold">
              {text.tiers.group.badge(threshold)}
            </span>
          </div>
          <h3 className="m-0 text-base font-extrabold">{text.tiers.group.title}</h3>
          <p className="m-0 text-sm">{text.tiers.group.body}</p>
          <ul className="m-0 mt-auto flex list-none flex-col gap-1 p-0 text-xs text-primary-fg/85">
            {support.liveSlot ? (
              <li className="inline-flex items-center gap-1.5">
                <CalendarCheck aria-hidden className="size-3.5 shrink-0" />
                {text.slot(support.liveSlot.weekday, support.liveSlot.time)}
              </li>
            ) : null}
            <li>{text.groupSize(support.groupMax)}</li>
          </ul>
        </li>
      </ul>

      <p
        role="status"
        aria-live="polite"
        className="m-0 min-h-0 text-sm font-semibold text-heading empty:hidden"
      >
        {status}
      </p>
      <p className="m-0 text-xs text-fg-muted">{text.fine}</p>
    </section>
  );
}
