// Repasar mientras lee las tarjetas de este dispositivo. Tiene la forma del resumen de hoy, para que al llegar los
// datos no salte la pantalla
import { reviewStudyText } from '@/i18n/reviewStudy';
import { Skeleton } from '@/ui/components/skeleton';

export function ReviewSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]"
    >
      <span className="sr-only">{reviewStudyText.loading}</span>
      <div className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-5 sm:p-8">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="w-1/3" />
        <Skeleton className="h-3 rounded-full" />
        <Skeleton className="h-16" />
        <Skeleton className="h-13 rounded-full sm:w-56" />
      </div>
      <div className="hidden flex-col gap-4 rounded-lg border border-line bg-surface p-5 lg:flex">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    </div>
  );
}
