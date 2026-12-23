// Cómo funciona el repaso, para quien nunca ha usado Anki. Son tres pasos que sí van en orden
import { reviewStudyText } from '@/i18n/reviewStudy';

export function HowItWorks() {
  return (
    <ol className="flex flex-col gap-4">
      {reviewStudyText.how.steps.map((step, index) => (
        <li key={step.title} className="flex gap-3">
          <span
            aria-hidden
            className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary-ink"
          >
            {index + 1}
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="font-semibold">{step.title}</p>
            <p className="text-sm leading-relaxed text-fg-muted">{step.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
