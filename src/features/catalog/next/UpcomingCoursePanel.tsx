// Un curso próximo dentro de la tienda, en la columna del centro, con su cuestionario de registro anticipado. Es el mismo
// formulario y las mismas condiciones de /proximamente/:slug, que sigue viva para los enlaces ya compartidos. A la derecha se
// queda el carrito, para no perder de vista lo que ya se eligió
import { Tag } from 'lucide-react';
import { useMemo } from 'react';
import { useCloud } from '@/app/cloudState';
import { readSupportEmail } from '@/config/support';
import type { CourseSupportApi } from '@/data/catalog/courseSupport';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { useCartIds } from '@/features/cart/useCart';
import { useCartSupport } from '@/features/support/useCartSupport';
import {
  defaultJoinWaitlist,
  readArrivalCode,
  type JoinWaitlist,
} from '@/features/waitlist/loaders';
import { WaitlistForm } from '@/features/waitlist/WaitlistForm';
import { WaitlistConditions } from '@/features/waitlist/WaitlistScreen';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { useSignedOut } from '../useSignedOut';
import { CourseCartBar, CourseCartBox } from './CourseCartBox';
import { courseColumns, coursePanel } from './courseLayout';
import { indexProducts } from './CourseScreenModel';
import { SubjectBand } from './SubjectBand';

const text = waitlistLaneText;

export interface UpcomingCoursePanelProps {
  course: UpcomingCourse;
  catalog: StoreCatalog;
  access: readonly AccessEntry[];
  now: Date;
  supportEnabled: boolean;
  supportApi?: Pick<CourseSupportApi, 'loadPublic'>;
  join?: JoinWaitlist;
  readCode?: () => Promise<string | null>;
  /** El correo de ayuda para la baja */
  supportEmail?: string | null;
}

export function UpcomingCoursePanel({
  course,
  catalog,
  access,
  now,
  supportEnabled,
  supportApi,
  join = defaultJoinWaitlist,
  readCode = readArrivalCode,
  supportEmail = readSupportEmail(),
}: UpcomingCoursePanelProps) {
  const identity = useCloud((store) =>
    store.state.status === 'linked' ? store.state.identity : null,
  );
  const signedOut = useSignedOut();
  const cartIds = useCartIds();
  const index = useMemo(() => indexProducts(catalog), [catalog]);
  const notes = useCartSupport({
    ids: cartIds,
    index,
    access,
    now,
    enabled: supportEnabled,
    ...(supportApi ? { api: supportApi } : {}),
  });

  return (
    <div
      data-upcoming-course={course.slug}
      className={cn(courseColumns, cartIds.length > 0 && 'max-lg:pb-20')}
    >
      <article className={coursePanel}>
        <SubjectBand slug={course.slug}>
          <Badge variant="info" className="self-start">
            {text.page.badge}
          </Badge>
          <h2
            tabIndex={-1}
            className="m-0 text-2xl leading-tight font-extrabold tracking-tight break-words text-heading outline-none"
          >
            {course.title}
          </h2>
          {course.blurb ? (
            <p className="m-0 max-w-prose text-base text-fg">{course.blurb}</p>
          ) : null}
          {course.discountPct > 0 ? (
            <p className="m-0 inline-flex items-center gap-2 text-sm font-semibold text-heading">
              <Tag aria-hidden className="size-4 shrink-0" />
              {text.card.discountLine(course.discountPct)}
            </p>
          ) : null}
        </SubjectBand>
        <div className="flex min-w-0 flex-col gap-5 p-5">
          <p className="m-0 max-w-prose text-base text-fg">{text.page.intro}</p>
          <WaitlistForm
            key={course.slug}
            slug={course.slug}
            join={join}
            readCode={readCode}
            prefill={{ name: identity?.alias ?? '', email: identity?.email ?? '' }}
            codeByEmail={course.discountPct > 0}
          />
          <WaitlistConditions course={course} supportEmail={supportEmail} />
        </div>
      </article>
      <CourseCartBox index={index} notes={notes} />
      <CourseCartBar index={index} aboveNav={!signedOut} />
    </div>
  );
}
